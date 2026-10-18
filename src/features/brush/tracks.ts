import type { Landscape } from './environment.ts';
import type { CellKey, Facility, MapDocument } from '../../models/map.ts';
import { key, position } from '../../utils/grid.ts';
import { cell } from '../../utils/grid.ts';
import { invalidateMapCell } from '../canvas/map-blocks.ts';

/** 線種と軌道を残し、ポイント属性だけを消す。@param doc 軌道を持つ編集面 @param at 対象セル @returns なし */
export function eraseTrackPoint(doc: Pick<MapDocument, 'tracks'>, at: CellKey): void {
  const track = doc.tracks[at]; if (!track?.point) return;
  delete track.point; invalidateMapCell(doc, at);
}

/** 施設の占有セルを絶対座標で返す。@param facility 施設 @param n 分割数 @returns 占有集合 */
function footprint(facility: Facility, n: number): CellKey[] {
  const origin = position(facility.origin, n), result: CellKey[] = [];
  for (const value of facility.cells) { const p = cell(value); result.push(key(origin.x + p.x, origin.y + p.y)); }
  return result;
}

/** 駅の配置が軌道・施設・マップ範囲の条件を満たすか検証する。@param doc マップ @param station 検証対象 @returns 問題があれば説明 */
export function stationError(doc: Landscape, station: Facility): string | undefined {
  if (station.kind !== 'station') return undefined;
  const origin = position(station.origin, doc.division); if (origin.x < 0 || origin.y < 0 || origin.x >= doc.cols * doc.division || origin.y >= doc.rows * doc.division) return '駅の原点が描画範囲外に出るため、操作を取り消しました。';
  const cells = footprint(station, doc.division), occupied = new Set(cells);
  let onTrack = false;
  for (const value of cells) {
    const p = cell(value);
    if (p.x < 0 || p.y < 0 || p.x >= doc.cols * doc.division || p.y >= doc.rows * doc.division) return '駅がマップの範囲外に出るため、操作を取り消しました。';
    if (doc.tracks[value]) onTrack = true;
  }
  if (!onTrack) return '駅は軌道に一部でも重なる位置へ配置してください。操作を取り消しました。';
  for (const other of doc.facilities) {
    if (other.id === station.id) continue;
    for (const value of footprint(other, doc.division)) if (occupied.has(value)) return '駅が他の施設と重なるため、操作を取り消しました。';
  }
  return undefined;
}

/** マップ内の駅を検証する。@param doc マップ @returns 最初の配置エラー */
export function stationsError(doc: Landscape): string | undefined {
  for (const facility of doc.facilities) { const error = stationError(doc, facility); if (error) return error; }
  return undefined;
}

/** 配置変更が既存の駅にも矛盾を生まないか検証する。@param doc マップ @param candidate 変更後の施設 @returns 配置エラー */
export function placementError(doc: Landscape, candidate: Facility): string | undefined {
  const facilities: Facility[] = [];
  for (const facility of doc.facilities) if (facility.id !== candidate.id) facilities.push(facility);
  facilities.push(candidate); return stationsError({ ...doc, facilities });
}

export type PlacementCheck = (candidate: Facility) => string | undefined;
/** 編集開始時の他施設と軌道を取得し、操作中は候補だけを検証する。一般施設同士の重なりは許容する。@param doc 編集面 @param target 編集対象 @returns 操作終了まで使用する検証関数 */
export function createPlacementCheck(doc: Landscape, target: Facility): PlacementCheck {
  const forbidden = new Set<CellKey>(), n = doc.division, cols = doc.cols * n, rows = doc.rows * n;
  const tracks = target.kind === 'station' ? new Set(Object.keys(doc.tracks) as CellKey[]) : undefined;
  for (const other of doc.facilities) {
    if (other.id === target.id || target.kind !== 'station' && other.kind !== 'station') continue;
    for (const value of footprint(other, n)) forbidden.add(value);
  }
  return check;
  /** スナップショットの禁止セルと候補形状を照合する。@param candidate 編集後の候補 @returns 問題があれば説明 */
  function check(candidate: Facility): string | undefined {
    const origin = position(candidate.origin, n), station = candidate.kind === 'station';
    if (station && (origin.x < 0 || origin.y < 0 || origin.x >= cols || origin.y >= rows)) return '駅の原点が描画範囲外に出るため、操作を取り消しました。';
    let onTrack = false, overlaps = false;
    for (const value of candidate.cells) {
      const p = cell(value), x = origin.x + p.x, y = origin.y + p.y;
      if (station && (x < 0 || y < 0 || x >= cols || y >= rows)) return '駅がマップの範囲外に出るため、操作を取り消しました。';
      const at = key(x, y); if (tracks?.has(at)) onTrack = true;
      if (forbidden.has(at)) { if (!station) return '駅が他の施設と重なるため、操作を取り消しました。'; overlaps = true; }
    }
    if (station && !onTrack) return '駅は軌道に一部でも重なる位置へ配置してください。操作を取り消しました。';
    if (overlaps) return '駅が他の施設と重なるため、操作を取り消しました。';
    return undefined;
  }
}

/** 道セルの通行可否を返す。軌道は道を分断しない。@param doc マップ @param value セル @returns 道として通行可能ならtrue */
export function roadPassable(doc: Pick<MapDocument, 'paint' | 'tracks'>, value: CellKey): boolean {
  return (doc.paint[value] === 'road' || doc.paint[value] === 'street');
}
