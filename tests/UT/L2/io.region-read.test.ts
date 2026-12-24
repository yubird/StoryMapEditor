/**
 * @file 地域の再入場・照会で優先する取得元と読込失敗時の扱いを確認する。
 * @see [作業領域](../../../docs/specs/L2/io.workspace.md)
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { encodePackage, packageMapDocument } from '../../../src/features/persistence/package-file.ts';
import { PackageStore } from '../../../src/features/persistence/package-store.ts';
import { readRegionFloorplan, selectRegion } from '../../../src/features/persistence/region-read.ts';
import { namedRegionFixture, packageFixture } from '../../helpers/package.ts';

/** 使わないはずの読取先へのアクセスを検出する。@param なし @returns 例外 */
async function unexpectedRead(): Promise<never> { throw new Error('不要な読み取り'); }

/** 退避や検証済みモデルがない状態を返す。@param なし @returns 未登録 */
async function missing(): Promise<undefined> { return undefined; }

test('退避があれば検証済みデータを読まず、間取りの参照も引き継ぐ',
  /** 退避の選択を確認する。@param なし @returns 完了 */ async () => {
    const draft = { document: namedRegionFixture(), ids: new Map([['facility', 'plan']]), sources: new Map() };
    const result = await selectRegion(
      /** 退避を読み戻す。@param なし @returns 編集中の地域 */ async () => draft, unexpectedRead);
    assert.equal(result.kind, 'draft');
    assert.equal(result.draft, draft);
  });

test('退避の読込失敗を検証済みデータや保存元で代用しない',
  /** 元のエラーを呼出元で判定できることを確認する。@param なし @returns 完了 */ async () => {
    const error = new Error('退避の読込失敗');
    await assert.rejects(selectRegion(
      /** 読取障害を模擬する。@param なし @returns 例外 */ async () => { throw error; }, unexpectedRead), error);
  });

test('退避がなければ利用できる検証済みモデルを選び、それもなければ保存元に戻る',
  /** 未登録・再利用対象外と読込エラーを区別する。@param なし @returns 完了 */ async () => {
    const prepared = { document: namedRegionFixture(), readFloorplan: unexpectedRead };
    const result = await selectRegion(missing,
      /** 利用できる検証結果を返す。@param なし @returns 検証済み地域 */ async () => prepared);
    assert.equal(result.kind, 'prepared');
    assert.equal(result.prepared, prepared);
    assert.equal((await selectRegion(missing, missing)).kind, 'saved');
    assert.equal((await selectRegion(missing)).kind, 'saved');
    await assert.rejects(selectRegion(missing, unexpectedRead), /不要な読み取り/);
  });

test('間取りは保存元とパレットがともに一致した場合だけ検証結果を使う',
  /** 取得元の変更と読込失敗を区別する。@param なし @returns 完了 */ async () => {
    const fixture = packageFixture();
    const blob = await encodePackage(fixture, new Map());
    const store = await PackageStore.open(blob), document = packageMapDocument(store);
    const facility = document.facilities[0], id = facility.floorplanId!;
    const sources = new Map([[id, store]]);
    const prepared = { store, palette: JSON.stringify(document.palettes.floorplan), region: { document, readFloorplan: unexpectedRead } };
    await assert.rejects(readRegionFloorplan(document, facility, sources, prepared), /不要な読み取り/);
    // 同じ間取りIDでも、履歴が指定した保存元の内容と現在の検証結果は異なる。
    fixture.facilities[0].floorplan!.objects[0].name = '棚';
    const historical = await PackageStore.open(await encodePackage(fixture, new Map([[facility.id, id]])));
    sources.set(id, historical);
    const original = await readRegionFloorplan(document, facility, sources, prepared);
    assert.equal(original.objects[0].name, '棚');
    assert.equal((await readRegionFloorplan(document, facility, sources)).objects[0].name, '棚');
    assert.equal(original.objects[0].color, '#123456');
    sources.set(id, store);
    document.palettes.floorplan[1].color = '#fedcba';
    const updated = await readRegionFloorplan(document, facility, sources, prepared);
    assert.equal(updated.objects[0].name, '机');
    assert.equal(updated.objects[0].color, '#fedcba');
    await assert.rejects(readRegionFloorplan(document, facility, new Map(), prepared), /保存元がありません/);
  });
