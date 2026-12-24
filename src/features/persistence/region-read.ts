/**
 * @file 地域の再入場と照会で、編集状態を失わずに読み取る順序を決める。
 * @see [作業領域](../../../docs/specs/L2/io.workspace.md)
 * @see [共有色の使用箇所](../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import type { WorkSession } from './work-session.ts';
import { replacePalette } from '../palette/palette.ts';
import { savedPaletteReferences } from '../palette/saved-references.ts';
import { loadPackageFloorplan } from './package-file.ts';
import type { Floorplan } from '../floorplan/model.ts';
import type { Facility, MapDocument } from '../../models/map.ts';
import type { PackageStore } from './package-store.ts';
import type { PreparedRegion } from './prepared-work.ts';

export type RegionDraft = { document: MapDocument; ids: Map<string, string>; sources: Map<string, PackageStore> };
export type RegionEntry = {
  document: MapDocument;
  store: PackageStore;
  draft?: RegionDraft;
  prepared?: PreparedRegion;
};

export type OpenWorkRegion = (
  id: string,
  load: () => Promise<RegionEntry | undefined>,
  name: string,
  verified: readonly string[],
) => Promise<void>;

type RegionSelection =
  { kind: 'draft'; draft: RegionDraft } | { kind: 'prepared'; prepared: PreparedRegion } | { kind: 'saved' };

/**
 * 未登録のときだけ次の取得元に進む。読込失敗はそのまま呼出元へ返す。
 * @param readDraft 未保存の地域と間取りの参照先を取得する処理
 * @param readPrepared 再利用可能な検証済み地域を取得する処理。保存元から直接読む場合は省略
 * @returns 退避・検証済みの地域、または保存元からの読込指示
 */
export async function selectRegion(
  readDraft: () => Promise<RegionDraft | undefined>,
  readPrepared?: () => Promise<PreparedRegion | undefined>,
): Promise<RegionSelection> {
  const draft = await readDraft();
  if (draft) {
    return { kind: 'draft', draft };
  }
  const prepared = await readPrepared?.();
  return prepared ? { kind: 'prepared', prepared } : { kind: 'saved' };
}

export type PreparedFloorplans = { store: PackageStore; palette: string; region: PreparedRegion };

/**
 * 未展開の間取りを読む。履歴から戻した別の保存元や変更済みの共有色には検証時のモデルを流用しない。
 * @param doc 対象地域と現在の色定義
 * @param facility 読み込む施設
 * @param sources 間取りごとの保存元
 * @param prepared 入場時の検証結果
 * @param drafts 作品内で編集中の間取り
 * @returns 行列編集の対応を引き継いだ間取り
 */
export async function readRegionFloorplan(
  doc: MapDocument,
  facility: Facility,
  sources: ReadonlyMap<string, PackageStore>,
  prepared?: PreparedFloorplans,
  drafts?: WorkSession,
): Promise<Floorplan> {
  const draft = await readDraftFloorplan(doc, facility, drafts);
  if (draft) {
    return draft;
  }
  const { id, store } = floorplanSource(facility, sources);
  if (prepared?.store !== store || prepared.palette !== JSON.stringify(doc.palettes.floorplan)) {
    return loadPackageFloorplan(doc, facility, store, true);
  }
  const plan = await prepared.region.readFloorplan(id);
  const grid = store.editGrid(id);
  if (grid) {
    plan.editGrid = grid;
  }
  return plan;
}

/**
 * 退避した全階だけに共有色の変更・削除を反映する。表示中の地域には触れない。
 * @param doc 現在の地域
 * @param facility 対象施設
 * @param drafts 作業領域
 * @returns 全階、退避がなければ未定義
 */
async function readDraftFloorplan(
  doc: MapDocument,
  facility: Facility,
  drafts?: WorkSession,
): Promise<Floorplan | undefined> {
  if (!facility.floorplanId || !drafts?.hasFloorplan(facility.floorplanId)) {
    return;
  }
  const floorplan = await drafts.draftFloorplan(facility.floorplanId);
  const view = { ...doc, palettes: { ...doc.palettes }, labels: [], facilities: [{ ...facility, floorplan }] };
  replacePalette(view, 'floorplan', doc.palettes.floorplan);
  return floorplan;
}

/**
 * 地域または履歴に属する保存元だけを参照する。
 * @param facility 施設
 * @param sources 間取りごとの保存元
 * @returns 間取りIDと保存元
 */
function floorplanSource(
  facility: Facility,
  sources: ReadonlyMap<string, PackageStore>,
): { id: string; store: PackageStore } {
  const id = facility.floorplanId;
  const store = id && sources.get(id);
  if (!id || !store) {
    throw new Error('間取りの保存元がありません。');
  }
  return { id, store };
}

/**
 * 保存対象の地域だけ退避済みの施設を合成する。未編集の間取りは元データを引き継ぐ。
 * @param doc 保存する地域
 * @param drafts 作品の作業領域
 * @returns 画面とは独立した保存候補
 */
export async function regionForSave(doc: MapDocument, drafts?: WorkSession): Promise<MapDocument> {
  if (!drafts) {
    return doc;
  }
  const facilities = doc.facilities.slice();
  for (const [i, facility] of facilities.entries()) {
    if (facility.floorplan) {
      continue;
    }
    const floorplan = await readDraftFloorplan(doc, facility, drafts);
    if (floorplan) {
      facilities[i] = { ...facility, floorplan };
    }
  }
  return { ...doc, facilities };
}

/**
 * 地域内で指定色を使う要素を列挙する。保存元からは編集モデルに変換せず参照だけを調べる。
 * @param document 地域と展開中の間取り
 * @param sources 未展開の間取りごとの保存元
 * @param scope 地域または間取り
 * @param paletteId 色ID
 * @param name 画面に表示する地域名
 * @param drafts 作品の作業領域
 * @returns 使用箇所の表示名
 */
export async function regionPaletteUsages(
  document: MapDocument,
  sources: ReadonlyMap<string, PackageStore>,
  scope: 'map' | 'floorplan',
  paletteId: string,
  name = document.name,
  drafts?: WorkSession,
): Promise<string[]> {
  const names: string[] = [];
  if (scope === 'map') {
    for (const item of [...document.facilities, ...document.labels]) {
      if (item.paletteId === paletteId) {
        names.push(`${name}：${item.name}`);
      }
    }
    return names;
  }
  for (const facility of document.facilities) {
    if (!facility.floorplan && !facility.floorplanId) {
      continue;
    }
    let references;
    const plan = facility.floorplan ?? (await readDraftFloorplan(document, facility, drafts));
    if (plan) {
      references = savedPaletteReferences(plan, true);
    } else {
      const { id, store } = floorplanSource(facility, sources);
      references = await store.floorplanPaletteReferences(id, facility.id);
    }
    for (const item of references) {
      if (item.paletteId === paletteId) {
        names.push(`${name} ＞ ${facility.name}：${item.name}`);
      }
    }
  }
  return names;
}
