/**
 * @file 建具プリセットの設定値と組み合わせが登録条件を満たすことを確認する。
 * @see [戸・窓の配置と設定](../../../docs/specs/L5/editor.fixtures.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placementDimensions, defaultPresets, allowsMaterial, MATERIALS, HANDLES, canMountHandle, validateConfiguration, validatePresetName, type Configuration } from '../../../src/features/fixture-presets/model.ts';
import { parsePresets, serializePresets } from '../../../src/features/fixture-presets/persistence.ts';
import { readFileSync } from 'node:fs';
import { moveSegment, removeSegment, resizeBoundary, resizeOpening, splitSegment } from '../../../src/features/fixture-presets/editing.ts';
import { deletePreset, movePreset, savePreset } from '../../../src/features/fixture-presets/collection.ts';
import { applyPreset, parseFixtureSettings, type PresetFixture } from '../../../src/features/fixture-presets/fixture.ts';

/** 初期値と素材定義が戸・窓の制約に合い、呼び出し間で独立することを確認する。@param なし @returns なし */
function defaults(): void {
  const presets = defaultPresets(); validateConfiguration('door', presets.doors[0].configuration); validateConfiguration('window', presets.windows[0].configuration);
  assert.deepEqual(presets.doors[0].configuration.handle, { id: 'wood-pull', side: 'right' });
  assert.equal(presets.windows[0].configuration.handle, undefined);
  const existing = { kind: 'door', configuration: { sillHeightCm: 0, openingHeightCm: 180, treatment: 'materials', segments: [{ materialId: 'wood', heightCm: 180 }] } };
  assert.deepEqual(parseFixtureSettings(existing), existing);
  assert.equal(Object.keys(MATERIALS).length, 69); presets.doors[0].name = '変更'; assert.equal(defaultPresets().doors[0].name, '標準的な木戸');
}

test('木材8種類は各4色で既存9点のIDと光・風・分割・取っ手の特性を保つ',
  /** 旧素材の色と全組合せの特性を照合する。@param なし @returns なし */
  () => {
    const existing = {
      wood:'木板（白木）', 'wood-horizontal':'横板（白木）', 'wood-panel':'框組み板（赤茶）',
      'wood-banded':'補強入り木板（白木）', 'wood-peep':'格子窓付き木板（白木）',
      'wood-banded-peep':'補強・格子窓付き木板（白木）', 'wood-oiled':'木板（赤茶）',
      'wood-studded':'鋲付き木板（赤茶・2列）', 'wood-strapped':'帯鉄付き木板（赤茶）',
    };
    for (const [id, name] of Object.entries(existing)) {
      assert.ok(allowsMaterial('door', id));
      assert.equal(MATERIALS[id].name, name);
    }
    const names = [];
    for (const [materialId, item] of Object.entries(MATERIALS)) {
      if (item.category !== '木材') continue;
      names.push(item.name);
      assert.ok(allowsMaterial('door',materialId) && allowsMaterial('window',materialId));
      assert.equal(item.splittable,true);
      const peep = item.name.includes('格子窓');
      assert.deepEqual([item.light,item.wind,item.diffusion], peep ? [0.1,0.1,'low'] : [0,0,'none']);
      const config: Configuration = {sillHeightCm:0, openingHeightCm:180, treatment:'materials',
        segments:[{materialId,heightCm:90},{materialId:'shoji',heightCm:90}]};
      for (const id of Object.keys(HANDLES) as (keyof typeof HANDLES)[]) assert.ok(canMountHandle(config,id));
    }
    const expected = [];
    for (const shape of ['木板','横板','框組み板','補強入り木板','格子窓付き木板','補強・格子窓付き木板','鋲付き木板','帯鉄付き木板']) {
      for (const color of ['白木','赤茶','焦茶','墨黒']) expected.push(shape+'（'+color+(shape==='鋲付き木板'?'・2列':'')+'）');
    }
    assert.deepEqual(names,expected);
  });

/** 高さと素材分割の境界および素材の種類制約を確認する。@param なし @returns なし */
function configuration(): void {
  validateConfiguration('window', { sillHeightCm: 0, openingHeightCm: 30, treatment: 'opening' });
  validateConfiguration('door', { sillHeightCm: 0, openingHeightCm: 60, treatment: 'materials', segments: [{ materialId: 'wood', heightCm: 10 }, { materialId: 'open', heightCm: 50 }] });
  const invalid: Array<['door' | 'window', Configuration]> = [
    ['window', { sillHeightCm: 200, openingHeightCm: 30, treatment: 'opening' }],
    ['door', { sillHeightCm: 10, openingHeightCm: 60, treatment: 'opening' }],
    ['window', { sillHeightCm: 0, openingHeightCm: 50, treatment: 'materials', segments: [{ materialId: 'wood', heightCm: 20 }, { materialId: 'open', heightCm: 30 }] }],
    ['window', { sillHeightCm: 0, openingHeightCm: 60, treatment: 'materials', segments: [{ materialId: 'komai', heightCm: 30 }, { materialId: 'open', heightCm: 30 }] }],
    ['door', { sillHeightCm: 0, openingHeightCm: 60, treatment: 'materials', segments: [{ materialId: 'komai', heightCm: 60 }] }],
    ['door', { sillHeightCm: 0, openingHeightCm: 60, treatment: 'materials', segments: [{ materialId: 'wood', heightCm: 50 }] }],
  ];
  for (const [kind, value] of invalid) {
    /** 不正な設定の検証を実行する。@param なし @returns なし */
    function check(): void { validateConfiguration(kind, value); }
    assert.throws(check);
  }
}

/** 名前の長さ・空白・重複と許可文字を確認する。@param なし @returns なし */
function names(): void {
  validatePresetName('😀'.repeat(256), []); validatePresetName('"\\\n', []); validatePresetName('同名', []);
  for (const name of ['', ' 　', '😀'.repeat(257), '既存']) {
    /** 不正な名前の検証を実行する。@param なし @returns なし */
    function check(): void { validatePresetName(name, ['既存']); }
    assert.throws(check);
  }
}

/** サンプルの読み込みと不正な保存値の拒否を確認する。@param なし @returns なし */
function persistence(): void {
  const sample = JSON.parse(readFileSync(new URL('../../../formats/smepkg/v9.0/sample_smepkg/fixture-presets.json', import.meta.url), 'utf8'));
  assert.deepEqual(parsePresets(sample), defaultPresets());
  const custom = structuredClone(sample); custom.doors.push({ id: '12345678-1234-4123-8123-123456789abc', name: '格子窓', configuration: { sillHeightCm: 0, openingHeightCm: 180, treatment: 'opening' } });
  assert.deepEqual(serializePresets(parsePresets(custom)), custom);
  assert.equal(parsePresets(custom).doors[1].name, '格子窓');
  const oldName = structuredClone(custom); oldName.doors[0].name = '木戸'; assert.equal(parsePresets(oldName).doors[1].name, '木戸');
  for (const mutate of [
    /** 標準名を重複させる。@param data 保存値 @returns なし */ (data: typeof sample) => { data.doors[0].name = '標準的な木戸'; },
    /** 不正なIDを指定する。@param data 保存値 @returns なし */ (data: typeof sample) => { data.doors[0].id = 'default-door'; },
    /** 不適切な素材を指定する。@param data 保存値 @returns なし */ (data: typeof sample) => { data.doors[0].configuration = { sillHeightCm: 0, openingHeightCm: 180, treatment: 'materials', segments: [{ materialId: 'unknown', heightCm: 180 }] }; },
    /** 素材なしの設定に余分な素材を付ける。@param data 保存値 @returns なし */ (data: typeof sample) => { data.doors[0].configuration.segments = []; },
    /** 同種の名称を重複させる。@param data 保存値 @returns なし */ (data: typeof sample) => { data.doors.push({ ...data.doors[0], id: '12345678-1234-4123-8123-123456789abc' }); },
  ]) {
    const value = structuredClone(custom); mutate(value);
    /** 不正な一覧を読み込む。@param なし @returns なし */
    function read(): void { parsePresets(value); }
    assert.throws(read);
  }
}

/** 素材の分割・寸法・順序を変更し、元データと制約を保つことを確認する。@param なし @returns なし */
function editing(): void {
  const original: Configuration = { sillHeightCm: 0, openingHeightCm: 180, treatment: 'materials', segments: [{ materialId: 'wood', heightCm: 180 }] };
  const before = structuredClone(original);
  const split = splitSegment('door', original, 0, 'open', 40, false);
  assert.deepEqual(original, before);
  const resized = resizeBoundary('door', split, 0, 100);
  assert.equal(resized.treatment, 'materials'); if (resized.treatment !== 'materials') return;
  assert.deepEqual(resized.segments.map(/** 高さを取り出す。@param item 要素 @returns 高さ */ item => item.heightCm), [100, 80]);
  const removed = removeSegment('door', resized, 0); assert.equal(removed.treatment, 'materials'); if (removed.treatment !== 'materials') return;
  assert.deepEqual(removed.segments, [{ materialId: 'open', heightCm: 180 }]);
  assert.deepEqual(removeSegment('door', removed, 0), { sillHeightCm: 0, openingHeightCm: 180, treatment: 'opening' });
  const moved = moveSegment('door', resized, 1, 0);
  assert.equal(moved.treatment, 'materials'); if (moved.treatment !== 'materials') return;
  assert.deepEqual(moved.segments.map(/** 素材IDを取り出す。@param item 要素 @returns ID */ item => item.materialId), ['open', 'wood']);
  const smaller = resizeOpening('door', moved, 0, 60);
  assert.equal(smaller.treatment, 'materials'); if (smaller.treatment !== 'materials') return;
  assert.deepEqual(smaller.segments.map(/** 高さを取り出す。@param item 要素 @returns 高さ */ item => item.heightCm), [50, 10]);
  /** 最小高さより小さい境界を試す。@param なし @returns なし */
  function invalidBoundary(): void { resizeBoundary('door', split, 0, 0); }
  /** 分割条件を満たさない開口を試す。@param なし @returns なし */
  function invalidOpening(): void { resizeOpening('door', split, 0, 50); }
  /** 分割できない素材の挿入を試す。@param なし @returns なし */
  function invalidSplit(): void { splitSegment('door', original, 0, 'plaster', 30, true); }
  assert.throws(invalidBoundary); assert.throws(invalidOpening); assert.throws(invalidSplit);
}

/** 一覧の追加・更新・並び替え・削除と固定初期値の保護を確認する。@param なし @returns なし */
function collection(): void {
  const base = defaultPresets(), first = { id: '12345678-1234-4123-8123-123456789abc', name: '格子窓', configuration: structuredClone(base.doors[0].configuration) };
  const second = { ...first, id: '12345678-1234-4123-8123-123456789abd', name: '追加' };
  const one = savePreset(base, 'door', first), two = savePreset(one, 'door', second);
  assert.equal(base.doors.length, 1); assert.equal(two.doors.length, 3);
  first.name = '外部変更'; assert.equal(two.doors[1].name, '格子窓');
  const moved = movePreset(two, 'door', second.id, -1); assert.equal(moved.doors[1].id, second.id);
  const updated = savePreset(moved, 'door', { ...second, name: '変更後' }); assert.equal(updated.doors[1].name, '変更後');
  assert.equal(deletePreset(updated, 'door', second.id).doors.length, 2);
  /** 初期プリセットの削除を試す。@param なし @returns なし */
  function deleteDefault(): void { deletePreset(base, 'door', 'default-door'); }
  /** 初期プリセットより前への移動を試す。@param なし @returns なし */
  function moveAboveDefault(): void { movePreset(one, 'door', one.doors[1].id, -1); }
  /** 同じ種類で名称の重複を試す。@param なし @returns なし */
  function duplicate(): void { savePreset(one, 'door', { ...second, name: '格子窓' }); }
  /** 別種類のIDの重複を試す。@param なし @returns なし */
  function duplicateId(): void { savePreset(one, 'window', { ...second, id: one.doors[1].id }); }
  /** 標準プリセットの表示名と同じ名前の追加を試す。@param なし @returns なし */
  function duplicateDisplayName(): void { savePreset(base, 'door', { ...second, name: '標準的な木戸' }); }
  assert.throws(deleteDefault); assert.throws(moveAboveDefault); assert.throws(duplicate); assert.throws(duplicateId); assert.throws(duplicateDisplayName);
}

/** 建具の雨戸の有無とプリセット適用時のコピーを確認する。@param なし @returns なし */
function placedFixture(): void {
  const defaults = defaultPresets(), point = { X: 0, Y: 0, SX: 0, SY: 0 };
  const fixture: PresetFixture = { id: 'window', parentId: 'wall', kind: 'window', start: point, end: { ...point, SX: 2 }, configuration: defaults.windows[0].configuration, shutters: true };
  assert.deepEqual(parseFixtureSettings(fixture), { kind: 'window', configuration: defaults.windows[0].configuration, shutters: true });
  const withoutShutters = parseFixtureSettings({ ...fixture, shutters: false });
  assert.equal(withoutShutters.kind, 'window');
  assert.equal(withoutShutters.shutters, false);
  const preset = structuredClone(defaults.windows[0]); preset.configuration = { sillHeightCm: 190, openingHeightCm: 30, treatment: 'opening' };
  const result = applyPreset(fixture, 'window', preset); assert.equal(result.kind, 'window'); if (result.kind !== 'window') throw new Error('建具の種類が変わりました。');
  assert.equal(result.sourcePresetName, preset.name);
  const renamed = {...preset, id:crypto.randomUUID(), name:'欄間窓'};
  const custom = savePreset(defaults,'window',renamed);
  const placed = applyPreset(result,'window',custom.windows[1]);
  const changed = savePreset(custom,'window',{...renamed,name:'明かり窓'});
  assert.equal(placed.sourcePresetName,'欄間窓');
  assert.deepEqual(deletePreset(changed,'window',renamed.id),defaults);
  assert.equal(parseFixtureSettings(placed).sourcePresetName,'欄間窓');
  for (const sourcePresetName of [null, 42, '', '　', 'あ'.repeat(257)]) {
    assert.throws(/** 不正な反映元名称で読み込む。引数なし @returns 建具設定 */ () => parseFixtureSettings({...fixture,sourcePresetName}), /プリセット名/);
  }
  assert.equal(result.shutters, true); assert.equal('shutterState' in result, false); assert.equal('bodyState' in result, false); assert.deepEqual(result.end, fixture.end);
  preset.configuration.sillHeightCm = 10; assert.equal(result.configuration.sillHeightCm, 190); assert.equal(fixture.configuration.sillHeightCm, 80);
  /** 種類違いの適用を試す。@param なし @returns なし */
  function mismatch(): void { applyPreset(fixture, 'door', defaults.doors[0]); }
  /** 雨戸なしに開状態を指定する。@param なし @returns なし */
  function invalidShutter(): void { parseFixtureSettings({ ...fixture, shutters: false, shutterState: 'open' }); }
  /** 戸に雨戸の項目を指定する。@param なし @returns なし */
  function doorShutter(): void { parseFixtureSettings({ ...fixture, kind: 'door', configuration: defaults.doors[0].configuration }); }
  assert.throws(mismatch); assert.throws(invalidShutter); assert.throws(doorShutter);
}
test('建具プリセットの固定初期値と素材', defaults);
test('建具プリセットの開口と素材分割の制約', configuration);
test('建具プリセット名の制約', names);
test('建具プリセットの保存値を検証する', persistence);
test('建具プリセットの素材と開口を編集する', editing);
test('建具プリセット一覧の変更と初期値の保護', collection);
test('配置済み建具の状態とプリセット適用', placedFixture);

test('取っ手の左右と新素材を往復し、開放段への設置と未知IDを拒否する', /** 設定を戸・窓で検証する。引数なし @returns なし */ () => {
  for (const kind of ['door','window'] as const) {
    const config: Configuration = { treatment:'materials', openingHeightCm:180, sillHeightCm:0,
      segments:[{materialId:'bamboo-amber',heightCm:60},{materialId:'beam-fade',heightCm:60},{materialId:'shoji-glass',heightCm:60}],
      handle:{id:'sensor',side:'left'} };
    const preset = {id:crypto.randomUUID(),name:'光線',configuration:config};
    const list = savePreset(defaultPresets(),kind,preset);
    assert.deepEqual(parsePresets(serializePresets(list)),list);
    const placed = {kind,configuration:config,...(kind==='door'?{}:{shutters:false})};
    assert.deepEqual(parseFixtureSettings(placed).configuration, config);
    config.segments[1].materialId = 'open';
    assert.throws(/** 開放を検証する。引数なし @returns なし */ () => validateConfiguration(kind,config),/取っ手/);
    config.segments[1].materialId = 'wood';
    config.segments[0]={materialId:'open',heightCm:90};
    config.segments[1].heightCm=30;
    assert.throws(/** 台座が開放に重なる。引数なし @returns なし */ () => validateConfiguration(kind,config),/取っ手/);
    config.segments[0].materialId='glass';
    validateConfiguration(kind,config);
    for (const handle of [null,{id:'unknown',side:'left'},{id:'sensor',side:'center'},{id:'bar'}]) {
      assert.throws(/** 不正な取っ手を検証する。引数なし @returns 解析結果 */ () => parseFixtureSettings({...placed,configuration:{...config,handle}}));
    }
  }
});

test('突き上げ板は窓で保存・復元でき、戸と取っ手付きの窓では拒否する', /** 単独と上下分割の保存制約を確認する。引数なし @returns なし */ () => {
  for (const heightCm of [80,20]) {
    const config: Configuration = {treatment:'materials', sillHeightCm:0, openingHeightCm:80,
      segments:[{materialId:'awning-board',heightCm}]};
    if (heightCm < 80) config.segments.push({materialId:'wood',heightCm:60});
    const preset = {id:crypto.randomUUID(), name:'突き上げ窓', configuration:config};
    const list = savePreset(defaultPresets(),'window',preset);
    assert.deepEqual(parsePresets(serializePresets(list)),list);
    const placed = {kind:'window',configuration:config,shutters:false};
    assert.deepEqual(parseFixtureSettings(placed).configuration, config);
    assert.throws(/** 戸への指定を検証する。引数なし @returns なし */ () => validateConfiguration('door',config), /素材/);
    config.handle = {id:'round',side:'right'};
    assert.throws(/** 取っ手付きの窓を読み込む。引数なし @returns 配置設定 */ () => parseFixtureSettings(placed), /取っ手/);
  }
});

test('無双板・ステンドグラスは単独でも別の段が取っ手の下地でも取っ手不可', /** 戸・窓の保存と配置済み建具の復元を確認する。@param なし @returns なし */ () => {
  for (const kind of ['door', 'window'] as const) {
    for (const materialId of ['muso', 'stained-glass'] as const) {
      for (const heightCm of [120, 20]) {
        const configuration: Configuration = { treatment: 'materials', sillHeightCm: 0, openingHeightCm: 120, segments: [{ materialId, heightCm }] };
        if (heightCm === 20) configuration.segments.push({ materialId: 'wood', heightCm: 100 });
        const preset = { id: crypto.randomUUID(), name: MATERIALS[materialId].name, configuration };
        const list = savePreset(defaultPresets(), kind, preset);
        assert.deepEqual(parsePresets(serializePresets(list)), list);
        const placed = { kind, configuration, ...(kind === 'window' && { shutters: false }) };
        assert.deepEqual(parseFixtureSettings(placed).configuration, configuration);
        configuration.handle = { id: 'sensor', side: 'left' };
        assert.throws(/** 取っ手付きの保存を試す。@param なし @returns プリセット一覧 */ () => savePreset(defaultPresets(), kind, preset), /取っ手/);
        assert.throws(/** 取っ手付きの建具を読み込む。@param なし @returns 配置設定 */ () => parseFixtureSettings(placed), /取っ手/);
      }
    }
  }
});

test('木製棒引手は目隠し木戸で左右を復元し、開放に掛かると拒否する', /** 高さ24cmの引手と上下の開放を確認する。引数なし @returns なし */ () => {
  for (const side of ['left','right'] as const) {
    const configuration: Configuration = {treatment:'materials', sillHeightCm:0, openingHeightCm:180,
      segments:[{materialId:'open',heightCm:20},{materialId:'wood',heightCm:150},{materialId:'open',heightCm:10}],
      handle:{id:'wood-pull',side}};
    const preset = {id:crypto.randomUUID(), name:'目隠し木戸', configuration};
    const list = savePreset(defaultPresets(),'door',preset);
    assert.deepEqual(parsePresets(serializePresets(list)),list);
    const placed = {kind:'door', configuration};
    assert.deepEqual(parseFixtureSettings(placed).configuration,configuration);
    assert.throws(/** 中央の板を20cmに狭める。引数なし @returns 変更結果 */ () =>
      validateConfiguration('door',{...configuration,segments:[{materialId:'open',heightCm:80},
        {materialId:'wood',heightCm:20},{materialId:'open',heightCm:80}]}), /取っ手/);
  }
});

test('大型引手は木材にも設置でき、開放と取っ手不可の素材は既存の制約に従う', /** 台座の高さに応じた重なりを確認する。@param なし @returns なし */ () => {
  assert.equal(Object.keys(HANDLES).length, 12);
  for (const id of ['deep-inset', 'recessed-pull'] as const) {
    const config: Configuration = { sillHeightCm: 0, openingHeightCm: 90, treatment: 'materials',
      segments: [{materialId:'open', heightCm:30}, {materialId:'wood', heightCm:60}] };
    assert.ok(canMountHandle(config, id));
    config.segments = [{materialId:'open', heightCm:40}, {materialId:'wood', heightCm:50}];
    assert.ok(!canMountHandle(config, id));
    config.segments = [{materialId:'stained-glass', heightCm:90}];
    assert.ok(!canMountHandle(config, id));
  }
});

test('戸は基準天井高から壁ごとに換算し、塀と非追従ではプリセットの実寸を使う',
  /** 換算、最小寸法、分割素材、基準を持てる条件を確認する。@param なし @returns なし */
  () => {
    const presets = defaultPresets();
    const configuration = resizeOpening('door',presets.doors[0].configuration,0,200);
    const preset = { id:crypto.randomUUID(), name:'木戸', configuration, referenceCeilingHeightCm:240 };
    const original = structuredClone(preset);
    for (const [ceilingHeightCm, height] of [[200,170],[220,180],[240,200],[300,250]]) {
      const actual = placementDimensions('door',preset,{ceilingHeightCm});
      assert.equal(actual.openingHeightCm,height);
      assert.deepEqual(placementDimensions('door',preset,{ceilingHeightCm,fence:true}),configuration);
    }
    assert.deepEqual(original,preset);
    const tall = resizeOpening('door',configuration,0,300);
    const saved = savePreset(presets,'door',{...preset,configuration:tall}).doors[1];
    assert.equal(placementDimensions('door',saved,{ceilingHeightCm:200}).openingHeightCm,200);
    assert.equal(placementDimensions('door',saved,{fence:true}).openingHeightCm,300);
    const fixed = {...tall,fitToCeiling:false};
    assert.deepEqual(placementDimensions('door',{...preset,configuration:fixed},{ceilingHeightCm:200}),fixed);
    const short = {treatment:'opening' as const,sillHeightCm:0,openingHeightCm:60};
    assert.equal(placementDimensions('door',{...preset,configuration:short},{ceilingHeightCm:200}).openingHeightCm,60);
    for (const invalid of [{...preset,configuration:fixed},{...preset,referenceCeilingHeightCm:205}]) {
      assert.throws(/** 無効な基準指定を試す。@param なし @returns 登録結果 */ () => savePreset(presets,'door',invalid));
    }
    assert.throws(/** 窓への基準指定を試す。@param なし @returns 登録結果 */ () => savePreset(presets,'window',{...preset,configuration:presets.windows[0].configuration}));
  });
