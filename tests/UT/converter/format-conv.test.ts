import { conversionPath, runConversionChain, type ConversionStep } from '../../../src/tools/format-conv/pipeline.ts';
import type { PackageDocuments } from '../../../src/features/persistence/package-schema.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, mkdtemp, lstat, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { inspectPackage, convertPackage, documentsBlob, visitSavedFloors, jsonObject, readDataFormat } from '../../../src/tools/format-conv/conversion.ts';
import { compareFormats, CONVERTER_VERSION } from '../../../src/tools/format-conv/protocol.ts';
import { writeNewPackage } from '../../../src/tools/format-conv/desktop/output.ts';
import { decodePaletteSet } from '../../../src/features/palette/file.ts';
import { formatSample as sample } from '../../helpers/format-conv.ts';

/** 変換前後で版の識別項目以外の内容が変わらないことを確認する。@param なし @returns 検証完了 */
async function conversion(): Promise<void> {
  const source = await sample(), before = structuredClone(source), inspected = await inspectPackage(await documentsBlob(source), 'sample.smepkg');
  assert.equal(inspected.summary.status, 'convertible'); assert.deepEqual(inspected.summary.issues, []);
  const result = await convertPackage(inspected), converted = await inspectPackage(result.blob, 'converted.smepkg');
  assert.equal(converted.summary.status, 'latest'); assert.deepEqual(source, before); assert.deepEqual(result.removed, []);
  const expected = await sample('v5.0');
  jsonObject(jsonObject(converted.documents['manifest.json']).fileInfo).savedTimestamp = '2026-11-07T00:00:00.000Z';
  assert.deepEqual(converted.documents, expected);
}
test('4.0から5.0へ変換し、識別項目以外の値と全階を保持する', conversion);

/** 版の比較と未対応形式・不正番号の拒否を確認する。@param なし @returns 検証完了 */
async function versions(): Promise<void> {
  assert.ok(compareFormats({ formatVersion: 4, subsetVersion: 20 }, { formatVersion: 5, subsetVersion: 0 }) < 0);
  assert.ok(compareFormats({ formatVersion: 5, subsetVersion: 1 }, { formatVersion: 5, subsetVersion: 0 }) > 0);
  for (const [formatVersion, subsetVersion, expected] of [[3, 2, 'unsupported'], [4, 1, 'unsupported'], [5, 1, 'newer'], [6, 0, 'newer']] as const) {
    const files = await sample(); jsonObject(jsonObject(files['manifest.json']).fileInfo).format = { formatVersion, subsetVersion };
    const inspected = await inspectPackage(await documentsBlob(files), 'test.smepkg'); assert.equal(inspected.summary.status, expected);
    await assert.rejects(convertPackage(inspected), /変換できる/);
  }
  for (const value of [-1, 1.5, '4', null, Infinity]) {
    assert.throws(/** 不正番号を読む。@param なし @returns 形式 */ () => readDataFormat({ fileInfo: { format: { formatVersion: value, subsetVersion: 0 } } }), /番号/);
    assert.throws(/** 不正subsetを読む。@param なし @returns 形式 */ () => readDataFormat({ fileInfo: { format: { formatVersion: 4, subsetVersion: value } } }), /番号/);
  }
}
test('番号の組を数値として比較し、未知の組と不正な番号を推測しない', versions);

/** エラーを通知し、明示的に選ばれた場合だけ建具1件を除去する。@param なし @returns 検証完了 */
async function repair(): Promise<void> {
  const files = await sample(), manifest = jsonObject(files['manifest.json']), id = (manifest.floorplans as string[])[0];
  const floor = jsonObject(jsonObject(files[`floorplans/${id}.json`]).floorplan);
  jsonObject((floor.fixtures as unknown[])[0]).fixtureVersion = 9;
  const inspected = await inspectPackage(await documentsBlob(files), 'damaged.smepkg');
  assert.equal(inspected.summary.status, 'damaged'); assert.equal(inspected.summary.issues.length, 1); assert.equal(inspected.summary.issues[0].removable, true);
  assert.match(inspected.summary.issues[0].removal!, /建具1件/);
  assert.equal(inspected.summary.issues[0].level, '1階');
  assert.ok(inspected.summary.issues[0].facilityName);
  assert.equal(inspected.summary.issues[0].target?.collection, 'fixtures');
  await assert.rejects(convertPackage(inspected), /除去/);
  const repaired = await convertPackage(inspected, true), result = await inspectPackage(repaired.blob, 'repaired.smepkg');
  assert.equal(result.summary.status, 'latest'); assert.equal(repaired.removed.length, 1);
  assert.deepEqual(jsonObject(result.documents['manifest.json']).floorplans, manifest.floorplans);
  const expected = await sample('v5.0');
  (jsonObject(jsonObject(expected[`floorplans/${id}.json`]).floorplan).fixtures as unknown[]).splice(0, 1);
  jsonObject(jsonObject(expected['manifest.json']).fileInfo).savedTimestamp = jsonObject(jsonObject(result.documents['manifest.json']).fileInfo).savedTimestamp;
  assert.deepEqual(result.documents, expected);
  const facilities = jsonObject(jsonObject(result.documents['region.json']).drawingData).facilities as Record<string, unknown>[];
  assert.equal(facilities.length, 2); assert.equal(facilities[0].floorplanId, id);
  assert.ok(files[`floorplans/${id}.json`]);
  const regionBad = await sample(); jsonObject(jsonObject(regionBad['region.json']).mapInfo).cols = -1;
  const invalid = await inspectPackage(await documentsBlob(regionBad), 'invalid.smepkg');
  assert.equal(invalid.summary.status, 'damaged'); assert.equal(invalid.summary.issues[0].removable, false);
  await assert.rejects(convertPackage(invalid, true), /除去/);
}
test('エラー除去の明示選択・対象表示・建具1件の除去と全階保持・除去不能を検証する', repair);

/** 床なしの家具だけを除去し、家具名索引と他の全データを保持・更新する。@param なし @returns 検証完了 */
async function repairFurniture(): Promise<void> {
  const files = await sample(), id = (jsonObject(files['manifest.json']).floorplans as string[])[0], path = `floorplans/${id}.json`;
  const floor = jsonObject(jsonObject(files[path]).floorplan), item = jsonObject((floor.objects as unknown[])[0]);
  item.origin = { X: 10, Y: 10, SX: 0, SY: 0 };
  jsonObject((floor.fixtures as unknown[])[0]).fixtureVersion = 9;
  const before = structuredClone(files), inspected = await inspectPackage(await documentsBlob(files), 'furniture.smepkg');
  assert.equal(inspected.summary.issues.length, 2); assert.ok(inspected.summary.issues.every(removable));
  const result = await inspectPackage((await convertPackage(inspected, true)).blob, 'repaired.smepkg'); assert.equal(result.summary.status, 'latest');
  const expected = await sample('v5.0'), expectedFloor = jsonObject(jsonObject(expected[path]).floorplan); expectedFloor.objects = []; expectedFloor.fixtures = [];
  jsonObject(jsonObject(expected['manifest.json']).furnitureNames)[id] = [];
  jsonObject(jsonObject(expected['manifest.json']).fileInfo).savedTimestamp = jsonObject(jsonObject(result.documents['manifest.json']).fileInfo).savedTimestamp;
  assert.deepEqual(result.documents, expected); assert.deepEqual(files, before);
  /** 問題が個別除去可能か確認する。@param issue 問題 @returns 除去可能か */
  function removable(issue: { removable: boolean }): boolean { return issue.removable; }
}
test('複数の制約エラーを列挙し、建具と家具だけを除去して索引を更新する', repairFurniture);

/** 競合する家具のどちらを残すか不明な場合と、間取り構造の破損時は全体を捨てず中止する。@param なし @returns 検証完了 */
async function unrepairable(): Promise<void> {
  const files = await sample(), id = (jsonObject(files['manifest.json']).floorplans as string[])[0], path = `floorplans/${id}.json`;
  const floor = jsonObject(jsonObject(files[path]).floorplan), objects = floor.objects as Record<string, unknown>[];
  objects.push({ ...structuredClone(objects[0]), id: 'second-desk' });
  const overlap = await inspectPackage(await documentsBlob(files), 'overlap.smepkg');
  assert.equal(overlap.summary.issues.length, 2); assert.ok(overlap.summary.issues.every(fatal));
  await assert.rejects(convertPackage(overlap, true), /除去/);
  objects.pop(); floor.division = 2;
  const broken = await inspectPackage(await documentsBlob(files), 'broken.smepkg'); assert.ok(broken.summary.issues.some(fatal));
  await assert.rejects(convertPackage(broken, true), /除去/); assert.ok(broken.documents[path]);
  /** 除去不能か確認する。@param issue 問題 @returns 除去不能か */
  function fatal(issue: { removable: boolean }): boolean { return !issue.removable; }
}
test('家具同士の競合や構造破損では、間取り全体を除去せず変換を拒否する', unrepairable);

/** 上階だけの建具と柱に重なる家具を特定し、他階や柱を削除しない。@param なし @returns 検証完了 */
async function locatedRepairs(): Promise<void> {
  const files = await sample(), id = (jsonObject(files['manifest.json']).floorplans as string[])[0], path = `floorplans/${id}.json`;
  const floor = jsonObject(jsonObject(files[path]).floorplan), upper = jsonObject((floor.upperFloors as unknown[])[0]);
  const fixture = structuredClone((floor.fixtures as Record<string, unknown>[])[0]); fixture.fixtureVersion = 9; upper.fixtures = [fixture];
  jsonObject((floor.objects as unknown[])[0]).origin = { X: 7, Y: 7, SX: 0, SY: 0 };
  const inspected = await inspectPackage(await documentsBlob(files), 'located.smepkg');
  assert.equal(inspected.summary.issues.length, 2); assert.equal(inspected.summary.issues[0].level, '2階');
  assert.match(inspected.summary.issues[1].message, /柱/);
  const result = await inspectPackage((await convertPackage(inspected, true)).blob, 'result.smepkg'); assert.equal(result.summary.status, 'latest');
  const actual = jsonObject(jsonObject(result.documents[path]).floorplan);
  assert.equal((actual.fixtures as unknown[]).length, 1); assert.equal((actual.pillars as unknown[]).length, 1);
  assert.deepEqual(actual.objects, []); assert.deepEqual(jsonObject((actual.upperFloors as unknown[])[0]).fixtures, []);
}
test('階と要素を特定し、上階の建具と柱に重なる家具だけを除去する', locatedRepairs);

/** 5.0の家具除去を検証し、建物登録に含まれる家具は自動除去しない。@param なし @returns 検証完了 */
async function latestAndRegistered(): Promise<void> {
  const files = await sample('v5.0'), id = (jsonObject(files['manifest.json']).floorplans as string[])[0], path = `floorplans/${id}.json`;
  const floor = jsonObject(jsonObject(files[path]).floorplan), item = jsonObject((floor.objects as unknown[])[0]); item.origin = { X: 10, Y: 10, SX: 0, SY: 0 };
  const inspected = await inspectPackage(await documentsBlob(files), 'bad5.smepkg'); assert.equal(inspected.summary.issues.length, 1); assert.equal(inspected.summary.issues[0].removable, true);
  const result = await inspectPackage((await convertPackage(inspected, true)).blob, 'repaired5.smepkg'); assert.equal(result.summary.status, 'latest');
  const expected = await sample('v5.0'); jsonObject(jsonObject(expected[path]).floorplan).objects = []; jsonObject(jsonObject(expected['manifest.json']).furnitureNames)[id] = [];
  jsonObject(jsonObject(expected['manifest.json']).fileInfo).savedTimestamp = jsonObject(jsonObject(result.documents['manifest.json']).fileInfo).savedTimestamp;
  assert.deepEqual(result.documents, expected);
  floor.buildings = [{ id: 'building', name: '家', subtitle: '', fontSize: 16, label: { x: 5, y: 5 }, anchor: { x: 5, y: 5 }, needsReview: false, selection: { levels: { 1: { floors: [], site: [], walls: [], pillars: [], rooms: [], labels: [], objects: [item.id] } }, connections: [], count: 1 } }];
  const registered = await inspectPackage(await documentsBlob(files), 'registered.smepkg'); assert.equal(registered.summary.issues[0].removable, false); assert.match(registered.summary.issues[0].message, /建物登録/);
  await assert.rejects(convertPackage(registered, true), /除去/);
}
test('5.0でも家具1件だけを除去し、建物登録の参照がある場合は変換を中止する', latestAndRegistered);

/** 欠落する家具名索引の生成と5.0での必須条件を確認する。@param なし @returns 検証完了 */
async function indexRules(): Promise<void> {
  const files = await sample(); delete jsonObject(files['manifest.json']).furnitureNames;
  const inspected = await inspectPackage(await documentsBlob(files), 'indexless.smepkg'); assert.equal(inspected.summary.status, 'convertible');
  const result = await inspectPackage((await convertPackage(inspected)).blob, 'index.smepkg');
  assert.ok(jsonObject(result.documents['manifest.json']).furnitureNames);
  delete jsonObject(result.documents['manifest.json']).furnitureNames;
  const invalid = await inspectPackage(await documentsBlob(result.documents), 'bad5.smepkg'); assert.equal(invalid.summary.status, 'damaged');
}
test('4.0の家具名索引を補い、5.0では索引欠落を拒否する', indexRules);

/** 5.0に世代項目が残る場合と、4.0の旧配置を黙って変換しないことを確認する。@param なし @returns 検証完了 */
async function markerRules(): Promise<void> {
  const files = await sample('v5.0');
  for (const [path, value] of Object.entries(files)) if (path.startsWith('floorplans/')) visitSavedFloors(jsonObject(value).floorplan, addMarker);
  const invalid = await inspectPackage(await documentsBlob(files), 'marker.smepkg'); assert.equal(invalid.summary.status, 'damaged');
  const legacy = await sample();
  for (const [path, value] of Object.entries(legacy)) if (path.startsWith('floorplans/')) visitSavedFloors(jsonObject(value).floorplan, removeLayout);
  const old = await inspectPackage(await documentsBlob(legacy), 'legacy.smepkg'); assert.equal(old.summary.status, 'damaged');
  await assert.rejects(convertPackage(old), /除去/);
  /** 廃止した建具版を追加する。@param floor 階 @returns なし */
  function addMarker(floor: Record<string, unknown>): void { for (const fixture of floor.fixtures as unknown[]) jsonObject(fixture).fixtureVersion = 1; }
  /** 接続の版を削除して旧配置にする。@param floor 階 @returns なし */
  function removeLayout(floor: Record<string, unknown>): void { for (const connection of floor.connections as unknown[] ?? []) delete jsonObject(connection).layoutVersion; }
}
test('5.0の廃止項目と4.0の旧配置を推測して受理しない', markerRules);

/** 既存ファイル・シンボリックリンク・競合時の上書きを防ぎ、一時ファイルを残さない。@param なし @returns 検証完了 */
async function exclusiveOutput(): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'storymap-conv-output-')), target = join(dir, 'saved.smepkg');
  await writeNewPackage(target, new Uint8Array([1, 2]));
  await assert.rejects(writeNewPackage(target, new Uint8Array([3])), { code: 'EEXIST' }); assert.deepEqual([...await readFile(target)], [1, 2]);
  const alias = join(dir, 'alias.smepkg'); await symlink(target, alias);
  await assert.rejects(writeNewPackage(alias, new Uint8Array([4])), { code: 'EEXIST' }); assert.ok((await lstat(alias)).isSymbolicLink());
  const race = join(dir, 'race.smepkg');
  const results = await Promise.allSettled([writeNewPackage(race, new Uint8Array([5])), writeNewPackage(race, new Uint8Array([6]))]);
  assert.equal(results.filter(/** 成功を数える。@param result 結果 @returns 成功か */ result => result.status === 'fulfilled').length, 1);
  assert.deepEqual((await readdir(dir)).sort(), ['alias.smepkg', 'race.smepkg', 'saved.smepkg']);
}
test('変換先を排他的に作成し、既存データと同時保存の競合を保護する', exclusiveOutput);

/** パレット雛形と独立したアプリ番号の整合を確認する。@param なし @returns 検証完了 */
async function paletteAndVersion(): Promise<void> {
  const palettes = await decodePaletteSet(new Blob([await readFile(new URL('../../../formats/smepalette/v1/sample.smepalette', import.meta.url))])); assert.equal(palettes.map.length, 2);
  const metadata = JSON.parse(await readFile(new URL('../../../src/tools/format-conv/package.json', import.meta.url), 'utf8')) as { version: string }; assert.equal(metadata.version, CONVERTER_VERSION);
}
test('パレット雛形のインポートと変換アプリの版表示を確認する', paletteAndVersion);

/** 架空の試験形式だけで直列変換・番号更新・元データ保護を確認する。@param なし @returns 検証完了 */
async function sequentialSteps(): Promise<void> {
  const source = { 'manifest.json': { fileInfo: { format: { formatVersion: 90, subsetVersion: 0 } } }, 'test.json': { value: 2 } }, before=structuredClone(source);
  const trace:string[]=[], steps:ConversionStep[]=[
    {from:{formatVersion:91,subsetVersion:0},to:{formatVersion:92,subsetVersion:0},convert:second},
    {from:{formatVersion:90,subsetVersion:0},to:{formatVersion:91,subsetVersion:0},convert:first},
  ];
  const result=await runConversionChain(source,{formatVersion:92,subsetVersion:0},steps);
  assert.deepEqual(trace,['first','second']); assert.equal(jsonObject(result['test.json']).value,9);
  assert.deepEqual(readDataFormat(result['manifest.json']),{formatVersion:92,subsetVersion:0}); assert.deepEqual(source,before);
  const unchanged=await runConversionChain(result,{formatVersion:92,subsetVersion:0},steps);
  assert.deepEqual(unchanged,result);assert.notEqual(unchanged,result);assert.deepEqual(trace,['first','second']);
  /** 1段目を実行する。@param files 作業用JSON @returns 完了 */
  async function first(files:PackageDocuments):Promise<void>{assert.equal(readDataFormat(files['manifest.json']).formatVersion,90);trace.push('first');jsonObject(files['test.json']).value=(jsonObject(files['test.json']).value as number)+1;}
  /** 2段目で1段目の結果と更新済み番号を使う。@param files 作業用JSON @returns なし */
  function second(files:PackageDocuments):void{assert.equal(readDataFormat(files['manifest.json']).formatVersion,91);trace.push('second');jsonObject(files['test.json']).value=(jsonObject(files['test.json']).value as number)*3;}
}
test('試験専用の2段変換は登録順に依存せず順次実行し、元データを保持する',sequentialSteps);

/** 途中失敗・経路欠落・不正な登録で後続処理を実行しないことを確認する。@param なし @returns 検証完了 */
async function failedSteps():Promise<void>{
  const source={'manifest.json':{fileInfo:{format:{formatVersion:90,subsetVersion:0}}},'test.json':{value:2}},before=structuredClone(source),trace:string[]=[];
  const steps:ConversionStep[]=[
    {from:{formatVersion:90,subsetVersion:0},to:{formatVersion:91,subsetVersion:0},convert:fail},
    {from:{formatVersion:91,subsetVersion:0},to:{formatVersion:92,subsetVersion:0},convert:later},
  ];
  await assert.rejects(runConversionChain(source,{formatVersion:92,subsetVersion:0},steps),/v90.0 → v91.0.*試験エラー/);
  assert.deepEqual(trace,['failed']);assert.deepEqual(source,before);trace.length=0;
  await assert.rejects(runConversionChain(source,{formatVersion:93,subsetVersion:0},steps),/変換手順がありません/);assert.deepEqual(trace,[]);
  assert.throws(/** 入力形式の分岐を拒否する。@param なし @returns 経路 */()=>conversionPath(steps[0].from,steps[1].to,[steps[0],steps[0]]),/重複/);
  assert.throws(/** 後退する登録を拒否する。@param なし @returns 経路 */()=>conversionPath(steps[0].from,steps[1].to,[{...steps[0],to:steps[0].from}]),/新しい形式/);
  assert.equal(conversionPath(steps[0].from,{formatVersion:90,subsetVersion:1},steps),null);
  /** 作業用データ変更後に失敗する。@param files 作業用JSON @returns 完了 */
  async function fail(files:PackageDocuments):Promise<void>{jsonObject(files['test.json']).value=99;trace.push('failed');throw new Error('試験エラー');}
  /** 実行されてはいけない後続処理。@param files 作業用JSON @returns なし */
  function later(files:PackageDocuments):void{trace.push('later');jsonObject(files['test.json']).value=100;}
}
test('変換途中の失敗・経路欠落・分岐・後退を拒否し、後続処理と元データを保護する',failedSteps);


/** 除去可能と除去不能の問題が混在する場合も、入力を保持して処理を中止する。@param なし @returns 検証完了 */
async function mixedRepairability(): Promise<void> {
  const files = await sample(), id = (jsonObject(files['manifest.json']).floorplans as string[])[0], path = `floorplans/${id}.json`;
  const floor = jsonObject(jsonObject(files[path]).floorplan), fixture = jsonObject((floor.fixtures as unknown[])[0]), objects = floor.objects as Record<string, unknown>[];
  fixture.fixtureVersion = 9; objects.push({ ...structuredClone(objects[0]), id: 'overlapping-desk' });
  const before = structuredClone(files), inspected = await inspectPackage(await documentsBlob(files), 'mixed.smepkg');
  assert.equal(inspected.summary.status, 'damaged'); assert.ok(inspected.summary.issues.some(/** 除去可能か。@param issue 問題 @returns 除去可能か */ issue => issue.removable));
  assert.ok(inspected.summary.issues.some(/** 除去不能か。@param issue 問題 @returns 除去不能か */ issue => !issue.removable));
  const inspectedBefore = structuredClone(inspected.documents);
  await assert.rejects(convertPackage(inspected, true), /除去/);
  assert.deepEqual(inspected.documents, inspectedBefore); assert.deepEqual(files, before);
}
test('除去可能・除去不能が混在すると修復を中止し入力データを保持する', mixedRepairability);

/** 5.0の接続に旧版番号が混入した場合は、推測や自動除去を行わない。@param なし @returns 検証完了 */
async function forbiddenConnectionMarker(): Promise<void> {
  const files = await sample('v5.0'), id = (jsonObject(files['manifest.json']).floorplans as string[])[0];
  const floor = jsonObject(jsonObject(files[`floorplans/${id}.json`]).floorplan);
  jsonObject((floor.connections as unknown[])[0]).layoutVersion = 2;
  const before = structuredClone(files), inspected = await inspectPackage(await documentsBlob(files), 'old-marker.smepkg');
  assert.equal(inspected.summary.status, 'damaged'); assert.ok(inspected.summary.issues.some(/** 自動除去不能な版番号のエラーか。@param issue 問題 @returns 対象か */ issue => !issue.removable && /layoutVersion/.test(issue.message)));
  await assert.rejects(convertPackage(inspected, true), /除去/); assert.deepEqual(files, before);
}
test('5.0に残った旧接続版番号は推測して変換・修復しない', forbiddenConnectionMarker);
