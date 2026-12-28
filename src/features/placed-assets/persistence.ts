import { uuid, integer, object, text, readPoint, readCells } from '../persistence/map-values.ts';
import { MIN_FONT_SIZE } from '../labels/defaults.ts';
import { readSubtitle } from '../labels/subtitle.ts';
import { readWriting } from '../labels/writing.ts';
import type { Edge, Facility, FacilityEntrance, MapDocument } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';
import { entranceOnBoundary, nearestEntrance } from './entrances.ts';

/**
 * 必須の出入り口を検証する。
 * @param value 保存値
 * @param facility 施設
 * @param n 分割数
 * @param allowIds 地域駅の固定IDを受理するか
 * @returns 出入り口一覧
 */
function readEntrances(value: unknown, facility: Facility, n: number, allowIds: boolean): FacilityEntrance[] {
  if (!Array.isArray(value) || value.length > 4) {
    throw new Error('施設の出入り口数が不正です。');
  }
  const result: FacilityEntrance[] = [];
  for (const item of value) {
    const entry = object(item);
    if (
      typeof entry.side !== 'string' ||
      !['left', 'right', 'top', 'bottom'].includes(entry.side) ||
      typeof entry.automatic !== 'boolean' ||
      typeof entry.x !== 'number' ||
      !Number.isFinite(entry.x) ||
      typeof entry.y !== 'number' ||
      !Number.isFinite(entry.y) ||
      (result.length > 0 && entry.automatic)
    ) {
      throw new Error('施設の出入り口が不正です。');
    }
    const entrance: FacilityEntrance = { side: entry.side as Edge, x: entry.x, y: entry.y, automatic: entry.automatic };
    if (entry.id !== undefined) {
      if (!allowIds || typeof entry.id !== 'string' || !uuid.test(entry.id)) {
        throw new Error('駅の出入り口IDが不正です。');
      }
      for (const existing of result) {
        if (existing.id === entry.id) {
          throw new Error('駅の出入り口IDが重複しています。');
        }
      }
      entrance.id = entry.id;
    }
    if (!entranceOnBoundary(facility, n, entrance)) {
      throw new Error('施設の出入り口が境界上にありません。');
    }
    const snapped = nearestEntrance(facility, n, entrance, entrance.side);
    if (Math.abs(snapped.x - entrance.x) > 1e-9 || Math.abs(snapped.y - entrance.y) > 1e-9) {
      throw new Error('施設の出入り口が半刻みに合っていません。');
    }
    result.push(entrance);
  }
  return result;
}
/**
 * 施設・駅の共通形状データを検証する。間取りの読み込みは呼び出し側が行う。
 * @param value 保存値
 * @param doc 描画領域
 * @param scope マップまたは間取りの文字サイズ制限
 * @param allowStationLinks 地域駅への通常ルート接続を受理するか
 * @returns 配置アセット
 */
export function parsePlacedAsset(
  value: unknown,
  doc: Pick<MapDocument, 'cols' | 'rows' | 'division'>,
  scope: 'map' | 'floorplan' = 'map',
  allowStationLinks = false,
): Facility {
  const f = object(value);
  const origin = readPoint(f.origin, doc);
  const cells = readCells(f.cells, doc, true);
  if (typeof f.appeared !== 'boolean') {
    throw new Error('施設の状態が不正です。');
  }
  if (f.kind !== 'facility' && f.kind !== 'station') {
    throw new Error('施設の種類が不正です。');
  }
  for (const value of cells) {
    const p = cell(value);
    integer(origin.X * doc.division + origin.SX + p.x, 0, doc.cols * doc.division - 1);
    integer(origin.Y * doc.division + origin.SY + p.y, 0, doc.rows * doc.division - 1);
  }
  const facility: Facility = {
    ...readSubtitle(f.subtitle),
    ...readWriting(f.writing),
    id: text(f.id),
    kind: f.kind,
    name: text(f.name),
    origin,
    cells,
    appeared: f.appeared,
    label: readPoint(f.label, doc, true),
    fontSize: integer(f.fontSize, MIN_FONT_SIZE[scope], 72),
    entrances: [],
  };
  if (f.paletteId !== undefined) {
    if (
      typeof f.paletteId !== 'string' ||
      !f.paletteId ||
      typeof f.fillColor !== 'string' ||
      !/^#[0-9a-f]{6}$/i.test(f.fillColor)
    ) {
      throw new Error('施設のパレット参照が不正です。');
    }
    facility.paletteId = f.paletteId;
    facility.fillColor = f.fillColor;
  }
  if (scope === 'floorplan' && facility.kind === 'station') {
    if (Array.isArray(f.entrances)) {
      for (const entry of f.entrances) {
        if (entry?.id !== undefined) {
          throw new Error('間取りの駅に出入り口IDは指定できません。');
        }
      }
    }
  } else {
    facility.entrances = readEntrances(
      f.entrances,
      facility,
      doc.division,
      allowStationLinks && facility.kind === 'station',
    );
  }
  return facility;
}
