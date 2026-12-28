import type { Cell, MapDrawing } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';
import { facilityCells } from '../placed-assets/facility-cells.ts';
import { trackInCell, trackPath } from '../track/geometry.ts';
import { trackLinesOverlap, type TrackLine } from '../track/line-geometry.ts';
import { tunnelPathsMeet } from '../tunnel/path-geometry.ts';
import type { LineRoute } from './network.ts';

/**
 * 図面との干渉と自己交差を確認する。
 * @param lines 編集後のルート
 * @param doc 図面
 * @param allowStations 駅の横断と駅内の頂点を許可するか
 * @returns エラーまたは空文字
 */
export function routeIssue(lines: LineRoute[], doc: MapDrawing, allowStations = true): string {
  if (!lines.length) {
    return '';
  }
  const segments: TrackLine[] = [];
  const anchors = new Map<string, string>();
  const occupied: Cell[] = [];
  for (const item of doc.facilities) {
    if (allowStations && item.kind === 'station') {
      continue;
    }
    for (const at of facilityCells(item, doc.division)) {
      occupied.push(cell(at));
    }
  }
  for (const { points } of lines) {
    const firstSegment = segments.length;
    const seen = new Set<string>();
    for (const p of points) {
      const key = p.x + ',' + p.y;
      if (seen.has(key)) {
        return '同じルートの点は重ねられません。';
      }
      seen.add(key);
      if (
        p.stationEntrance &&
        (p.x < 0 || p.y < 0 || p.x >= doc.cols * doc.division || p.y >= doc.rows * doc.division)
      ) {
        return 'ルートの頂点が図面の範囲外です。';
      }
      const anchor = p.stationEntrance
        ? 'station/' + p.stationEntrance.stationId + '/' + p.stationEntrance.entranceId
        : p.regionId
          ? 'region/' + p.regionId
          : p.landmarkId
            ? 'landmark/' + p.landmarkId
            : '';
      if (anchors.has(key) && anchors.get(key) !== anchor) {
        return 'ルートの共有頂点の接続先が一致しません。';
      }
      anchors.set(key, anchor);
    }
    for (let i = 1; i < points.length; i++) {
      const part = { start: points[i - 1], end: points[i] };
      for (const [index, earlier] of segments.entries()) {
        if (trackLinesOverlap(part, earlier)) {
          return 'ルートの線分が重複しています。';
        }
        // 同じ始点から終点までの折れ線だけ、隣り合わない線分の接触・交差を拒否する。
        if (
          index >= firstSegment &&
          index < segments.length - 1 &&
          tunnelPathsMeet([part.start, part.end], [earlier.start, earlier.end])
        ) {
          return 'ルートが自己交差しています。';
        }
      }
      for (const track of doc.trackLines ?? []) {
        const path = trackPath(doc, track);
        for (let j = 1; j < path.length; j++) {
          if (trackLinesOverlap(part, { start: path[j - 1], end: path[j] })) {
            return '線路と重なっています。';
          }
        }
      }
      for (const at of occupied) {
        if (trackInCell(part.start, part.end, at)) {
          return allowStations ? '施設を横切れません。' : '施設・駅を横切れません。';
        }
      }
      segments.push(part);
    }
  }
  return '';
}

/**
 * 行列の削除範囲にルートの頂点や線分がかかるか判定する。
 * @param line ルート
 * @param axis 対象軸
 * @param low 開始座標
 * @param high 終了座標（含まない）
 * @returns 範囲に重なるか
 */
export function routeInRange(line: LineRoute, axis: 'x' | 'y', low: number, high: number): boolean {
  let min = Infinity;
  let max = -Infinity;
  for (const p of line.points) {
    min = Math.min(min, p[axis]);
    max = Math.max(max, p[axis]);
  }
  return min < high && max >= low;
}

/**
 * 行列編集に合わせて頂点を移動する。
 * @param doc 図面
 * @param axis 対象軸
 * @param threshold 移動開始座標
 * @param delta 移動量
 * @returns なし
 */
export function shiftRoutes(doc: MapDrawing, axis: 'x' | 'y', threshold: number, delta: number): void {
  for (const route of doc.routes ?? []) {
    for (const p of route.points) {
      if (p[axis] >= threshold) {
        p[axis] += delta;
      }
    }
  }
}
