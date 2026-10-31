import { MIN_FONT_SIZE } from '../labels/defaults.ts';
import { readSubtitle } from '../labels/subtitle.ts';
import { readWriting } from '../labels/writing.ts';
import type { CellKey, Edge, Facility, FacilityEntrance, GridPoint, MapDocument } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';
import { entranceOnBoundary, nearestEntrance } from './entrances.ts';

/** 値を整数範囲で検証する。@param value 値 @param min 下限 @param max 上限 @returns 整数 */
function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new Error('保存データの数値が不正です。'); return value;
}
/** データがオブジェクトか検証する。@param value 値 @returns オブジェクト */
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('保存データの形式が不正です。'); return value as Record<string, unknown>;
}
/** 安全な文字列を読む。@param value 値 @returns 文字列 */
function text(value: unknown): string { if (typeof value !== 'string' || value.length > 300) throw new Error('保存データの名前が不正です。'); return value; }
/** 表示位置のセル内オフセットを検証する。@param value 値 @param n 分割数 @returns オフセット */
function displayOffset(value: unknown, n: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= n) throw new Error('ラベル位置が不正です。'); return value;
}
/** 座標型を検証する。@param value 値 @param doc 文書 @param display 表示点の小数を許すか @returns 正規化点 */
function readPoint(value: unknown, doc: Pick<MapDocument, 'cols' | 'rows' | 'division'>, display = false): GridPoint {
  const p = object(value); return { X: integer(p.X, 0, doc.cols - 1), Y: integer(p.Y, 0, doc.rows - 1), SX: display ? displayOffset(p.SX, doc.division) : integer(p.SX, 0, doc.division - 1), SY: display ? displayOffset(p.SY, doc.division) : integer(p.SY, 0, doc.division - 1) };
}
/** 範囲セルを検証する。@param value 集合 @param doc 文書 @param relative 相対を許すか @returns 検証済み集合 */
function readCells(value: unknown, doc: Pick<MapDocument, 'cols' | 'rows' | 'division'>, relative = false): CellKey[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > doc.cols * doc.rows * doc.division ** 2) throw new Error('保存データの範囲が不正です。');
  const result = new Set<CellKey>();
  for (const item of value) {
    if (typeof item !== 'string' || !/^-?\d+,-?\d+$/.test(item)) throw new Error('保存データのセルが不正です。');
    const p = cell(item as CellKey); integer(p.x, relative ? -doc.cols * doc.division : 0, doc.cols * doc.division - 1); integer(p.y, relative ? -doc.rows * doc.division : 0, doc.rows * doc.division - 1); result.add(item as CellKey);
  }
  return [...result];
}
/** 必須の出入り口を検証する。@param value 保存値 @param facility 施設 @param n 分割数 @returns 出入り口一覧 */
function readEntrances(value: unknown, facility: Facility, n: number): FacilityEntrance[] {
  if (!Array.isArray(value) || value.length > 4) throw new Error('施設の出入り口数が不正です。');
  const result: FacilityEntrance[] = [];
  for (const item of value) {
    const entry = object(item);
    if (typeof entry.side !== 'string' || !['left', 'right', 'top', 'bottom'].includes(entry.side) || typeof entry.automatic !== 'boolean' ||
      typeof entry.x !== 'number' || !Number.isFinite(entry.x) || typeof entry.y !== 'number' || !Number.isFinite(entry.y) || (result.length > 0 && entry.automatic)) throw new Error('施設の出入り口が不正です。');
    const entrance: FacilityEntrance = { side: entry.side as Edge, x: entry.x, y: entry.y, automatic: entry.automatic };
    if (!entranceOnBoundary(facility, n, entrance)) throw new Error('施設の出入り口が境界上にありません。');
    const snapped = nearestEntrance(facility, n, entrance, entrance.side); if (Math.abs(snapped.x - entrance.x) > 1e-9 || Math.abs(snapped.y - entrance.y) > 1e-9) throw new Error('施設の出入り口が半刻みに合っていません。'); result.push(entrance);
  }
  return result;
}
/** 施設・駅の共通形状データを検証する。間取りの読み込みは呼び出し側が行う。@param value 保存値 @param doc 描画領域 @param scope マップまたは間取りの文字サイズ制限 @returns 配置アセット */
export function parsePlacedAsset(value: unknown, doc: Pick<MapDocument, 'cols' | 'rows' | 'division'>, scope:'map'|'floorplan'='map'): Facility {
  const f = object(value), origin = readPoint(f.origin, doc), cells = readCells(f.cells, doc, true);
  if (typeof f.appeared !== 'boolean') throw new Error('施設の状態が不正です。');
  if (f.kind !== 'facility' && f.kind !== 'station') throw new Error('施設の種類が不正です。');
  for (const value of cells) { const p = cell(value); integer(origin.X * doc.division + origin.SX + p.x, 0, doc.cols * doc.division - 1); integer(origin.Y * doc.division + origin.SY + p.y, 0, doc.rows * doc.division - 1); }
  const facility: Facility = { ...readSubtitle(f.subtitle), ...readWriting(f.writing), id: text(f.id), kind: f.kind, name: text(f.name), origin, cells, appeared: f.appeared, label: readPoint(f.label, doc, true), fontSize: integer(f.fontSize, MIN_FONT_SIZE[scope], 72), entrances: [] };
  if (f.paletteId !== undefined) { if (typeof f.paletteId !== 'string' || !f.paletteId || typeof f.fillColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(f.fillColor)) throw new Error('施設のパレット参照が不正です。'); facility.paletteId = f.paletteId; facility.fillColor = f.fillColor; }
  facility.entrances = scope==='floorplan'&&facility.kind==='station'?[]:readEntrances(f.entrances, facility, doc.division); return facility;
}
