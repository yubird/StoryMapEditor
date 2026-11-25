import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createPackageZip, PackageZip } from '../../../src/features/persistence/package-zip.ts';
import { encodeNewWork, WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { loadPackageFloorplan } from '../../../src/features/persistence/package-file.ts';
import { worldState } from '../../../src/features/world/editing.ts';

const fixture = new URL('../../../formats/smepkg/v8.0/sample_smepkg/', import.meta.url);

/** 形式案のサンプルファイルを読む。@param なし @returns 作品内のファイル */
async function sampleFiles(): Promise<Map<string, Uint8Array<ArrayBuffer>>> {
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const file of await readdir(fixture, { recursive: true, withFileTypes: true })) {
    if (file.isFile()) {
      const path = join(file.parentPath, file.name);
      files.set(path.slice(decodeURIComponent(fixture.pathname).length), new Uint8Array(await readFile(path)));
    }
  }
  return files;
}

test('v8.0は端のタイルと重なる名称範囲を復元し、未編集間取りのタイルを保存で引き継ぐ', /** ワールド・地域・間取りの保存往復を確認する。@param なし @returns 完了 */ async () => {
  const files = await sampleFiles(), source = await createPackageZip(files, true), work = await WorkPackage.open(source);
  assert.equal(work.drawingBase().drawing.paint['129,3'], 'water');
  const id = work.regions[0].id, { document, store } = await work.loadRegion(id);
  assert.equal(store.validationSource().blob, source);
  assert.equal(store.validationSource().regionId, id);
  assert.equal(document.labels.filter(/** 重なったセルを持つ名称範囲を探す。@param range 名称範囲 @returns 所属するか */ range => range.cells.includes('13,12')).length, 2);
  const facility = document.facilities.find(/** 間取りを持つ施設を探す。@param item 施設 @returns 間取りがあるか */ item => item.floorplanId)!;
  const plan = await loadPackageFloorplan(document, facility, store, false, 40);
  assert.ok(plan.basement);
  assert.ok(plan.upperFloors?.length);
  const planId = facility.floorplanId!;
  const output = await work.encodeRegion(id, document, new Map(), new Map([[planId, store]]), await work.thumbnailBytes(id), new Date().toISOString());
  const reopened = await WorkPackage.open(output), zip = await PackageZip.open(output);
  const restored = (await reopened.loadRegion(id)).document;
  const standard = document.palettes.map[0];
  assert.deepEqual(restored, { ...document, labels: document.labels.map(/** 保存時の標準色の補完を期待する。@param range 名称範囲 @returns 保存後の名称範囲 */ range => ({ ...range, paletteId: standard.id, fillColor: standard.color })) });
  for (const [name, bytes] of files) if (name.includes('/floorplans/' + planId + '/')) assert.deepEqual(await zip.read(name), bytes);
  const cell = (Object.keys(plan.floors) as (keyof typeof plan.floors)[]).find(/** 入れ替える木の床を探す。@param key セル @returns 木の床か */ key => plan.floors[key] === 'wood')!;
  assert.ok(cell);
  plan.floors[cell] = 'tatami';
  facility.floorplan = plan;
  const edited = await WorkPackage.open(await work.encodeRegion(id, document, new Map(), new Map(), await work.thumbnailBytes(id), new Date().toISOString()));
  const entry = await edited.loadRegion(id), editedFacility = entry.document.facilities.find(/** 編集した間取りを探す。@param item 施設 @returns 同じ施設か */ item => item.id === facility.id)!;
  const editedPlan = await loadPackageFloorplan(entry.document, editedFacility, entry.store, false, 40);
  assert.equal(editedPlan.floors[cell], 'tatami');
});

test('v8.0の地域は目録にあるタイルの欠落と重なりを拒否する', /** 地域検証で不正な入力を弾く。@param なし @returns 完了 */ async () => {
  const files = await sampleFiles(), source = await WorkPackage.open(await createPackageZip(files, true)), id = source.regions[0].id;
  const path = 'tiles/regions/' + id + '/index.json';
  const index = JSON.parse(new TextDecoder().decode(files.get(path)!));
  const tile = index.layers.terrain.tiles[0];
  const missing = new Map(files);
  missing.delete('tiles/regions/' + id + '/terrain/' + tile.tileId + '.png');
  const missingWork = await WorkPackage.open(await createPackageZip(missing, true));
  await assert.rejects(missingWork.loadRegion(id), /参照するファイル/);
  index.layers.terrain.tiles.push({ ...tile, tileId: 999 });
  files.set(path, new TextEncoder().encode(JSON.stringify(index)));
  const overlap = await WorkPackage.open(await createPackageZip(files, true));
  await assert.rejects(overlap.loadRegion(id), /重なっています/);
  index.layers.terrain.tiles.pop();
  files.set(path, new TextEncoder().encode(JSON.stringify(index)));
  const tilePath = 'tiles/regions/' + id + '/terrain/' + tile.tileId + '.png', damaged = files.get(tilePath)!.slice();
  damaged[damaged.length - 1] ^= 1;
  files.set(tilePath, damaged);
  const corrupt = await WorkPackage.open(await createPackageZip(files, true));
  await assert.rejects(corrupt.loadRegion(id), /CRCが一致しません/);
});


test('v8.0の保存は残ったタイルIDとPNGを維持し、未使用PNGを除く', /** 削除・追加後の目録と保存元の保持を確認する。@param なし @returns 完了 */ async () => {
  const sample = await WorkPackage.open(await createPackageZip(await sampleFiles(), true));
  const state = worldState(sample.drawingBase().info), date = '2026-11-25T00:00:00Z';
  state.drawing.paint = { '1,1': 'water', '129,1': 'forest', '1,129': 'earth' };
  const original = await WorkPackage.open(await encodeNewWork(state, date));
  const priorFiles = await original.copyFiles(), originalState = original.drawingBase();
  const current = original.drawingBase();
  delete current.drawing.paint['129,1'];
  current.drawing.paint['129,129'] = 'gravel';
  const saved = await WorkPackage.open(await original.encodeWorld(current, date));
  const files = await saved.copyFiles(), index = JSON.parse(new TextDecoder().decode(files.get('tiles/world/index.json')));
  const ids = index.layers.terrain.tiles.map(/** タイルIDを得る。@param tile タイル @returns ID */ (tile: { tileId: number }) => tile.tileId);
  assert.deepEqual(ids, [1, 3, 4]);
  assert.equal(files.has('tiles/world/terrain/2.png'), false);
  for (const id of [1, 3]) assert.deepEqual(files.get('tiles/world/terrain/' + id + '.png'), priorFiles.get('tiles/world/terrain/' + id + '.png'));
  assert.deepEqual(saved.drawingBase().drawing.paint, current.drawing.paint);
  assert.deepEqual(original.drawingBase().drawing.paint, originalState.drawing.paint);
  assert.ok((await original.copyFiles()).has('tiles/world/terrain/2.png'));
});

test('v8.0の保存は任意座標の既存タイルを維持し、隣接する新規セルを重ねずに収録する', /** 任意位置のタイルと周辺の空き領域に保存する。@param なし @returns 完了 */ async () => {
  const sample = await WorkPackage.open(await createPackageZip(await sampleFiles(), true));
  const state = worldState(sample.drawingBase().info), date = '2026-11-25T00:00:00Z';
  state.drawing.paint = { '129,1': 'forest' };
  const initial = await WorkPackage.open(await encodeNewWork(state, date)), files = await initial.copyFiles();
  const path = 'tiles/world/index.json', index = JSON.parse(new TextDecoder().decode(files.get(path)));
  index.layers.terrain.tiles[0].x = 110;
  files.set(path, new TextEncoder().encode(JSON.stringify(index)));
  const shifted = await WorkPackage.open(await createPackageZip(files, true)), current = shifted.drawingBase();
  current.drawing.paint['109,1'] = 'water';
  current.drawing.paint['112,1'] = 'gravel';
  const saved = await WorkPackage.open(await shifted.encodeWorld(current, date)), savedFiles = await saved.copyFiles();
  assert.deepEqual(saved.drawingBase().drawing.paint, { '109,1': 'water', '111,1': 'forest', '112,1': 'gravel' });
  assert.deepEqual(savedFiles.get('tiles/world/terrain/1.png'), files.get('tiles/world/terrain/1.png'));
  const savedIndex = JSON.parse(new TextDecoder().decode(savedFiles.get(path)));
  assert.deepEqual(savedIndex.layers.terrain.tiles[0], index.layers.terrain.tiles[0]);
});
