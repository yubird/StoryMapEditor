import { PRESET_LIMIT } from '../../models/presets.ts';
import type { MapDocument, NameRange, Facility } from '../../models/map.ts';
import type { PlanObject } from '../placed-assets/objects.ts';
import { allFloors } from '../floorplan/floors.ts';
import type { Field } from '../../components/dialog.ts';

export interface PaletteColor {
  id: string;
  name: string;
  color: string;
}
export type PaletteScope = 'map' | 'floorplan';
export interface Palettes {
  map: PaletteColor[];
  floorplan: PaletteColor[];
}
export type ColoredItem = { paletteId?: string; fillColor?: string; color?: string };

/**
 * 初期の名前付きパレットを作る。
 * @param なし
 * @returns モード別パレット
 */
export function defaultPalettes(): Palettes {
  return {
    map: [{ id: 'standard', name: '標準色', color: '#86ab70' }],
    floorplan: [{ id: 'standard', name: '標準色', color: '#86ab70' }],
  };
}
/**
 * 名前付きパレットを検証する。
 * @param value 保存値
 * @param maximum 標準色を含む上限
 * @returns 検証済みパレット
 */
export function readPalettes(value: unknown, maximum: 20 | typeof PRESET_LIMIT = PRESET_LIMIT): Palettes {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('パレットの形式が不正です。');
  }
  const result = defaultPalettes();
  for (const scope of ['map', 'floorplan'] as const) {
    const entries = (value as Record<string, unknown>)[scope];
    if (!Array.isArray(entries) || entries.length < 1 || entries.length > maximum) {
      throw new Error(`パレットは1〜${maximum}色で設定してください。`);
    }
    if (maximum === PRESET_LIMIT) {
      const standard = entries[0];
      if (
        !standard ||
        typeof standard !== 'object' ||
        standard.id !== 'standard' ||
        standard.name !== '標準色' ||
        typeof standard.color !== 'string' ||
        standard.color.toLowerCase() !== '#86ab70'
      ) {
        throw new Error('標準色の名称・色は変更できません。');
      }
    }
    result[scope] = [];
    const ids = new Set<string>();
    for (const entry of entries) {
      if (
        !entry ||
        typeof entry !== 'object' ||
        typeof entry.id !== 'string' ||
        !entry.id ||
        entry.id.length > 100 ||
        ids.has(entry.id) ||
        typeof entry.name !== 'string' ||
        !entry.name.trim() ||
        entry.name.length > 300 ||
        typeof entry.color !== 'string' ||
        !/^#[0-9a-f]{6}$/i.test(entry.color)
      ) {
        throw new Error('パレットの色・名前・IDが不正です。');
      }
      ids.add(entry.id);
      result[scope].push({
        id: entry.id,
        name: result[scope].length === 0 ? '標準色' : entry.name,
        color: entry.color,
      });
    }
  }
  return result;
}
/**
 * 参照中の色を取得する。
 * @param doc 文書
 * @param scope モード
 * @param id 色ID
 * @returns 色、未指定なら標準色
 */
export function paletteColor(doc: Pick<MapDocument, 'palettes'>, scope: PaletteScope, id?: string): PaletteColor {
  const palette = doc.palettes[scope];
  if (!id) {
    return palette[0];
  }
  for (const entry of palette) {
    if (entry.id === id) {
      return entry;
    }
  }
  throw new Error('参照しているパレットの色がありません。');
}
/**
 * 色選択欄を作る。
 * @param doc 文書
 * @param scope モード
 * @param id 選択色ID
 * @returns 入力欄
 */
export function paletteField(doc: Pick<MapDocument, 'palettes'>, scope: PaletteScope, id?: string): Field {
  return {
    id: 'paletteId',
    label: 'パレットの色',
    type: 'palette',
    value: paletteColor(doc, scope, id).id,
    palette: doc.palettes[scope],
  };
}
/**
 * 名称範囲・家具・施設へ色参照と表示用の色を設定する。
 * @param doc 文書
 * @param scope モード
 * @param item 対象
 * @param id 色ID
 * @returns なし
 */
export function applyPalette(doc: MapDocument, scope: PaletteScope, item: ColoredItem, id?: string): void {
  const entry = paletteColor(doc, scope, id);
  item.paletteId = entry.id;
  if ('color' in item) {
    item.color = entry.color;
  } else {
    item.fillColor = entry.color;
  }
}
/**
 * 文書内の色付き要素をモードとともに列挙する。
 * @param doc 文書
 * @returns 対象一覧
 */
export function coloredItems(doc: MapDocument): { scope: PaletteScope; item: NameRange | Facility | PlanObject }[] {
  const result: { scope: PaletteScope; item: NameRange | Facility | PlanObject }[] = [];
  for (const item of [...doc.facilities, ...doc.labels]) {
    result.push({ scope: 'map', item });
  }
  for (const facility of doc.facilities) {
    if (facility.floorplan) {
      for (const plan of allFloors(facility.floorplan)) {
        for (const item of [...plan.objects, ...plan.stations, ...(plan.labels ?? [])]) {
          result.push({ scope: 'floorplan', item });
        }
      }
    }
  }
  return result;
}
/**
 * パレット参照から表示用色を更新する。
 * @param doc 文書
 * @returns なし
 */
export function syncPaletteColors(doc: MapDocument): void {
  for (const { scope, item } of coloredItems(doc)) {
    if (item.paletteId) {
      applyPalette(doc, scope, item, item.paletteId);
    }
  }
}
/**
 * 色の定義を追加または変更する。
 * @param doc 文書
 * @param scope モード
 * @param entry 名前と色
 * @param id 変更対象、省略時は追加
 * @param maximum 標準色を含む上限
 * @returns 色ID
 */
export function editPalette(
  doc: MapDocument,
  scope: PaletteScope,
  entry: Pick<PaletteColor, 'name' | 'color'>,
  id?: string,
  maximum: 20 | typeof PRESET_LIMIT = PRESET_LIMIT,
): string {
  const entries = doc.palettes[scope];
  if (!id && entries.length >= maximum) {
    throw new Error(`パレットの色は最大${maximum}色です。`);
  }
  const candidate = {
    id: id ?? crypto.randomUUID(),
    name: id === entries[0].id ? '標準色' : entry.name.trim(),
    color: entry.color,
  };
  const proposed = id
    ? entries.map(
        /**
         * 変更後の色一覧を検証用に作る。
         * @param item 色
         * @returns 候補または既存色
         */
        item => (item.id === id ? candidate : item),
      )
    : [...entries, candidate];
  readPalettes({ ...doc.palettes, [scope]: proposed }, maximum);
  if (id) {
    Object.assign(paletteColor(doc, scope, id), candidate);
  } else {
    entries.push(candidate);
  }
  syncPaletteColors(doc);
  return candidate.id;
}
/**
 * パレット一覧を確定し、削除色の使用箇所を同モードの標準色へ戻す。
 * @param doc 文書
 * @param scope 編集モード
 * @param entries 確定する色一覧
 * @param maximum 標準色を含む上限
 * @returns なし
 */
export function replacePalette(
  doc: MapDocument,
  scope: PaletteScope,
  entries: PaletteColor[],
  maximum: 20 | typeof PRESET_LIMIT = PRESET_LIMIT,
): void {
  const validated = readPalettes({ ...doc.palettes, [scope]: entries }, maximum);
  if (validated[scope][0].id !== doc.palettes[scope][0].id) {
    throw new Error('標準色は削除できません。');
  }
  const ids = new Set<string>();
  for (const entry of validated[scope]) {
    ids.add(entry.id);
  }
  doc.palettes[scope] = validated[scope];
  for (const target of coloredItems(doc)) {
    if (target.scope === scope && target.item.paletteId && !ids.has(target.item.paletteId)) {
      target.item.paletteId = validated[scope][0].id;
    }
  }
  syncPaletteColors(doc);
}
/**
 * 保存用に表示色を除き、パレット参照だけを残す。
 * @param doc 文書
 * @param separate 別に保存する層を参照に置換する処理
 * @returns JSON文字列
 */
export function paletteJSON(doc: MapDocument, separate?: (value: object) => unknown): string {
  const scopes = new WeakMap<object, PaletteScope>();
  for (const { scope, item } of coloredItems(doc)) {
    if ('color' in item || !('origin' in item) || item.paletteId) {
      scopes.set(item, scope);
    }
  }
  /**
   * 派生色と旧履歴を除き、色付き要素だけ参照形式へ変換する。
   * @param key 属性名
   * @param value 値
   * @returns 保存値
   */
  function replace(key: string, value: unknown): unknown {
    if (key === 'objectColors') {
      return undefined;
    }
    if (value && typeof value === 'object' && scopes.has(value)) {
      const item = value as ColoredItem;
      const entry = paletteColor(doc, scopes.get(value)!, item.paletteId);
      return { ...value, paletteId: entry.id, color: undefined, fillColor: undefined };
    }
    return separate && value && typeof value === 'object' ? separate(value) : value;
  }
  return JSON.stringify(doc, replace);
}
/**
 * 読み込み前に必須パレットを検証し、参照色を展開する。
 * @param raw JSON文書
 * @param maximum 標準色を含む上限
 * @returns モード別パレット
 */
export function preparePalette(
  raw: Record<string, unknown>,
  maximum: 20 | typeof PRESET_LIMIT = PRESET_LIMIT,
): Palettes {
  const palettes = readPalettes(raw.palettes, maximum);
  /**
   * 参照を検証し、表示用色を展開する。
   * @param value 色付き要素
   * @param scope モード
   * @returns なし
   */
  function hydrate(value: unknown, scope: PaletteScope): void {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return;
    }
    const item = value as Record<string, unknown>;
    if (item.paletteId !== undefined) {
      if (typeof item.paletteId !== 'string') {
        throw new Error('パレット参照が不正です。');
      }
      const entry = paletteColor({ palettes }, scope, item.paletteId);
      item[item.kind === 'furniture' || item.kind === 'landscape' ? 'color' : 'fillColor'] = entry.color;
    }
  }
  /**
   * 間取りの全階を処理する。
   * @param value 間取り
   * @returns なし
   */
  function floor(value: unknown): void {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return;
    }
    const plan = value as Record<string, unknown>;
    for (const field of ['objects', 'labels', 'stations']) {
      if (Array.isArray(plan[field])) {
        for (const item of plan[field]) {
          hydrate(item, 'floorplan');
        }
      }
    }
    if (plan.basement) {
      floor(plan.basement);
    }
    if (Array.isArray(plan.upperFloors)) {
      for (const upper of plan.upperFloors) {
        floor(upper);
      }
    }
  }
  if (Array.isArray(raw.labels)) {
    for (const item of raw.labels) {
      hydrate(item, 'map');
    }
  }
  if (Array.isArray(raw.facilities)) {
    for (const item of raw.facilities) {
      hydrate(item, 'map');
      if (item && typeof item === 'object') {
        floor(item.floorplan);
      }
    }
  }
  return palettes;
}
