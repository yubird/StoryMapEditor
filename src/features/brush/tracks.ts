import { touchingCells } from '../tunnel/path-geometry.ts';
import { tunnelPath } from '../tunnel/endpoints.ts';
import { facilityCells } from '../placed-assets/facility-cells.ts';
import { stationTrackError } from '../track/geometry.ts';
import type { Landscape } from './environment.ts';
import type { CellKey, Facility, MapDocument } from '../../models/map.ts';
import { key, position } from '../../utils/grid.ts';
import { cell } from '../../utils/grid.ts';
import { invalidateMapCell } from '../canvas/map-blocks.ts';

/**
 * 線種と線路を残し、ポイント属性だけを消す。
 * @param doc 線路を持つ編集面
 * @param at 対象セル
 * @returns なし
 */
export function eraseTrackPoint(doc: Pick<MapDocument, 'tracks'>, at: CellKey): void {
  const track = doc.tracks[at];
  if (!track?.point) {
    return;
  }
  delete track.point;
  invalidateMapCell(doc, at);
}

/**
 * 駅の配置が施設・マップ範囲の条件を満たすか検証する。
 * @param doc マップ
 * @param station 検証対象
 * @returns 問題があれば説明
 */
export function stationError(doc: Landscape, station: Facility): string | undefined {
  if (station.kind !== 'station') {
    return stationTrackError(doc, station);
  }
  const origin = position(station.origin, doc.division);
  if (outside(doc, origin.x, origin.y)) {
    return '駅の原点が描画範囲外に出るため、操作を取り消しました。';
  }
  const cells = facilityCells(station, doc.division);
  const occupied = new Set(cells);
  for (const value of cells) {
    const p = cell(value);
    if (outside(doc, p.x, p.y)) {
      return '駅がマップの範囲外に出るため、操作を取り消しました。';
    }
  }
  for (const other of doc.facilities) {
    if (other.id === station.id) {
      continue;
    }
    for (const value of facilityCells(other, doc.division)) {
      if (occupied.has(value)) {
        return '駅が他の施設と重なるため、操作を取り消しました。';
      }
    }
  }
  return stationTrackError(doc, station);
}

/**
 * マップ内の駅を検証する。
 * @param doc マップ
 * @returns 最初の配置エラー
 */
export function stationsError(doc: Landscape): string | undefined {
  for (const facility of doc.facilities) {
    const error = stationError(doc, facility);
    if (error) {
      return error;
    }
  }
  return undefined;
}

/**
 * 線路検証済みの図面で、駅の範囲と施設・駅の重なりを確認する。
 * @param doc 線路検証済みの図面
 * @returns 最初の配置エラー
 */
export function stationOccupancyError(doc: Landscape): string | undefined {
  const stations = doc.facilities.filter(
    /**
     * 駅だけを抽出する。
     * @param facility 配置物
     * @returns 駅か
     */
    facility => facility.kind === 'station',
  );
  if (!stations.length) {
    return undefined;
  }
  const owners = new Map<CellKey, string | null>();
  for (const station of stations) {
    for (const at of facilityCells(station, doc.division)) {
      const owner = owners.get(at);
      if (owner === undefined) {
        owners.set(at, station.id);
      } else if (owner !== station.id) {
        owners.set(at, null);
      }
    }
  }
  for (const facility of doc.facilities) {
    if (facility.kind === 'station') {
      continue;
    }
    for (const at of facilityCells(facility, doc.division)) {
      const owner = owners.get(at);
      if (typeof owner === 'string' && owner !== facility.id) {
        owners.set(at, null);
      }
    }
  }
  for (const station of stations) {
    const origin = position(station.origin, doc.division);
    if (outside(doc, origin.x, origin.y)) {
      return '駅の原点が描画範囲外に出るため、操作を取り消しました。';
    }
    let overlaps = false;
    for (const value of station.cells) {
      const offset = cell(value);
      const x = origin.x + offset.x;
      const y = origin.y + offset.y;
      if (outside(doc, x, y)) {
        return '駅がマップの範囲外に出るため、操作を取り消しました。';
      }
      if (owners.get(key(x, y)) === null) {
        overlaps = true;
      }
    }
    if (overlaps) {
      return '駅が他の施設と重なるため、操作を取り消しました。';
    }
  }
  return undefined;
}

/**
 * 分割セルが編集面の外にあるか調べる。
 * @param doc 編集面
 * @param x 横座標
 * @param y 縦座標
 * @returns 範囲外か
 */
function outside(doc: Landscape, x: number, y: number): boolean {
  return x < 0 || y < 0 || x >= doc.cols * doc.division || y >= doc.rows * doc.division;
}

/**
 * 配置変更が既存の駅にも矛盾を生まないか検証する。
 * @param doc マップ
 * @param candidate 変更後の施設
 * @returns 配置エラー
 */
export function placementError(doc: Landscape, candidate: Facility): string | undefined {
  const conflict = createPlacementCheck(doc, candidate)(candidate);
  if (conflict) {
    return conflict;
  }
  const facilities: Facility[] = [];
  for (const facility of doc.facilities) {
    if (facility.id !== candidate.id) {
      facilities.push(facility);
    }
  }
  facilities.push(candidate);
  return stationsError({ ...doc, facilities });
}

export type PlacementCheck = (candidate: Facility) => string | undefined;
/**
 * 編集開始時の他施設を取得し、操作中は候補だけを検証する。一般施設同士の重なりは許容する。
 * @param doc 編集面
 * @param target 編集対象
 * @returns 操作終了まで使用する検証関数
 */
export function createPlacementCheck(doc: Landscape, target: Facility): PlacementCheck {
  const forbidden = new Set<CellKey>();
  const n = doc.division;
  const cols = doc.cols * n;
  const rows = doc.rows * n;
  const tunnelCells = new Set<CellKey>();
  for (const tunnel of doc.tunnels ?? []) {
    if (tunnel.controls) {
      for (const p of tunnelPath(tunnel)) {
        for (const at of touchingCells(p)) {
          tunnelCells.add(at);
        }
      }
    }
  }
  for (const other of doc.facilities) {
    if (other.id === target.id || (target.kind !== 'station' && other.kind !== 'station')) {
      continue;
    }
    for (const value of facilityCells(other, n)) {
      forbidden.add(value);
    }
  }
  return check;
  /**
   * スナップショットの禁止セルと候補形状を照合する。
   * @param candidate 編集後の候補
   * @returns 問題があれば説明
   */
  function check(candidate: Facility): string | undefined {
    const origin = position(candidate.origin, n);
    const station = candidate.kind === 'station';
    if (station && (origin.x < 0 || origin.y < 0 || origin.x >= cols || origin.y >= rows)) {
      return '駅の原点が描画範囲外に出るため、操作を取り消しました。';
    }
    let overlaps = false;
    for (const value of candidate.cells) {
      const p = cell(value);
      const x = origin.x + p.x;
      const y = origin.y + p.y;
      if (station && (x < 0 || y < 0 || x >= cols || y >= rows)) {
        return '駅がマップの範囲外に出るため、操作を取り消しました。';
      }
      const at = key(x, y);
      if (tunnelCells.has(at)) {
        return '施設がトンネルの坑口または制御点をふさぎます。';
      }
      if (forbidden.has(at)) {
        if (!station) {
          return '駅が他の施設と重なるため、操作を取り消しました。';
        }
        overlaps = true;
      }
    }
    if (overlaps) {
      return '駅が他の施設と重なるため、操作を取り消しました。';
    }
    return stationTrackError(doc, candidate);
  }
}

/**
 * 道セルの通行可否を返す。線路は道を分断しない。
 * @param doc マップ
 * @param value セル
 * @returns 道として通行可能ならtrue
 */
export function roadPassable(doc: Pick<MapDocument, 'paint' | 'tracks'>, value: CellKey): boolean {
  return doc.paint[value] === 'road' || doc.paint[value] === 'street';
}
