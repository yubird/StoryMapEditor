/**
 * @file 作品内のタイルと圧縮項目の検証、未編集部分の保持と再読込後の編集差分の適用を確認する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import { cloneDrawing, pixelView, receivedDrawing, tileDrawing, tiledMask, tileLayer, workerDrawing } from '../../../src/models/tile-layer.ts';
import type { CellKey } from '../../../src/models/map.ts';
import { History } from '../../../src/features/history/history.ts';
import { draftDocument, draftJSON, projectJSON, SavedLayers } from '../../../src/features/persistence/serialization.ts';
import { currentSampleFiles } from '../../helpers/package-codec.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createPackageZip, PackageZip } from '../../../src/features/persistence/package-zip.ts';
import { encodeNewWork, WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { loadPackageFloorplan } from '../../../src/features/persistence/package-file.ts';
import { extendWorld, worldState } from '../../../src/features/world/editing.ts';

import { addEdge, addFacility, createDocument } from '../../../src/features/map/document.ts';
import { deleteMapLines } from '../../../src/features/map/row-column-edit.ts';
import { addPlanEdge, createFloorplan, deletePlanLines } from '../../../src/features/floorplan/document.ts';
import { encodeTilePng } from '../../../src/features/persistence/tile-png.ts';

const fixture = new URL('../../../formats/smepkg/v9.0/sample_smepkg/', import.meta.url);

/** 形式案のサンプルファイルを読む。@param なし @returns 作品内のファイル */
async function sampleFiles(): Promise<Map<string, Uint8Array<ArrayBuffer>>> {
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const file of await readdir(fixture, { recursive: true, withFileTypes: true })) {
    if (file.isFile()) {
      const path = join(file.parentPath, file.name);
      files.set(path.slice(decodeURIComponent(fixture.pathname).length), new Uint8Array(await readFile(path)));
    }
  }
  return currentSampleFiles(files);
}

/** ZIPの中央ディレクトリとローカルヘッダーから実際に格納された項目を読む。@param blob 作品ZIP @returns 項目名ごとの圧縮メソッドと格納データ */
async function storedEntries(blob: Blob): Promise<Map<string, { method: number; bytes: Uint8Array<ArrayBuffer> }>> {
  const buffer = await blob.arrayBuffer(), view = new DataView(buffer), decoder = new TextDecoder();
  const u16 = view.getUint16.bind(view), u32 = view.getUint32.bind(view);
  const end = buffer.byteLength - 22, entries = new Map<string, { method: number; bytes: Uint8Array<ArrayBuffer> }>();
  let offset = u32(end + 16, true);
  for (let i = 0; i < u16(end + 10, true); i++) {
    const nameSize = u16(offset + 28, true), local = u32(offset + 42, true);
    const payload = local + 30 + u16(local + 26, true) + u16(local + 28, true);
    const name = decoder.decode(new Uint8Array(buffer, offset + 46, nameSize));
    entries.set(name, { method: u16(offset + 10, true), bytes: new Uint8Array(buffer, payload, u32(offset + 20, true)).slice() });
    offset += 46 + nameSize + u16(offset + 30, true) + u16(offset + 32, true);
  }
  return entries;
}

test('地域・間取りのJSONと目録をZstandardで圧縮し、全項目をSTOREで保存する', /** 格納方式、展開結果、未編集項目の引き継ぎを確認する。@param なし @returns 完了 */ async () => {
  const files = await sampleFiles(), archive = await createPackageZip(files, true, true);
  const work = await WorkPackage.open(archive), original = await storedEntries(archive);
  const resaved = await work.encodeWorld(work.drawingBase(), '2026-11-25T00:00:00Z');
  const after = await storedEntries(resaved);
  assert.deepEqual(await work.copyFiles(), files);
  for (const [name, bytes] of files) {
    const packed = name.endsWith('.json') && (name.startsWith('regions/') || name.startsWith('tiles/regions/'));
    const path = packed ? name + '.zst' : name;
    const stored = original.get(path)!;
    assert.equal(stored.method, 0, path);
    assert.equal(after.get(path)?.method, 0, path);
    if (packed) {
      assert.deepEqual(stored.bytes.slice(0, 4), Uint8Array.of(0x28, 0xb5, 0x2f, 0xfd));
      assert.equal(original.has(name), false, name);
      assert.deepEqual(after.get(path)?.bytes, stored.bytes, path);
    } else {
      assert.deepEqual(stored.bytes, bytes, path);
    }
  }
});

test('地域項目の圧縮方式の混在と壊れたZstandardフレームを拒否する', /** 不正な圧縮データを通常の読み込み口で検証する。@param なし @returns 完了 */ async () => {
  const files = await storedEntries(await createPackageZip(await sampleFiles(), true, true));
  const payloads = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const [name, { bytes }] of files) payloads.set(name, bytes);
  const name = [...payloads.keys()].find(/** 破損させる地域JSONを選ぶ。@param path 項目のパス @returns 地域JSONか */ path => path.endsWith('/region.json.zst'))!;
  const original = payloads.get(name)!;
  await assert.rejects(PackageZip.open(await createPackageZip(payloads, true)), /ZIP構成/);
  const excessive = original.slice();
  // 単一セグメントと4バイトの展開後サイズを宣言し、ZIP自体は小さい入力を作る。
  excessive[4] = 0xa0;
  new DataView(excessive.buffer).setUint32(5, 100 * 1024 * 1024 + 1, true);
  payloads.set(name, excessive);
  await assert.rejects(PackageZip.open(await createPackageZip(payloads, true, true)), /展開サイズが上限/);
  payloads.set(name, original.slice(0, original.length - 1));
  const broken = await PackageZip.open(await createPackageZip(payloads, true, true));
  await assert.rejects(broken.read(name.slice(0, -4)), /Zstandardのフレームの終端/);
});

test('端のタイルと重なる名称範囲を復元し、未編集間取りのタイルを保存で引き継ぐ', /** ワールド・地域・間取りの保存往復を確認する。@param なし @returns 完了 */ async () => {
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

test('地域の目録にあるタイルの欠落と重なりを拒否する', /** 地域検証で不正な入力を弾く。@param なし @returns 完了 */ async () => {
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


test('保存時に残ったタイルIDとPNGを維持し、未使用PNGを除く', /** 削除・追加後の目録と保存元の保持を確認する。@param なし @returns 完了 */ async () => {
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

test('任意座標の既存タイルを維持し、隣接する新規セルを重ねずに保存する', /** 任意位置のタイルと周辺の空き領域に保存する。@param なし @returns 完了 */ async () => {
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


const date = '2026-11-25T00:00:00Z';

/** 目録の指定レイヤーからタイルを取得する。@param files 保存先ZIPのファイル @param drawing 図面パス @returns タイルの配列 */
function terrainTiles(files: ReadonlyMap<string, Uint8Array>, drawing: string): { tileId: number; x: number; y: number; width: number; height: number }[] {
  return JSON.parse(new TextDecoder().decode(files.get('tiles/' + drawing + '/index.json'))).layers.terrain.tiles;
}

test('ワールドの四辺追加と保存後のUndoでタイルのID・PNG・座標を維持する', /** ワールドの出力を目録・PNG・編集状態で照合する。@param なし @returns 完了 */ async () => {
  const sample = await WorkPackage.open(await createPackageZip(await sampleFiles(), true));
  const state = worldState(sample.drawingBase().info);
  state.drawing.paint = { '127,2': 'forest', '129,3': 'water' };
  const original = await WorkPackage.open(await encodeNewWork(state, date)), before = await original.copyFiles();
  const edited = original.drawingBase();
  extendWorld(edited, 'left', 3); extendWorld(edited, 'top', 2);
  extendWorld(edited, 'right', 7); extendWorld(edited, 'bottom', 4);
  const shiftedPackage = await original.encodeWorld(edited, date), shifted = await WorkPackage.open(shiftedPackage), after = await shifted.copyFiles();
  const tiles = terrainTiles(before, 'world');
  for (const tile of tiles) {
    const path = 'tiles/world/terrain/' + tile.tileId + '.png';
    assert.deepEqual(after.get(path), before.get(path));
  }
  assert.deepEqual(terrainTiles(after, 'world'), tiles.map(/** 目録の期待座標を求める。@param tile 元のタイル @returns 移動後のタイル */ tile => ({ ...tile, x: tile.x + 3, y: tile.y + 2 })));
  assert.deepEqual(shifted.drawingBase().drawing.paint, { '130,4': 'forest', '132,5': 'water' });
  const external = await WorkPackage.open(new Blob([await shiftedPackage.arrayBuffer()]));
  assert.deepEqual(external.drawingBase().drawing.editGrid, {});
  assert.deepEqual(external.drawingBase().drawing.paint, shifted.drawingBase().drawing.paint);
  const undone = await WorkPackage.open(await shifted.encodeWorld(original.drawingBase(), date)), restored = await undone.copyFiles();
  assert.deepEqual(terrainTiles(restored, 'world'), tiles);
  for (const tile of tiles) {
    const path = 'tiles/world/terrain/' + tile.tileId + '.png';
    assert.deepEqual(restored.get(path), before.get(path));
  }
});

test('地域の外周と空白列、間取りの空白列の削除で横切るタイルだけを再生成する', /** 地域・間取りの同時保存と再読み込みを検証する。@param なし @returns 完了 */ async () => {
  const sample = await WorkPackage.open(await createPackageZip(await sampleFiles(), true));
  const state = worldState(sample.drawingBase().info), root = await WorkPackage.open(await encodeNewWork(state, date));
  const id = sample.regions[0].id, doc = createDocument(96, 64);
  state.regions = [sample.regions[0]];
  doc.paint = { '1,1': 'forest', '130,1': 'water', '260,1': 'earth' };
  const facility = addFacility(doc, 60, 18), planId = crypto.randomUUID(), plan = createFloorplan(doc, facility, false);
  facility.floorplan = plan; facility.floorplanId = planId;
  plan.cols = 96; plan.rows = 64;
  plan.paint = { '130,1': 'water', '260,1': 'earth' };
  /** 地域と同寸法の確認用PNGを作る。@param region 地域 @returns PNGのバイト列 */
  function thumbnail(region: { cols: number; rows: number }): Promise<Uint8Array<ArrayBuffer>> {
    return encodeTilePng(region.cols, region.rows, new Uint8Array(region.cols * region.rows));
  }
  const start = await WorkPackage.open(await root.encodeRegion(id, doc, new Map(), new Map(), await thumbnail(doc), date, state));
  const originalFiles = await start.copyFiles(), loaded = await start.loadRegion(id);
  const regionPath = 'regions/' + id, floorPath = regionPath + '/floorplans/' + planId + '/1';
  const aligned = structuredClone(loaded.document);
  deleteMapLines(aligned, 'x', 0, 31, true);
  const alignedSave = await WorkPackage.open(await start.encodeRegion(id, aligned, new Map(), new Map([[planId, loaded.store]]), await thumbnail(aligned), date));
  const alignedFiles = await alignedSave.copyFiles();
  assert.deepEqual(terrainTiles(alignedFiles, regionPath), [
    { tileId: 2, x: 0, y: 0, width: 128, height: 128 },
    { tileId: 3, x: 128, y: 0, width: 128, height: 128 },
  ]);
  for (const tileId of [2, 3]) {
    const path = `tiles/${regionPath}/terrain/${tileId}.png`;
    assert.deepEqual(alignedFiles.get(path), originalFiles.get(path));
  }
  assert.equal(alignedFiles.has(`tiles/${regionPath}/terrain/1.png`), false);
  assert.deepEqual((await alignedSave.loadRegion(id)).document.paint, { '2,1': 'water', '132,1': 'earth' });

  addEdge(loaded.document, 'top', 1); deleteMapLines(loaded.document, 'x', 0, 0, true); deleteMapLines(loaded.document, 'x', 40, 40);
  const target = loaded.document.facilities[0];
  target.floorplan = await loadPackageFloorplan(loaded.document, target, loaded.store, false, 40);
  addPlanEdge(target.floorplan, 'left', 1);
  deletePlanLines(target.floorplan, 'x', 41, 41);
  const saved = await WorkPackage.open(await start.encodeRegion(id, loaded.document, new Map(), new Map(), await thumbnail(loaded.document), date));
  const after = await saved.copyFiles();
  const regionTiles = terrainTiles(after, regionPath), floorTiles = terrainTiles(after, floorPath);
  assert.deepEqual(regionTiles.map(/** 目録で使う位置と幅を抜き出す。@param tile タイル @returns IDと位置・幅 */ tile => [tile.tileId,tile.x,tile.y,tile.width]), [[2,124,4,124],[3,248,4,128]]);
  assert.deepEqual(floorTiles.map(/** 目録で使う位置と幅を抜き出す。@param tile タイル @returns IDと位置・幅 */ tile => [tile.tileId,tile.x,tile.y,tile.width]), [[1,132,0,124],[2,256,0,128]]);
  assert.equal(after.has('tiles/' + regionPath + '/terrain/1.png'), false);
  for (const path of ['tiles/' + regionPath + '/terrain/3.png', 'tiles/' + floorPath + '/terrain/2.png']) assert.deepEqual(after.get(path), originalFiles.get(path));
  for (const path of ['tiles/' + regionPath + '/terrain/2.png', 'tiles/' + floorPath + '/terrain/1.png']) assert.notDeepEqual(after.get(path), originalFiles.get(path));
  const restored = await saved.loadRegion(id), restoredPlan = await loadPackageFloorplan(restored.document, restored.document.facilities[0], restored.store, false, 40);
  assert.deepEqual(restored.document.paint, loaded.document.paint);
  assert.deepEqual(restoredPlan.paint, target.floorplan.paint);
  assert.deepEqual(restoredPlan.editGrid, target.floorplan.editGrid);
  assert.deepEqual(restored.document.editGrid, loaded.document.editGrid);
  assert.equal(new TextDecoder().decode(after.get(regionPath + '/region.json')).includes('editGrid'), false);
  assert.equal(new TextDecoder().decode(after.get(regionPath + '/floorplans/' + planId + '.json')).includes('editGrid'), false);
});

test('数値層の階と重複マスクを作品へ直接戻し、保存前の差分を再読込後に適用する', /** 全層の往復と差分の独立性を確認する。@param なし @returns 完了 */ async () => {
  const work = await WorkPackage.open(await createPackageZip(await sampleFiles(), true));
  const id = work.regions[0].id, {document,store} = await work.loadRegion(id);
  const facility = document.facilities.find(/** 間取りを探す。@param f 施設 @returns 間取りがあるか */ f => f.floorplanId)!;
  const plan = facility.floorplan = await loadPackageFloorplan(document,facility,store,false,40);
  const original = structuredClone(document);
  tileDrawing(document);
  for (const data of [document.paint,document.stairs,document.labels[0].cells,plan.site,plan.floors,plan.paint,plan.basement!.site,plan.upperFloors![0].floors]) assert.ok(tileLayer(data));
  assert.deepEqual(JSON.parse(JSON.stringify(document)), JSON.parse(JSON.stringify(original)));
  const separated = new SavedLayers();
  const compact = projectJSON(document,separated);
  assert.equal(new Blob([compact]).size + separated.extraBytes,new Blob([projectJSON(original)]).size);
  const draft = draftDocument(draftJSON(document));
  assert.ok(tileLayer(draft.paint));
  assert.deepEqual(JSON.parse(JSON.stringify(draft)),JSON.parse(JSON.stringify(original)));
  const before = cloneDrawing(document);
  const at = '1,1';
  document.paint[at] = 'road';
  document.stairs[at] = 'horizontal';
  const wood = (Object.keys(plan.floors) as CellKey[]).find(/** 木の床を探す。@param key 座標 @returns 木の床か */ key => plan.floors[key] === 'wood')!;
  plan.floors[wood] = 'tatami';
  const history = new History<typeof document>();
  assert.ok(history.record(before,document));
  const request = receivedDrawing(structuredClone(workerDrawing(document)) as typeof document);
  request.paint[at] = 'water';
  assert.equal(document.paint[at],'road');
  assert.deepEqual([...request.labels[0].cells],original.labels[0].cells);
  const blob = await work.encodeRegion(id,document,new Map(),new Map(),await work.thumbnailBytes(id),date);
  const reopened = await WorkPackage.open(blob), loaded = await reopened.loadRegion(id);
  const next = loaded.document.facilities.find(/** 保存した施設を探す。@param f 施設 @returns 同じ施設か */ f => f.id === facility.id)!;
  next.floorplan = await loadPackageFloorplan(loaded.document,next,loaded.store,false,40);
  assert.equal(next.floorplan.floors[wood],'tatami');
  assert.deepEqual(next.floorplan.site,original.facilities.find(/** 元の施設を探す。@param f 施設 @returns 同じ施設か */ f=>f.id===facility.id)!.floorplan!.site);
  tileDrawing(loaded.document);
  const undone = history.undo(loaded.document);
  assert.equal(undone.paint[at],original.paint[at]);
  assert.equal(undone.stairs[at],original.stairs[at]);
  assert.equal(undone.facilities.find(/** 元の施設を探す。@param f 施設 @returns 同じ施設か */ f=>f.id===facility.id)!.floorplan!.floors[wood],'wood');
  const redone = history.redo(undone);
  assert.equal(redone.paint[at],'road');
  assert.equal(redone.stairs[at],'horizontal');
  assert.ok(tileLayer(redone.paint));
});

test('任意位置の画素をまたぐ追加と消去で別の矩形や複製を変更しない', /** 区画内外で照合する。@param なし @returns なし */ () => {
  const data = {palette:[null,'forest'], tiles:[
    {x:126,y:3,width:4,height:1,pixels:Uint8Array.of(1,0,0,1)},
    {x:131,y:3,width:1,height:1,pixels:Uint8Array.of(1)}
  ]};
  const doc = createDocument(64,32);
  doc.paint = pixelView(data) as typeof doc.paint;
  const before = cloneDrawing(doc);
  doc.paint['130,3'] = 'mountain';
  doc.paint['128,3'] = 'street';
  delete doc.paint['126,3'];
  assert.equal(data.tiles[0].pixels[0],0);
  assert.equal(before.paint['126,3'],'forest');
  assert.deepEqual({...doc.paint},{'128,3':'street','129,3':'forest','130,3':'mountain','131,3':'forest'});
  const sparse = pixelView({tiles:[{x:127,y:2,width:128,height:128,pixels:new Uint8Array(16384).fill(255,1,2)}]});
  assert.deepEqual(Array.from(sparse as CellKey[]),['128,2']);
  assert.equal(tileLayer(sparse)!.data.tiles[0].pixels.length,1);
  const mask = tiledMask(['130,3','2,5','129,3']);
  assert.ok(mask.includes('129,3'));
  assert.deepEqual([...mask],['130,3','2,5','129,3']);
});

test('描画用の切り出しもマスクの退避も編集時の順番を保つ', /** 境界色と表示順に関わる追加・塗り替え・再追加を調べる。@param なし @returns なし */ () => {
  const doc = createDocument(64,32);
  doc.paint = pixelView({palette:[null,'forest'],tiles:[
    {x:126,y:3,width:4,height:1,pixels:Uint8Array.of(1,0,0,1)}
  ]}) as typeof doc.paint;
  doc.paint['128,3']='road';
  doc.paint['127,3']='earth';
  doc.paint['129,3']='water';
  const layer = tileLayer(doc.paint)!;
  assert.deepEqual(Object.keys(layer.crop({x:126,y:3,width:4,height:1})),['126,3','129,3','128,3','127,3']);
  delete doc.paint['126,3'];
  doc.paint['126,3']='street';
  const draft = draftDocument(draftJSON(doc));
  assert.deepEqual(Object.keys(draft.paint),['129,3','128,3','127,3','126,3']);
  const edited = tileLayer(draft.paint)!;
  for (let x=126;x<130;x++) edited.set(x,3);
  edited.prune();
  assert.equal(edited.data.tiles.length,0);
  assert.equal(edited.get(129,3),undefined);
});

test('v15.0からの再保存で既存のパレット番号を保ち、全図面の草をv15.1で復元する',
  /** 既存の地形と新しい草を同じ作品に保存する。@param なし @returns 完了 */
  async () => {
    const files = await sampleFiles(), decoder = new TextDecoder();
    const manifest = JSON.parse(decoder.decode(files.get('manifest.json')));
    manifest.fileInfo.format = { formatVersion: 15, subsetVersion: 0 };
    files.set('manifest.json', new TextEncoder().encode(JSON.stringify(manifest)));
    const work = await WorkPackage.open(await createPackageZip(files));
    const state = work.drawingBase(), id = work.regions[0].id;
    state.drawing.paint['2,2'] = 'grass';
    const world = await WorkPackage.open(await work.encodeWorld(state, new Date().toISOString()));
    const { document, store } = await world.loadRegion(id);
    const facility = document.facilities.find(/** 間取りを持つ施設を選ぶ。@param item 施設 @returns 対象か */ item => item.floorplanId)!;
    facility.floorplan = await loadPackageFloorplan(document, facility, store, false, 40);
    document.paint['2,2'] = 'grass';
    facility.floorplan.paint['2,2'] = 'grass';
    const saved = await world.encodeRegion(id, document, new Map(), new Map(), await world.thumbnailBytes(id), new Date().toISOString());
    const restored = await WorkPackage.open(saved), region = await restored.loadRegion(id);
    assert.deepEqual(restored.format, { formatVersion: 15, subsetVersion: 1 });
    assert.equal(restored.drawingBase().drawing.paint['129,3'], 'water');
    assert.equal(restored.drawingBase().drawing.paint['2,2'], 'grass');
    assert.equal(region.document.paint['2,2'], 'grass');
    const place = region.document.facilities.find(/** 編集した施設を探す。@param item 施設 @returns 同一施設か */ item => item.id === facility.id)!;
    const floor = await loadPackageFloorplan(region.document, place, region.store, false, 40);
    assert.equal(floor.paint['2,2'], 'grass');
    const zip = await PackageZip.open(saved);
    for (const path of ['tiles/world/index.json', 'tiles/regions/' + id + '/index.json']) {
      const prior = JSON.parse(decoder.decode(files.get(path))).layers.terrain.palette;
      assert.deepEqual(JSON.parse(decoder.decode(await zip.read(path))).layers.terrain.palette, [...prior, 'grass']);
    }
  });

test('複数地域の一括追加でワールド地形を一度だけ読み出し、編集結果を保存する', /** 地域数に依存する重複書出しを検出する。@param なし @returns 完了 */ async () => {
  const state = worldState({name:'複数地域', cols:64, rows:64, cellKilometers:2, north:'top', wideWorldApproved:false});
  const base = await WorkPackage.open(await encodeNewWork(state,date));
  const paint = state.drawing.paint;
  paint['0,0'] = 'grass';
  let reads = 0;
  Object.defineProperty(state.drawing,'paint',{
    /** 保存対象の取得を数える。@param なし @returns 地形 */
    get() { reads++; return paint; },
  });
  const updates = [];
  for (const X of [1, 8, 15]) {
    const id = crypto.randomUUID();
    state.regions.push({id, position:{X,Y:4,SX:0,SY:0,anchor:'center'}});
    const doc = createDocument(32,32);
    doc.name = '地域' + X;
    const thumbnail = await encodeTilePng(32,32,new Uint8Array(32*32));
    updates.push({id, doc, thumbnail, ids:new Map(), sources:new Map()});
  }
  const saved = await WorkPackage.open(await base.encodeRegions(updates,date,new Set(),state));
  assert.equal(reads,1);
  assert.equal(saved.regions.length,3);
  assert.equal(saved.drawingBase().drawing.paint['0,0'],'grass');
  paint['0,0'] = 'mountain';
  const edited = await WorkPackage.open(await saved.encodeRegions(updates,date,new Set(),state));
  assert.equal(reads,2);
  assert.equal(edited.drawingBase().drawing.paint['0,0'],'mountain');
});
