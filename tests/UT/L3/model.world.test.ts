/**
 * @file ワールドの作成と編集、保存した地域・間取りの参照整合性を確認する。
 * @see [ワールド](../../../docs/specs/L5/editor.world.md)
 * @see [保存と読み込み](../../../docs/specs/L1/io.package-file.md)
 */
import { WorkTileArchive } from '../../../src/features/persistence/work-tiles.ts';
import { snapWorldPosition } from '../../../src/features/world/position.ts';
import { worldPlaces } from '../../../src/features/mcp/places.ts';
import { worldCommentMarker } from '../../../src/features/world/comment-marker.ts';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { worldCreationError } from '../../../src/features/world/model.ts';
import { travelTime } from '../../../src/features/world/travel.ts';
import { hitWorldMarkerName } from '../../../src/features/directions/appearance.ts';

test('地域・目印の縦書き名称の端と間隔を倍率に合わせて判定する', /** 表示範囲の境界と非表示の除外を確認する。@param なし @returns なし */ () => {
  const ctx = {
    /** 描画状態を保存する代役。@param なし @returns なし */
    save() {},
    /** 描画状態を戻す代役。@param なし @returns なし */
    restore() {},
  } as CanvasRenderingContext2D;
  const marker = { position: point(3, 4, 1), writing: 'vertical', fontSize: 16, labelSide: 'top', labelGap: 6 } as const;
  for (const [scale, gap] of [[32, 16], [16, 10]] as const) {
    const bottom = 4.5 - gap / scale;
    assert.ok(hitWorldMarkerName(ctx, marker, '灯台', scale, { x: 3.75, y: bottom }));
    assert.ok(hitWorldMarkerName(ctx, marker, '灯台', scale, { x: 3.25, y: bottom - 1 }));
    assert.ok(!hitWorldMarkerName(ctx, marker, '灯台', scale, { x: 3.76, y: bottom }));
    assert.ok(!hitWorldMarkerName(ctx, marker, '灯台', scale, { x: 3.5, y: bottom + .01 }));
    assert.ok(!hitWorldMarkerName(ctx, marker, '灯台', scale, { x: 3.5, y: bottom - 1.01 }));
    assert.ok(!hitWorldMarkerName(ctx, { ...marker, showLabel: false }, '灯台', scale, { x: 3.5, y: bottom }));
    assert.ok(!hitWorldMarkerName(ctx, marker, undefined, scale, { x: 3.5, y: bottom }));
  }
});

test('ワールドの寸法・縮尺・広域承認を検証する', /** 境界値と不正な入力を検証する。@param なし @returns なし */ () => {
  for (const km of [1, 2, 4, 8, 16]) {
    for (const [size, wide, valid] of [[63,false,false],[64,false,true],[2048,false,true],[2049,false,false],[2049,true,true],[4096,true,true],[4097,true,false]] as const) {
      assert.equal(worldCreationError('作品', size, 64, km, wide) === '', valid);
      assert.equal(worldCreationError('作品', 64, size, km, wide) === '', valid);
    }
  }
  assert.notEqual(worldCreationError('作品', 2049, 64, 2, false), '');
  assert.equal(worldCreationError('作品', 4096, 4096, 16, true), '');
  for (const [name, x, y, km] of [[' ', 64, 64, 2], ['作品', 63, 64, 2], ['作品', 4097, 64, 2], ['作品', 64.5, 64, 2], ['作品', 64, 64, 3]] as const) assert.notEqual(worldCreationError(name, x, y, km, true), '');
});

test('移動時間を縮尺と速度から計算する', /** 代表的な所要時間を検証する。@param なし @returns なし */ () => {
  assert.equal(travelTime(4, 4), '1時間'); assert.equal(travelTime(4, 10), '24分'); assert.equal(travelTime(2, 40), '3分');
});

import { connectWorldMarkers, extendWorld, hasNearbyWorldPoint, needsWideApproval, worldState, worldStroke } from '../../../src/features/world/editing.ts';
import { History } from '../../../src/features/history/history.ts';
import { center, point } from '../../../src/utils/grid.ts';

/** 小さなワールドを作る。@param cols 列数 @returns 編集状態 */
function fixture(cols = 256) { return worldState({ name: '作品', cols, rows: 256, cellKilometers: 4, north: 'top', wideWorldApproved: false }); }

test('ワールドの操作対象と一致する頂点だけを地域・目印に接続する', /** 線分途中・記号とずれた点・未操作の点と編集前の配列を保護する。@param なし @returns なし */ () => {
  const state = fixture(), center = {x:4.5,y:5.5}, flag = {x:9.5,y:5.5};
  state.regions.push({id:'a',position:point(4,5,1)},{id:'b',position:point(7,5,1)});
  state.landmarks.push({id:'port',name:'港',subtitle:'',paletteId:state.palette[0].id,position:point(9,5,1)});
  const line = {id:'line',travelModeId:'walk',speedPercent:100,points:[center,flag]};
  const branch = {...line,id:'branch',points:[{x:4.5,y:5.49},center,{x:7.5,y:5.5}]};
  const crossing = {...line,id:'crossing',points:[{x:4.5,y:1.5},{x:4.5,y:8.5}]};
  const routes = [line,branch,crossing];
  connectWorldMarkers(state,routes,line.points);
  assert.deepEqual(routes[0].points,[{...center,regionId:'a'},{...flag,landmarkId:'port'}]);
  assert.deepEqual(routes[1].points,[{x:4.5,y:5.49},{...center,regionId:'a'},{x:7.5,y:5.5}]);
  assert.equal(routes[2],crossing);
  assert.deepEqual(line.points,[{x:4.5,y:5.5},{x:9.5,y:5.5}]);
  state.regions.push({id:'c',position:point(9,5,1)});
  const ambiguous = [line];
  connectWorldMarkers(state,ambiguous,[flag]);
  assert.equal(ambiguous[0],line);
  connectWorldMarkers(state,ambiguous,[{...flag,landmarkId:'port'}]);
  assert.deepEqual(ambiguous[0].points[1],{...flag,landmarkId:'port'});
});

test('左上の拡張は地形・名称範囲を基準セル単位で追従させる', /** 座標と履歴の整合性を検証する。@param なし @returns なし */ () => {
  const state = fixture(); state.drawing.paint['2,3'] = 'forest';
  state.drawing.labels = [{ id: 'name', name: '国', cells: ['2,3'], label: point(2, 3, 1), fontSize: 20 }];
  const before = structuredClone(state), history = new History<typeof state>();
  extendWorld(state, 'left', 3); extendWorld(state, 'top', 2);
  assert.equal(state.drawing.paint['5,5'], 'forest'); assert.equal(state.drawing.paint['2,3'], undefined);
  assert.deepEqual(state.drawing.labels[0].cells, ['5,5']); assert.equal(state.info.cols, 259); assert.equal(state.drawing.rows, 258);
  history.record(before, state); assert.deepEqual(history.undo(state), before);
});

test('広域承認と各辺の上限を確認し、拒否時に変更しない', /** 拡張の境界を検証する。@param なし @returns なし */ () => {
  const state = fixture(2048), original = structuredClone(state);
  assert.equal(needsWideApproval(state, 'right', 1), true); assert.throws(/** 不正な拡張を試みる。@param なし @returns なし */ () => extendWorld(state, 'right', 1), /承認/); assert.deepEqual(state, original);
  extendWorld(state, 'right', 1, true); assert.equal(state.info.wideWorldApproved, true); assert.equal(needsWideApproval(state, 'right', 1), false);
  extendWorld(state, 'right', 2047); assert.equal(state.info.cols, 4096);
  assert.throws(/** 不正な拡張を試みる。@param なし @returns なし */ () => extendWorld(state, 'right', 1), /4096/); assert.throws(/** 不正な拡張を試みる。@param なし @returns なし */ () => extendWorld(state, 'bottom', .5), /4096/);
});

test('ワールドブラシの通過セルを確認する', /** 線上の基準セルを検証する。@param なし @returns なし */ () => {
  assert.deepEqual(worldStroke({ x: 0, y: 0 }, { x: 3, y: 0 }), [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }]);
});

import { landmarkAt, parseLandmarks } from '../../../src/features/world/landmarks.ts';
import { hitRegionPoint, parseWorldRegions, regionAt } from '../../../src/features/world/regions.ts';
import { encodeNewWork, WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { selectionLabel } from '../../../src/components/selection-label.ts';
import { applyNameRangeCells, transformNameRange, updateNameRangeCells } from '../../../src/features/labels/editor.ts';

test('選択対象の名称と任意の補足を共通形式で表示する', /** 名称と補足の有無を確認する。@param なし @returns なし */ () => {
  assert.equal(selectionLabel('目印', '関所', '北門'), '目印：関所（北門）');
  assert.equal(selectionLabel('部屋', '居間', ''), '部屋：居間');
  assert.equal(selectionLabel('トンネル', '', '山中'), 'トンネル');
  assert.equal(selectionLabel('施設', '施設', '  '), '施設：施設');
});

test('名称範囲の共通操作はモードごとの座標を維持する', /** セル追加・全消去拒否・中心と表示位置を検証する。@param なし @returns なし */ () => {
  const cells = new Set<`${number},${number}`>(['2,2', '3,2']); updateNameRangeCells(cells, ['4,2'], false); updateNameRangeCells(cells, ['3,2'], true);
  const label = { id: 'label', name: '範囲', cells: ['2,2'] as `${number},${number}`[], fontSize: 20, label: point(2, 2, 1) };
  assert.equal(applyNameRangeCells(label, new Set(), 1), false); assert.deepEqual(label.cells, ['2,2']);
  assert.equal(applyNameRangeCells(label, cells, 1), true); assert.equal(label.label.SX, 0); assert.equal(label.label.SY, 0);
  assert.deepEqual(center(['2,2'], 4), point(2.5, 2.5, 4));
  const regionLabel = { ...label, label: point(2.5, 2.5, 4) };
  assert.equal(applyNameRangeCells(regionLabel, new Set(['1,1', '2,2']), 4), true);
  assert.deepEqual(regionLabel.label, point(1.5, 1.5, 4));
  assert.deepEqual(transformNameRange(label, 'label', { x: 4, y: 2 }, { x: 2, y: 2 }, { cols: 16, rows: 16, division: 1 }, 'world').label, point(label.label.X + 2, label.label.Y, 1));
});
import { createPackageZip } from '../../../src/features/persistence/package-zip.ts';
import { sampleWorkFiles } from '../../helpers/world-editor.ts';
import { loadPackageFloorplan } from '../../../src/features/persistence/package-file.ts';

test('地域ポイントは基準セルで検索し、左上への拡張に追従する', /** 地域ポイントの座標を検証する。@param なし @returns なし */ () => {
  const state = fixture();
  state.regions.push({ id: 'region', position: { X: 4, Y: 5, SX: 0, SY: 0 } });
  extendWorld(state, 'left', 2); extendWorld(state, 'top', 3);
  assert.deepEqual(state.regions[0].position, { X: 6, Y: 8, SX: 0, SY: 0 });
  assert.equal(regionAt(state.regions, { x: 6, y: 8 })?.id, 'region');
  assert.equal(regionAt(state.regions, { x: 6, y: 8 }, 'region'), undefined);
  assert.equal(hitRegionPoint(state.regions, { x: 7, y: 8.5 }, 4)?.id, 'region');
  assert.equal(hitRegionPoint(state.regions, { x: 10, y: 8.5 }, 4), undefined);
  const nearby = [...state.regions, { id: 'front', position: { X: 7, Y: 8, SX: 0, SY: 0 } }];
  assert.equal(hitRegionPoint(nearby, { x: 7, y: 8.5 }, 4)?.id, 'front');
  const beforeMove = structuredClone(state), history = new History<typeof state>();
  const moved = state.regions[0];
  moved.position = snapWorldPosition({ x: 7.5, y: 8.5 }, state.info.cols, state.info.rows)!;
  assert.equal(hasNearbyWorldPoint({ ...state, regions: nearby }, moved), true);
  assert.equal(snapWorldPosition({ x: -1, y: 13 }, state.info.cols, state.info.rows), null);
  moved.position = snapWorldPosition({ x: 12.5, y: 13.5 }, state.info.cols, state.info.rows)!;
  assert.deepEqual(moved.position, point(12, 13, 1));
  assert.equal(hasNearbyWorldPoint(state, moved), false);
  history.record(beforeMove, state); assert.deepEqual(history.undo(state), beforeMove);
});
test('地域ポイントの保存データはIDと座標の重複や範囲外を拒否する', /** 有効な座標と不正データを検証する。@param なし @returns なし */ () => {
  const a = { regionId: '20000000-0000-4000-8000-000000000001', position: { anchor: 'center', X: 0, Y: 63, SX: 0, SY: 0 } };
  const b = { regionId: '20000000-0000-4000-8000-000000000002', position: { anchor: 'center', X: 1, Y: 1, SX: 0, SY: 0 } };
  assert.equal(parseWorldRegions([a, b], 64, 64).length, 2);
  for (const data of [[a, a], [a, { ...b, position: a.position }], [{ ...a, position: { ...a.position, SX: 1 } }], [{ ...a, position: { ...a.position, Y: 64 } }], [{ ...a, regionId: 'invalid' }]]) {
    assert.throws(/** 不正な一覧を読み込む。@param なし @returns 検証結果 */ () => parseWorldRegions(data, 64, 64));
  }
});

test('作品目録と地域ポイントの対応を確認し、未展開の地域と間取りを取得する', /** 作品サンプルと不正な参照を検証する。@param t 試験環境 @returns 完了 */ async t => {
  const { files, paths, region: regionId } = await sampleWorkFiles(), planId = '10000000-0000-4000-8000-000000000001';
  const work = await WorkPackage.open(await createPackageZip(files));
  const restoreTiles = t.mock.method(WorkTileArchive.prototype, 'restore');
  const plans = t.mock.method(WorkTileArchive.prototype, 'restorePlan');
  assert.deepEqual(await work.paletteUsages('floorplan', 'desk-brown'), ['形式参照用の地域 ＞ 雛形の家：机']);
  assert.deepEqual(await work.paletteUsages('floorplan', 'desk-brown', regionId), []);
  assert.equal(restoreTiles.mock.callCount(), 0);
  assert.equal(plans.mock.callCount(), 0);
  restoreTiles.mock.restore();
  plans.mock.restore();
  const secondRegion = '20000000-0000-4000-8000-000000000002', secondPlan = '10000000-0000-4000-8000-000000000002';
  const multi = new Map(files), encoder = new TextEncoder(), decoder = new TextDecoder();
  const manifestMulti = JSON.parse(decoder.decode(files.get('manifest.json'))), worldMulti = JSON.parse(decoder.decode(files.get('world.json')));
  manifestMulti.regions.push({ regionId: secondRegion, floorplans: [secondPlan] });
  worldMulti.drawingData.regionPoints.push({ regionId: secondRegion, labelGap: 0, position: { anchor: 'center', X: 4, Y: 4, SX: 0, SY: 0 } });
  worldMulti.indexes.furnitureNames[secondPlan] = worldMulti.indexes.furnitureNames[planId];
  const secondData = JSON.parse(decoder.decode(files.get(`regions/${regionId}/region.json`))); secondData.mapInfo.name = '第二地域';
  for (const facility of secondData.drawingData.facilities) if (facility.floorplanId === planId) facility.floorplanId = secondPlan;
  const secondFloor = JSON.parse(decoder.decode(files.get(`regions/${regionId}/floorplans/${planId}.json`))); secondFloor.id = secondPlan;
  multi.set('manifest.json', encoder.encode(JSON.stringify(manifestMulti))); multi.set('world.json', encoder.encode(JSON.stringify(worldMulti)));
  multi.set(`regions/${secondRegion}/region.json`, encoder.encode(JSON.stringify(secondData))); multi.set(`regions/${secondRegion}/floorplans/${secondPlan}.json`, encoder.encode(JSON.stringify(secondFloor)));
  multi.set(`regions/${secondRegion}/thumbnail.png`, files.get(`regions/${regionId}/thumbnail.png`)!);
  const tiles = `tiles/regions/${regionId}/`;
  for (const [path, bytes] of files) if (path.startsWith(tiles)) {
    const destination = path.slice(tiles.length).replace(`floorplans/${planId}/`, `floorplans/${secondPlan}/`);
    multi.set(`tiles/regions/${secondRegion}/` + destination, bytes);
  }
  const multiWork = await WorkPackage.open(await createPackageZip(multi));
  const multiPalette = await multiWork.sharedPalettes(); multiPalette.floorplan = multiPalette.floorplan.filter(/** 削除色を除く。@param entry 色 @returns 残すか */ entry => entry.id !== 'desk-brown');
  const multiReplaced = await multiWork.replaceSharedPalettes(multiPalette, /** 既存の試験画像を返す。@param なし @returns PNG */ async () => files.get(`regions/${regionId}/thumbnail.png`)!);
  assert.deepEqual(await multiReplaced.paletteUsages('floorplan', 'desk-brown'), []);
  const secondLoaded = await multiReplaced.loadRegion(secondRegion), secondFacility = secondLoaded.document.facilities.find(/** 間取りを探す。@param item 施設 @returns 該当するか */ item => item.floorplanId === secondPlan)!;
  const secondRestored = await loadPackageFloorplan(secondLoaded.document, secondFacility, secondLoaded.store, false, 40);
  assert.equal(secondRestored.objects.find(/** 対象家具を探す。@param item 家具 @returns 一致するか */ item => item.name === '机')?.paletteId, 'standard');
  assert.deepEqual(await multiWork.floorplanBytes(secondRegion, secondPlan), multi.get(`regions/${secondRegion}/floorplans/${secondPlan}.json`));
  const beforePalette = await work.sharedPalettes();
  const reduced = structuredClone(beforePalette); reduced.floorplan = reduced.floorplan.filter(/** 削除色を除く。@param item 色 @returns 残すか */ item => item.id !== 'desk-brown');
  const replaced = await work.replaceSharedPalettes(reduced, /** 既存の試験用画像を返す。@param なし @returns PNG */ async () => files.get(`regions/${regionId}/thumbnail.png`)!);
  assert.deepEqual(await replaced.paletteUsages('floorplan', 'desk-brown'), []);
  assert.deepEqual(await work.paletteUsages('floorplan', 'desk-brown'), ['形式参照用の地域 ＞ 雛形の家：机']);
  const invalidVersion = new Map(files), manifestData = JSON.parse(new TextDecoder().decode(files.get('manifest.json')));
  for (const format of [{ formatVersion: 6, subsetVersion: 2 }, { formatVersion: 7, subsetVersion: 2 }, { formatVersion: 6, subsetVersion: -1 }, { formatVersion: 6 }]) {
    manifestData.fileInfo.format = format; invalidVersion.set('manifest.json', new TextEncoder().encode(JSON.stringify(manifestData)));
    await assert.rejects(WorkPackage.open(await createPackageZip(invalidVersion)), /保存形式|番号が不正/);
  }
  assert.equal(work.regions[0].id, regionId); assert.ok((await work.regionBytes(regionId)).length > 0); assert.ok((await work.floorplanBytes(regionId, planId)).length > 0);
  assert.deepEqual(await work.regionSummary(regionId), { name: '形式参照用の地域', cols: 16, rows: 16 });
  const loadedRegion = await work.loadRegion(regionId), regionStore = loadedRegion.store, regionDoc = loadedRegion.document;
  assert.equal(regionDoc.name, '形式参照用の地域');
  const withComments = await WorkPackage.open(await work.encodeRegion(regionId, regionDoc, new Map(), new Map([[planId, regionStore]]), files.get(`regions/${regionId}/thumbnail.png`)!, '2026-11-12T00:00:00.000Z'));
  assert.deepEqual(withComments.commentData, work.commentData);
  const withoutComments = new Map(files), commentData = JSON.parse(new TextDecoder().decode(files.get('comments.json')));
  commentData.comments = commentData.comments.filter(/** 対象地域以外のコメントを残す。@param comment コメント @returns 残すか */ (comment: { regionId?: string }) => comment.regionId !== regionId);
  withoutComments.set('comments.json', new TextEncoder().encode(JSON.stringify(commentData)));
  const editableWork = await WorkPackage.open(await createPackageZip(withoutComments)), edited = await editableWork.loadRegion(regionId);
  edited.document.name = '編集した地域';
  edited.document.directions[0].labelGap = 4.25;
  const planSources = new Map([[planId, edited.store]]);
  const savedWork = await WorkPackage.open(await editableWork.encodeRegion(regionId, edited.document, new Map(), planSources, files.get(`regions/${regionId}/thumbnail.png`)!, '2026-11-12T00:00:00.000Z'));
  const savedManifest = JSON.parse(new TextDecoder().decode((await savedWork.copyFiles()).get('manifest.json'))); assert.deepEqual(savedManifest.fileInfo.format, { formatVersion: 15, subsetVersion: 1 });
  const savedRegion = (await savedWork.loadRegion(regionId)).document;
  assert.equal(savedRegion.name, '編集した地域');
  assert.equal(savedRegion.directions[0].labelGap, 4.25);
  assert.deepEqual(await savedWork.floorplanBytes(regionId, planId), await work.floorplanBytes(regionId, planId));
  assert.deepEqual(savedWork.commentData, editableWork.commentData);
  const changedPalette = structuredClone(edited.document); changedPalette.palettes.map = changedPalette.palettes.map.slice(0, 1);
  await assert.rejects(editableWork.encodeRegion(regionId, changedPalette, new Map(), planSources, files.get(`regions/${regionId}/thumbnail.png`)!, '2026-11-12T00:00:00.000Z'), /パレット/);
  const facility = regionDoc.facilities.find(/** 間取りを持つ施設を探す。@param item 施設 @returns 間取り参照があるか */ item => !!item.floorplanId); assert.ok(facility);
  assert.ok(await loadPackageFloorplan(regionDoc, facility, regionStore));
  const widePaletteDoc = structuredClone(regionDoc);
  for (let i = widePaletteDoc.palettes.floorplan.length; i < 40; i++) widePaletteDoc.palettes.floorplan.push({ id: `extra${i}`, name: `色${i}`, color: '#123456' });
  assert.ok(await loadPackageFloorplan(widePaletteDoc, facility, regionStore));
  await assert.rejects(loadPackageFloorplan(widePaletteDoc, facility, regionStore, false, 20), /20/);
  widePaletteDoc.palettes.floorplan.push({ id: 'over', name: '超過', color: '#123456' });
  await assert.rejects(loadPackageFloorplan(widePaletteDoc, facility, regionStore, false, 40), /40/);
  await assert.rejects(work.regionSummary('missing'), /地域/);
  assert.deepEqual(await work.thumbnailBytes(regionId), files.get(`regions/${regionId}/thumbnail.png`));
  await assert.rejects(work.thumbnailBytes('missing'), /地域/);
  const wrongThumbnail = new Map(files), thumbnailPath = `regions/${regionId}/thumbnail.png`, thumbnail = new Uint8Array(files.get(thumbnailPath)!);
  thumbnail[19] = 17; wrongThumbnail.set(thumbnailPath, thumbnail);
  const wrongWork = await WorkPackage.open(await createPackageZip(wrongThumbnail));
  await assert.rejects(wrongWork.thumbnailBytes(regionId), /寸法/);
  const carried = await WorkPackage.open(await wrongWork.encodeWorld(wrongWork.drawingBase(), '2026-11-12T00:00:00.000Z'));
  assert.deepEqual((await carried.copyFiles()).get(thumbnailPath), thumbnail);
  await assert.rejects(carried.thumbnailBytes(regionId), /寸法/);
  const invalidRegion = new Map(files), regionPath = `regions/${regionId}/region.json`, rawRegion = JSON.parse(new TextDecoder().decode(invalidRegion.get(regionPath)));
  rawRegion.mapInfo.cols = 15; invalidRegion.set(regionPath, new TextEncoder().encode(JSON.stringify(rawRegion)));
  const invalidWork = await WorkPackage.open(await createPackageZip(invalidRegion));
  await assert.rejects(invalidWork.thumbnailBytes(regionId), /寸法/);
  assert.equal(work.landmarks[0].name, '関所'); assert.equal(work.palette[0].id, 'standard');
  const restored = work.drawingBase();
  delete restored.landmarks[0].labelGap;
  restored.regions[0].labelGap = 7.5; restored.regions[0].showLabel = false; restored.regions[0].fontSize = 28; restored.regions[0].labelSide = 'top'; restored.regions[0].writing = 'vertical';
  assert.equal(restored.info.name, '形式参照用の作品'); assert.equal(restored.drawing.paint['2,3'], 'forest');
  assert.equal(restored.regions[0].id, regionId); assert.equal(restored.landmarks[0].name, '関所');
  restored.info.name = restored.drawing.name = '変更後'; restored.drawing.paint['3,3'] = 'forest';
  const updated = await WorkPackage.open(await work.encodeWorld(restored, '2026-11-12T00:00:00.000Z'));
  assert.equal(updated.landmarks[0].labelGap, 0);
  assert.equal(Object.hasOwn(restored.landmarks[0], 'labelGap'), false);
  restored.landmarks[0].labelGap = 6.5;
  const spaced = await WorkPackage.open(await work.encodeWorld(restored, '2026-11-12T00:00:00.000Z'));
  assert.equal(spaced.drawingBase().landmarks[0].labelGap, 6.5);
  assert.deepEqual(updated.regions[0], { id: regionId, position: restored.regions[0].position, labelGap: 7.5, showLabel: false, fontSize: 28, labelSide: 'top', writing: 'vertical' });
  const updatedManifest = JSON.parse(new TextDecoder().decode((await updated.copyFiles()).get('manifest.json'))); assert.deepEqual(updatedManifest.fileInfo.format, { formatVersion: 15, subsetVersion: 1 });
  assert.equal(updated.drawingBase().info.name, '変更後'); assert.equal(updated.drawingBase().drawing.paint['3,3'], 'forest');
  const updatedFiles = await updated.copyFiles();
  for (const path of paths.filter(/** 編集しないファイルを選ぶ。@param item ファイル名 @returns 保存時に保持するか */ item => item.startsWith('regions/'))) assert.deepEqual(updatedFiles.get(path), files.get(path));
  assert.deepEqual(updated.commentData, work.commentData);
  assert.deepEqual(updated.commentData.comments[0].tags, ['chapter1/002.txt', '第12話でも言及']);
  const withoutRegion = structuredClone(restored); withoutRegion.regions = [];
  const removed = await WorkPackage.open(await work.encodeWorld(withoutRegion, '2026-11-12T00:00:00.000Z'));
  assert.equal(removed.regions.length, 0);
  const recovered = await WorkPackage.open(await removed.encodeWorld(restored, '2026-11-12T00:00:00.000Z', new Map([[regionId, work]])));
  assert.deepEqual(await recovered.floorplanBytes(regionId, planId), await work.floorplanBytes(regionId, planId));
  assert.equal(JSON.parse(new TextDecoder().decode((await recovered.copyFiles()).get('comments.json'))).comments.length, 3);
  const expanded = structuredClone(restored); extendWorld(expanded, 'left', 1);
  const expandedWork = await WorkPackage.open(await work.encodeWorld(expanded, '2026-11-12T00:00:00.000Z'));
  assert.equal(expandedWork.drawingBase().commentData.comments[0].position.X, restored.commentData.comments[0].position.X + 1);
  assert.deepEqual(expandedWork.drawingBase().commentData.comments.slice(1), restored.commentData.comments.slice(1));
  const copy = await work.copyFiles();
  const badComments = new Map(copy); badComments.set('comments.json', new TextEncoder().encode('{'));
  await assert.rejects(WorkPackage.open(await createPackageZip(badComments)), /comments.json/);
  badComments.set('comments.json', new TextEncoder().encode(JSON.stringify({ comments: [] })));
  await assert.rejects(WorkPackage.open(await createPackageZip(badComments)), /コメント/);
  assert.deepEqual([...copy.keys()], paths);
  for (const path of paths) assert.deepEqual(copy.get(path), files.get(path));
  const reopened = await WorkPackage.open(await createPackageZip(copy));
  assert.deepEqual(await reopened.floorplanBytes(regionId, planId), files.get(`regions/${regionId}/floorplans/${planId}.json`));
  await assert.rejects(work.floorplanBytes(regionId, 'missing'), /間取り/);
  const world = JSON.parse(new TextDecoder().decode(files.get('world.json'))); world.drawingData.regionPoints = [];
  const badIndexFiles = new Map(files), badIndexWorld = JSON.parse(new TextDecoder().decode(files.get('world.json')));
  badIndexWorld.drawingData.regionPoints[0].fontSize = 73; badIndexFiles.set('world.json', new TextEncoder().encode(JSON.stringify(badIndexWorld)));
  await assert.rejects(WorkPackage.open(await createPackageZip(badIndexFiles)), /文字サイズ/);
  delete badIndexWorld.drawingData.regionPoints[0].fontSize;
  badIndexWorld.indexes.furnitureNames = {}; badIndexFiles.set('world.json', new TextEncoder().encode(JSON.stringify(badIndexWorld)));
  await assert.rejects(WorkPackage.open(await createPackageZip(badIndexFiles)), /索引/);
  badIndexWorld.indexes.furnitureNames = { missing: [] }; badIndexFiles.set('world.json', new TextEncoder().encode(JSON.stringify(badIndexWorld)));
  await assert.rejects(WorkPackage.open(await createPackageZip(badIndexFiles)), /索引/);
  files.set('world.json', new TextEncoder().encode(JSON.stringify(world)));
  await assert.rejects(WorkPackage.open(await createPackageZip(files)), /一致/);
  files.delete('comments.json');
  await assert.rejects(WorkPackage.open(await createPackageZip(files)), /ファイル一覧/);
});

test('地域のない新規作品をタイル形式に出力する', /** ワールドの塗りと目印を出力して読み戻す。@param なし @returns 完了 */ async () => {
  const state = fixture(); state.drawing.paint['2,3'] = 'mountain';
  state.landmarks.push({ id: '50000000-0000-4000-8000-000000000001', name: '関所', subtitle: '', paletteId: 'standard', position: point(4, 5, 1) });
  state.drawing.labels.push({ id: 'label', name: '北国', cells: ['4,5', '5,5'], label: point(4, 5, 1), fontSize: 20, paletteId: 'standard', fillColor: '#86ab70', showRange: true, translucent: true });
  const work = await WorkPackage.open(await encodeNewWork(state, '2026-11-11T00:00:00.000Z'));
  assert.equal(Object.hasOwn(work.world.drawingData as object, 'trackLines'), false); assert.equal(Object.hasOwn(work.world.drawingData as object, 'tunnels'), false);
  const drawing = work.world.drawingData as { paint: Record<string, string>; landmarks: { name: string }[] };
  assert.equal(drawing.paint['2,3'], 'mountain'); assert.equal(drawing.landmarks[0].name, '関所'); assert.equal(work.regions.length, 0);
  assert.equal(work.drawingBase().drawing.paint['2,3'], 'mountain');
  assert.deepEqual(work.drawingBase().drawing.labels, state.drawing.labels);
  assert.equal(work.landmarks[0].name, '関所');
  const files = await work.copyFiles(), manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json')));
  manifest.fileInfo.format = {formatVersion:9,subsetVersion:2};
  files.set('manifest.json', new TextEncoder().encode(JSON.stringify(manifest)));
  await assert.rejects(WorkPackage.open(await createPackageZip(files)), /対応していない作品の保存形式/);
  await assert.rejects(encodeNewWork(state, '2026-02-30T00:00:00.000Z'), /保存日時/);
  await assert.rejects(encodeNewWork(state, 'invalid'), /保存日時/);
  const paletteFiles = await work.copyFiles(), workColors = JSON.parse(new TextDecoder().decode(paletteFiles.get('palettes.json')));
  for (let i = 1; i < 40; i++) workColors.map.push({ id: `color${i}`, name: `色${i}`, color: '#123456' });
  paletteFiles.set('palettes.json', new TextEncoder().encode(JSON.stringify(workColors))); await WorkPackage.open(await createPackageZip(paletteFiles));
  workColors.map.push({ id: 'over', name: '超過', color: '#123456' }); paletteFiles.set('palettes.json', new TextEncoder().encode(JSON.stringify(workColors)));
  await assert.rejects(WorkPackage.open(await createPackageZip(paletteFiles)), /40/);
  const corrupted = await work.copyFiles(), rawWorld = JSON.parse(new TextDecoder().decode(corrupted.get('world.json')));
  rawWorld.drawingData.landmarks[0].paletteId = 'missing'; corrupted.set('world.json', new TextEncoder().encode(JSON.stringify(rawWorld)));
  await assert.rejects(WorkPackage.open(await createPackageZip(corrupted)), /目印/);
  rawWorld.drawingData.landmarks[0].paletteId = 'standard'; corrupted.set('world.json', new TextEncoder().encode(JSON.stringify(rawWorld)));
  const indexPath = 'tiles/world/index.json', originalIndex = corrupted.get(indexPath)!;
  const index = JSON.parse(new TextDecoder().decode(originalIndex));
  index.layers.terrain.tiles[0].x = index.width;
  corrupted.set(indexPath, new TextEncoder().encode(JSON.stringify(index)));
  await assert.rejects(WorkPackage.open(await createPackageZip(corrupted)), /位置・寸法/);
  corrupted.set(indexPath, originalIndex);
  rawWorld.drawingData.labels[0].paletteId = 'missing'; corrupted.set('world.json', new TextEncoder().encode(JSON.stringify(rawWorld)));
  const badLabel = await WorkPackage.open(await createPackageZip(corrupted));
  assert.throws(/** 不正な色参照を復元する。@param なし @returns 編集状態 */ () => badLabel.drawingBase(), /パレット/);
  state.landmarks[0].paletteId = 'missing';
  await assert.rejects(encodeNewWork(state, '2026-11-11T00:00:00.000Z'), /目印/);
  state.landmarks[0].paletteId = 'standard';
  state.drawing.labels[0].paletteId = 'missing';
  await assert.rejects(encodeNewWork(state, '2026-11-11T00:00:00.000Z'), /パレット/);
  state.drawing.labels[0].paletteId = 'standard';
  state.regions.push({ id: '20000000-0000-4000-8000-000000000001', position: point(1, 1, 1) });
  await assert.rejects(encodeNewWork(state, '2026-11-11T00:00:00.000Z'), /地域データ/);
});
import { defaultWorldPalette, validateWorldPalette } from '../../../src/features/world/palette.ts';

test('保存された目印の色参照・座標・重複を検証する', /** 有効な目印と不正な値を確認する。@param なし @returns なし */ () => {
  const item = { id: '50000000-0000-4000-8000-000000000001', name: '関所', subtitle: '', paletteId: 'standard', position: { anchor: 'center', X: 0, Y: 63, SX: 0, SY: 0 } }, colors = new Set(['standard']);
  assert.deepEqual(parseLandmarks([item], 64, 64, colors), [{ ...item, position: point(0, 63, 1) }]);
  for (const values of [[item, item], [{ ...item, paletteId: 'missing' }], [{ ...item, subtitle: 'a\nb' }], [{ ...item, position: { ...item.position, Y: 64 } }], [{ ...item, position: { ...item.position, SX: 1 } }]]) assert.throws(/** 不正な保存値を読む。@param なし @returns 復元結果 */ () => parseLandmarks(values, 64, 64, colors));
});

test('目印の位置・色IDと拡張・Undoを扱い、施設や間取りを作らない', /** 独立した目印モデルを検証する。@param なし @returns なし */ () => {
  const state = fixture(); state.landmarks.push({ id: 'marker', name: '関所', subtitle: '国境', paletteId: 'standard', position: point(5, 6, 1) });
  const before = structuredClone(state), history = new History<typeof state>(); extendWorld(state, 'left', 2); extendWorld(state, 'top', 3);
  assert.deepEqual(state.landmarks[0].position, { X: 7, Y: 9, SX: 0, SY: 0 }); assert.equal(landmarkAt(state.landmarks, { x: 7.8, y: 9.1 })?.id, 'marker');
  assert.equal(landmarkAt(state.landmarks, { x: 7, y: 9 }, 'marker'), undefined); assert.equal(state.drawing.facilities.length, 0);
  history.record(before, state); assert.deepEqual(history.undo(state), before); assert.equal(state.landmarks[0].paletteId, 'standard');
});

test('ワールド用パレットは標準色固定で40色まで', /** 上限と固定項目、不正な参照用IDを検証する。@param なし @returns なし */ () => {
  const entries = [...defaultWorldPalette(), ...Array.from({ length: 39 }, /** 試験色を作る。@param unused 未使用 @param index 色番号 @returns 色 */ (_unused, index) => ({ id: `color${index}`, name: `色${index}`, color: '#123456' }))];
  assert.equal(validateWorldPalette(entries).length, 40);
  assert.throws(/** 上限を超える色を検証する。@param なし @returns 検証済み配列 */ () => validateWorldPalette([...entries, { id: 'over', name: '超過', color: '#112233' }]), /40/);
  assert.throws(/** 標準色の変更を検証する。@param なし @returns 検証済み配列 */ () => validateWorldPalette([{ id: 'standard', name: '標準色', color: '#123456' }]), /変更/);
  assert.throws(/** 重複IDを検証する。@param なし @returns 検証済み配列 */ () => validateWorldPalette([...defaultWorldPalette(), ...defaultWorldPalette()]), /ID/);
});

test('ワールドコメントとScenarioは保存往復し、範囲拡張に追従する', /** 作品の保存と座標追従を確認する。@param なし @returns 完了 */ async () => {
  const state = fixture();
  state.scenarioLayers = [{ name: '章', type: 'integer' }];
  state.commentData.scenarioItems = [{ id: '30000000-0000-4000-8000-000000000001', parentId: null, value: 1, order: 0 }];
  state.commentData.comments = [{ commentId: '40000000-0000-4000-8000-000000000001', commentTarget: 'world', position: { X: 3, Y: 4, SX: 0, SY: 0 }, scenarioItemId: state.commentData.scenarioItems[0].id, order: 0, memo: '最初\n次', createdTimestamp: '2026-11-12T00:00:00.000Z', updatedTimestamp: '2026-11-12T00:00:00.000Z' }];
  const first = await WorkPackage.open(await encodeNewWork(state, '2026-11-12T00:00:00.000Z'));
  const restored = first.drawingBase(); assert.deepEqual(restored.commentData, state.commentData); assert.deepEqual(restored.scenarioLayers, state.scenarioLayers);
  extendWorld(restored, 'left', 2); extendWorld(restored, 'top', 1);
  const second = await WorkPackage.open(await first.encodeWorld(restored, '2026-11-12T01:00:00.000Z'));
  assert.deepEqual(second.drawingBase().commentData.comments[0].position, { X: 5, Y: 5, SX: 0, SY: 0 });
  assert.equal(second.drawingBase().commentData.comments[0].updatedTimestamp, '2026-11-12T00:00:00.000Z');
});

test('作品形式v15.1の表示位置は保存往復し旧形式と不正値を拒否する', /** 任意の表示位置と形式番号を検証する。@param なし @returns 完了 */ async () => {
  const state = fixture(); state.viewport = { zoom: 1.25, left: 140, top: 220 };
  const blob = await encodeNewWork(state, '2026-11-12T00:00:00.000Z'), work = await WorkPackage.open(blob); assert.deepEqual(work.drawingBase().viewport, state.viewport);
  const original = await work.copyFiles(), manifest = JSON.parse(new TextDecoder().decode(original.get('manifest.json'))); assert.deepEqual(manifest.fileInfo.format, { formatVersion: 15, subsetVersion: 1 });
  for (const viewport of [null, {}, { zoom: 0, left: 1, top: 1 }, { zoom: 5, left: 1, top: 1 }, { zoom: 1, left: -1, top: 0 }, { zoom: 1, left: 0 }]) {
    const files = new Map(original), world = JSON.parse(new TextDecoder().decode(files.get('world.json'))); world.viewport = viewport; files.set('world.json', new TextEncoder().encode(JSON.stringify(world)));
    await assert.rejects(WorkPackage.open(await createPackageZip(files)), /不正/);
  }
  const old = new Map(original), world = JSON.parse(new TextDecoder().decode(old.get('world.json'))); delete world.viewport; manifest.fileInfo.format = { formatVersion: 6, subsetVersion: 0 }; old.delete('fixture-presets.json'); old.set('world.json', new TextEncoder().encode(JSON.stringify(world))); old.set('manifest.json', new TextEncoder().encode(JSON.stringify(manifest)));
  await assert.rejects(WorkPackage.open(await createPackageZip(old)), /保存形式/);
  manifest.fileInfo.format = { formatVersion: 6, subsetVersion: 1 }; old.set('manifest.json', new TextEncoder().encode(JSON.stringify(manifest))); await assert.rejects(WorkPackage.open(await createPackageZip(old)), /保存形式/);
});

test('同じ所属セルの交点と中央では一致する記号だけに接続する', /** 自由頂点からの再接続と交点の当たり判定を確認する。@param なし @returns なし */ () => {
  const state = fixture(), corner = { x: 4, y: 5 }, center = { x: 4.5, y: 5.5 };
  state.regions.push({ id: 'a', position: { ...point(4, 5, 1), anchor: 'corner' } });
  state.landmarks.push({ id: 'b', name: '港', subtitle: '', paletteId: state.palette[0].id, position: point(4, 5, 1) });
  const routes = [{ id: 'line', travelModeId: 'walk', speedPercent: 100, points: [corner, center] }];
  connectWorldMarkers(state, routes, routes[0].points);
  assert.deepEqual(routes[0].points, [{ ...corner, regionId: 'a' }, { ...center, landmarkId: 'b' }]);
  assert.equal(hitRegionPoint(state.regions, center, 16), undefined);
  assert.equal(hitRegionPoint(state.regions, corner, 16)?.id, 'a');
});

test('1kmでの交点の位置をMCPに渡し、コメントは記号と重なる場合だけずらす', /** 交点の実座標、ルート距離、コメント描画用の補正を確認する。@param なし @returns なし */ () => {
  const state = worldState({ name: '作品', cols: 64, rows: 64, cellKilometers: 1, north: 'top', wideWorldApproved: false });
  const position = { X: 4, Y: 5, SX: 0, SY: 0, anchor: 'corner' } as const;
  state.regions.push({ id: 'a', position });
  state.landmarks.push({ id: 'b', name: '港', subtitle: '', paletteId: state.palette[0].id, position: { ...position, X: 12 } });
  state.drawing.routes = [{ id: 'line', travelModeId: 'walk', speedPercent: 100, points: [{ x: 4, y: 5, regionId: 'a' }, { x: 12, y: 5, landmarkId: 'b' }] }];
  const result = worldPlaces(state, new Map(), 'get_place', { id: 'line' });
  assert.equal(result.cellMeters, 1000);
  assert.equal(result.places[0].properties?.distanceMeters, 8000);
  const markers = worldPlaces(state, new Map(), 'find_places', {});
  assert.deepEqual(markers.places.find(/** 地域を選ぶ。@param item 照会対象 @returns 一致するか */ item => item.id === 'a')?.point, { x: 4, y: 5 });
  assert.deepEqual(markers.places.find(/** 目印を選ぶ。@param item 照会対象 @returns 一致するか */ item => item.id === 'b')?.point, { x: 12, y: 5 });
  const comment = { commentId: 'c', commentTarget: 'world' as const, scenarioItemId: 's', order: 0, memo: '', createdTimestamp: '', updatedTimestamp: '', position };
  assert.deepEqual(worldCommentMarker(state, 16, comment), { x: 3.5 + 13 / 16, y: 4.5 + 13 / 16 });
  assert.deepEqual(worldCommentMarker(state, 16, { ...comment, position: point(4, 5, 1) }), { x: 4, y: 5 });
  assert.deepEqual(worldCommentMarker(state, 16, { ...comment, position: { ...position, X: 7 } }), { x: 6.5, y: 4.5 });
});

test('ワールドのドラッグ位置は最寄りのセル中央か保存可能な交点に揃える', /** 辺の中点、四隅と範囲外を検証する。@param なし @returns なし */ () => {
  assert.deepEqual(snapWorldPosition({ x: 3.8, y: 4.9 }, 64, 64), { X: 4, Y: 5, SX: 0, SY: 0, anchor: 'corner' });
  assert.deepEqual(snapWorldPosition({ x: 4.1, y: 5.45 }, 64, 64), point(4, 5, 1));
  assert.deepEqual(snapWorldPosition({ x: 4, y: 5.5 }, 64, 64), point(4, 5, 1));
  assert.deepEqual(snapWorldPosition({ x: 0, y: 0 }, 64, 64), { X: 0, Y: 0, SX: 0, SY: 0, anchor: 'corner' });
  assert.deepEqual(snapWorldPosition({ x: 63.9, y: 63.9 }, 64, 64), point(63, 63, 1));
  assert.equal(snapWorldPosition({ x: -0.1, y: 0 }, 64, 64), null);
  assert.equal(snapWorldPosition({ x: 1, y: 64 }, 64, 64), null);
});

test('地域・目印・ワールドコメントの移動制限は実座標の直線距離で判定する', /** 自分自身と他図面のコメントを除外し、斜めと上下左右の境界を確認する。@param なし @returns なし */ () => {
  const state = fixture();
  const moved = { id: 'a', position: point(5, 5, 1) };
  state.regions.push(moved);
  const comment = { commentId: 'c', commentTarget: 'region' as const, scenarioItemId: 's', order: 0, memo: '', createdTimestamp: '', updatedTimestamp: '', position: point(5, 5, 1) };
  state.commentData.comments.push(comment);
  assert.equal(hasNearbyWorldPoint(state, moved), false);
  for (const [x, y] of [[4, 5], [6, 5], [5, 4], [5, 6], [5, 5]]) {
    state.regions.push({ id: 'other', position: point(x, y, 1) });
    assert.equal(hasNearbyWorldPoint(state, moved), true);
    state.regions.pop();
  }
  state.landmarks.push({ id: 'b', name: '港', subtitle: '', paletteId: 'standard', position: point(6, 6, 1) });
  assert.equal(hasNearbyWorldPoint(state, moved), false);
  state.landmarks[0].position.anchor = 'corner';
  assert.equal(hasNearbyWorldPoint(state, moved), true);
  state.landmarks.pop();
  state.commentData.comments.push({ ...comment, commentTarget: 'world', position: { ...point(5, 5, 1), anchor: 'corner' } });
  assert.equal(hasNearbyWorldPoint(state, moved), true);
});

test('新規配置はセル中央と四隅の交点にある地域をすべて検出する', /** 同じ位置の別地点と、自分自身を区別する。@param なし @returns なし */ () => {
  const state = fixture();
  const candidate = { position: point(5, 5, 1) };
  assert.equal(hasNearbyWorldPoint(state, candidate), false);
  state.regions.push({ id: 'a', position: candidate.position });
  assert.equal(hasNearbyWorldPoint(state, candidate), true);
  for (const [x, y] of [[5, 5], [6, 5], [5, 6], [6, 6]]) {
    state.regions[0].position = { ...point(x, y, 1), anchor: 'corner' };
    assert.equal(hasNearbyWorldPoint(state, candidate), true);
  }
});
