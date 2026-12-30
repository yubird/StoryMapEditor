/**
 * @file 公式サンプルの形式と作品の保存往復、個別に読み込む地域や間取りの内容と参照の保持を確認する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import { parseFloorplan, restoreFloorplan } from '../../../src/features/floorplan/persistence.ts';
import { test } from 'node:test';
import assert, { deepStrictEqual, strictEqual, rejects, throws } from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { encodePackage, packageFloorplanIds, packageMapDocument, loadPackageFloorplan, unloadPackageFloorplan } from '../../../src/features/persistence/package-file.ts';
import { PackageStore } from '../../../src/features/persistence/package-store.ts';
import { joinPackage } from '../../../src/features/persistence/package-schema.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';
import { packageFixture } from '../../helpers/package.ts';
import { normalizeFurnitureNames } from '../../../src/features/placed-assets/furniture-name-history.ts';
import { replacePalette } from '../../../src/features/palette/palette.ts';
import { createPackageZip, PackageZip } from '../../../src/features/persistence/package-zip.ts';
import { readdir, readFile } from 'node:fs/promises';
import { officialSamplePath } from '../../../scripts/official-sample.ts';
import { TILED_WORK_FORMAT } from '../../../src/features/persistence/work-tiles.ts';
import { WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { fillUserPresets } from '../../helpers/package-codec.ts';
import { sampleFiles } from '../../helpers/package-sample.ts';

test('v12.0以降の公式サンプルの保存形式が各版のフォルダ名と一致する', /** 初版と現行版を含む各版の目録を確認する。@param なし @returns 検証完了 */ async () => {
  const root = new URL('../../../', import.meta.url);
  const folders = await readdir(new URL('formats/smepkg/', root));
  strictEqual(folders.includes('v12.0'), true);
  strictEqual(folders.includes(`v${TILED_WORK_FORMAT.formatVersion}.${TILED_WORK_FORMAT.subsetVersion}`), true);
  for (const folder of folders) {
    const match = /^v(\d+)\.(\d+)$/.exec(folder);
    if (!match || Number(match[1]) < 12) continue;
    const format = { formatVersion: Number(match[1]), subsetVersion: Number(match[2]) };
    const path = officialSamplePath(format);
    const zip = await PackageZip.open(new Blob([await readFile(new URL(path, root))]));
    const manifest = JSON.parse(new TextDecoder().decode(await zip.read('manifest.json')));
    deepStrictEqual(manifest.fileInfo.format, format, path);
    const world = JSON.parse(new TextDecoder().decode(await zip.read('world.json')));
    strictEqual(world.worldInfo.cellKilometers, 2, path);
  }
});

test('パッケージの保存往復で間取り ID と施設の内容を維持する', /** 保存と再読み込みを検証する。@param なし @returns 検証完了 */ async () => {
  const doc = createDocument(16, 16), facility = addFacility(doc, 2, 2); facility.floorplan = createFloorplan(doc, facility, true);
  const id = '12345678-1234-4234-8234-123456789abc', store = await PackageStore.open(await encodePackage(doc, new Map([[facility.id, id]])));
  strictEqual(packageFloorplanIds(store.region).get(facility.id), id);
  const restored = parseMapModel(JSON.stringify(joinPackage(await store.allDocuments())));
  deepStrictEqual(restored.facilities, doc.facilities);
});

test('地域だけを開き、一つの間取りを編集・保存・アンロードして再取得できる', /** 未表示の間取りを含む保存と解放を検証する。@param なし @returns 検証完了 */ async () => {
  const source = await PackageStore.open(await encodePackage(packageFixture(), new Map())), doc = packageMapDocument(source), ids = packageFloorplanIds(source.region);
  for (const facility of doc.facilities) strictEqual(facility.floorplan, undefined);
  const facility = doc.facilities[0]; facility.floorplan = await loadPackageFloorplan(doc, facility, source);
  strictEqual(doc.facilities[1].floorplan, undefined);
  facility.floorplan.objects[0].name = '改名した机'; normalizeFurnitureNames(doc);
  const next = await PackageStore.open(await encodePackage(doc, ids, source)), reloaded = packageMapDocument(next);
  deepStrictEqual(reloaded.objectNames.furniture, ['棚', '改名した机']);
  strictEqual(packageFloorplanIds(next.region).get(facility.id), ids.get(facility.id));
  unloadPackageFloorplan(facility); strictEqual(facility.floorplan, undefined);
  facility.floorplan = await loadPackageFloorplan(doc, facility, next); strictEqual(facility.floorplan.objects[0].name, '改名した机');
  const other = reloaded.facilities[1]; other.floorplan = await loadPackageFloorplan(reloaded, other, next);
  strictEqual(other.floorplan.objects[0].name, '棚'); strictEqual(other.floorplan.objects[0].color, '#123456');
  facility.floorplan.objects = []; normalizeFurnitureNames(doc); deepStrictEqual(doc.objectNames.furniture, ['棚']);
});

test('地域の施設と名称範囲の色を復元し、保存元と別の読み込み結果を保持する', /** パレット展開と編集による保存元への影響を確認する。@param なし @returns 検証完了 */ async () => {
  const doc = packageFixture(), facility = doc.facilities[0];
  doc.palettes.map.push({ id: 'custom', name: '試験色', color: '#123456' });
  facility.paletteId = 'custom';
  doc.labels.push({ id: 'range', name: '範囲', cells: ['0,0'], label: { X: 0, Y: 0, SX: 0, SY: 0 }, fontSize: 12, paletteId: 'custom' });
  const store = await PackageStore.open(await encodePackage(doc, new Map()));
  const original = structuredClone(store.region), first = packageMapDocument(store);
  strictEqual(first.facilities[0].fillColor, '#123456');
  strictEqual(first.labels[0].fillColor, '#123456');
  first.facilities[0].name = '編集中';
  first.labels[0].cells.push('1,0');
  deepStrictEqual(store.region, original);
  const second = packageMapDocument(store);
  strictEqual(second.facilities[0].name, facility.name);
  deepStrictEqual(second.labels[0].cells, ['0,0']);
});

test('未表示の間取りのパレット削除と新規作成・削除・Undo用保存元を扱う', /** 参照とパレットの変更を検証する。@param なし @returns 検証完了 */ async () => {
  const source = await PackageStore.open(await encodePackage(packageFixture(), new Map())), doc = packageMapDocument(source), ids = packageFloorplanIds(source.region);
  replacePalette(doc, 'floorplan', [doc.palettes.floorplan[0]]);
  const removed = doc.facilities.pop()!, sources = new Map<string, PackageStore>(); for (const id of ids.values()) sources.set(id, source);
  const added = addFacility(doc, 12, 12); added.floorplan = createFloorplan(doc, added, false); added.floorplan.entrances = [];
  const saved = await PackageStore.open(await encodePackage(doc, ids, sources));
  strictEqual(packageFloorplanIds(saved.region).has(removed.id), false);
  strictEqual(packageFloorplanIds(saved.region).has(added.id), true);
  const loaded = packageMapDocument(saved), plan = await loadPackageFloorplan(loaded, loaded.facilities[0], saved);
  strictEqual(plan.objects[0].paletteId, doc.palettes.floorplan[0].id); strictEqual(plan.objects[0].color, doc.palettes.floorplan[0].color);
  // 保存後に削除をUndoした場合も、旧保存元から戻せる。
  for (const id of packageFloorplanIds(saved.region).values()) sources.set(id, saved);
  doc.facilities.push(removed);
  const restored = await PackageStore.open(await encodePackage(doc, ids, sources)); strictEqual(packageFloorplanIds(restored.region).get(removed.id), removed.floorplanId);
  await rejects(/** 保存元なしで未表示の間取りを保存する。@param なし @returns パッケージ */ () => encodePackage(doc, ids), /保存元/);
});

test('家具名索引の欠落は現行形式の必須条件違反として拒否する', /** 索引のない現行形式を拒否する。@param なし @returns 検証完了 */ async () => {
  const source = await PackageStore.open(await encodePackage(packageFixture(), new Map())), files = await source.allDocuments();
  delete (files['manifest.json'] as Record<string, unknown>).furnitureNames;
  const values = new Map<string, Uint8Array<ArrayBuffer>>(); for (const [path, value] of Object.entries(files)) values.set(path, new TextEncoder().encode(JSON.stringify(value)));
  await rejects(PackageStore.open(await createPackageZip(values)), /JSON/);
});

test('検証失敗の未表示間取りを元JSONのまま保存し、別施設の編集を保持する', /** 配置不整合とJSON構造不正を保存で失わないことを確認する。@param なし @returns 検証完了 */ async () => {
  const initial = await PackageStore.open(await encodePackage(packageFixture(), new Map())), entries = await initial.allDocuments();
  const id = packageFloorplanIds(initial.region).values().next().value!, path = `floorplans/${id}.json`;
  (entries[path] as { floorplan: { objects: unknown } }).floorplan.objects = null;
  const files = new Map<string, Uint8Array<ArrayBuffer>>(); for (const [name, value] of Object.entries(entries)) files.set(name, new TextEncoder().encode(JSON.stringify(value)));
  const source = await PackageStore.open(await createPackageZip(files)), doc = packageMapDocument(source);
  await rejects(/** 壊れた間取りを検証する。@param なし @returns 検証 */ () => loadPackageFloorplan(doc, doc.facilities[0], source));
  doc.facilities[1].name = '変更した施設';
  const next = await PackageStore.open(await encodePackage(doc, packageFloorplanIds(source.region), source));
  deepStrictEqual(await next.floorplanBytes(id), await source.floorplanBytes(id));
  strictEqual(packageMapDocument(next).facilities[1].name, '変更した施設');
});


test('検証済み間取りのモデル復元は全体配置検証を繰り返さない', /** 構築結果の一致と検証経路の分離を確認する。@param なし @returns なし */ () => {
  const plan = packageFixture().facilities[0].floorplan!;
  deepStrictEqual(restoreFloorplan(plan), parseFloorplan(plan));
  plan.floors = {};
  throws(/** 家具の床がない配置を検証する。@param なし @returns モデル */ () => parseFloorplan(plan), /家具/);
  strictEqual(restoreFloorplan(plan).objects.length, plan.objects.length);
});

test('JSONとして読めない間取りもマップ保存で元のバイト列を保持する', /** 内容の解釈に失敗しても保存で削除・置換しないことを確認する。@param なし @returns 完了 */ async () => {
  const initial = await PackageStore.open(await encodePackage(packageFixture(), new Map())), entries = await initial.allDocuments();
  const id = packageFloorplanIds(initial.region).values().next().value!, path = `floorplans/${id}.json`;
  const files = new Map<string, Uint8Array<ArrayBuffer>>(); for (const [name, value] of Object.entries(entries)) files.set(name, new TextEncoder().encode(JSON.stringify(value)));
  files.set(path, new TextEncoder().encode('{ invalid JSON'));
  const source = await PackageStore.open(await createPackageZip(files)), doc = packageMapDocument(source);
  await rejects(/** JSON構文エラーを確認する。@param なし @returns 検証 */ () => loadPackageFloorplan(doc, doc.facilities[0], source));
  const saved = await PackageStore.open(await encodePackage(doc, packageFloorplanIds(source.region), source));
  deepStrictEqual(await saved.floorplanBytes(id), files.get(path));
});

test('戸・窓・光源・移動手段は各40件を保存往復し、標準込み41件を拒否する', /** 各一覧の上限と標準分の除外を検証する。@param なし @returns 完了 */ async () => {
  const files = sampleFiles();
  fillUserPresets(files, 39);
  const work = await WorkPackage.open(await createPackageZip(files));
  const updated = await WorkPackage.open(await work.replaceFixturePresets(work.fixturePresets));
  const saved = await WorkPackage.open(await updated.encodeWorld(updated.drawingBase(), new Date().toISOString()));
  assert.equal(saved.fixturePresets.doors.length, 40);
  assert.equal(saved.fixturePresets.windows.length, 40);
  assert.equal(saved.lightPresets.length, 40);
  assert.equal(saved.travelModes.length, 40);
  const data = await saved.copyFiles();
  for (const [path, key, message] of [
    ['fixture-presets.json','doors',/戸のプリセット.*40件/],
    ['fixture-presets.json','windows',/窓のプリセット.*40件/],
    ['light-presets.json','presets',/光源プリセット.*40件/],
    ['travel-presets.json','presets',/移動手段.*40件/]
  ] as const) {
    const raw = JSON.parse(new TextDecoder().decode(data.get(path)));
    assert.equal(raw[key].length, 39);
    raw[key].push({ ...raw[key][0], id: crypto.randomUUID(), name: '超過' });
    const bad = new Map(data);
    bad.set(path, new TextEncoder().encode(JSON.stringify(raw)));
    await assert.rejects(WorkPackage.open(await createPackageZip(bad)), message);
  }
  for (const kind of ['doors', 'windows'] as const) {
    const fixtures = structuredClone(saved.fixturePresets);
    fixtures[kind].push({ ...fixtures[kind][1], id: crypto.randomUUID(), name: '超過' });
    await assert.rejects(saved.replaceFixturePresets(fixtures), /40件/);
  }
  for (const key of ['lightPresets', 'travelModes'] as const) {
    const state = saved.drawingBase();
    if (key === 'lightPresets') state.lightPresets!.push({ ...saved.lightPresets[1], id: crypto.randomUUID() });
    else state.travelModes.push({ ...saved.travelModes[1], id: crypto.randomUUID() });
    await assert.rejects(saved.encodeWorld(state, new Date().toISOString()), /40件/);
  }
});
