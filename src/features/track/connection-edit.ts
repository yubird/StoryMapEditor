/**
 * @file 線路と駅の接続を更新し、消去や行列編集を線路に反映する。
 * @see [線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import { position, key } from '../../utils/grid.ts';
import type { Cell, Facility } from '../../models/map.ts';
import type { TrackSegment, TrackSurface } from './model.ts';
import type { TrackLine } from './line-geometry.ts';
import {
  activeTrackConnection,
  assetConnection,
  nearestStationFace,
  trackCenter,
  trackEndpoint,
  trackInCell,
  trackParts,
  trackSegmentError,
  trackStations,
} from './geometry.ts';

/**
 * 駅の位置と形状が変化したか調べる。
 * @param before 編集前の駅
 * @param after 編集後の駅
 * @param n 分割数
 * @returns 配置または形状が異なればtrue
 */
function stationChanged(before: Facility | undefined, after: Facility, n: number): boolean {
  if (!before) {
    return true;
  }
  const a = position(before.origin, n);
  const b = position(after.origin, n);
  if (a.x !== b.x || a.y !== b.y || before.cells.length !== after.cells.length) {
    return true;
  }
  const cells = new Set(before.cells);
  return after.cells.some(
    /**
     * 変更前にないセルを調べる。
     * @param value セル
     * @returns 新しいセルか
     */
    value => !cells.has(value),
  );
}
/**
 * 駅の配置・移動・形状変更に合わせて、隣接する未接続の線路端点を接続する。
 * @param before 編集前の面
 * @param after 編集後の面
 * @returns 駅の配置や線路接続の変更で軌道ルートの再計算が必要か
 */
export function syncStationConnections(before: TrackSurface, after: TrackSurface): boolean {
  const disconnected = new Map<TrackSegment, Set<'start' | 'end'>>();
  for (const line of after.trackLines ?? []) {
    for (const end of ['start', 'end'] as const) {
      const connection = line[end === 'start' ? 'startConnection' : 'endConnection'];
      if (connection && !('trackId' in connection) && !activeTrackConnection(after, line, end)) {
        const ends = disconnected.get(line) ?? new Set<'start' | 'end'>();
        ends.add(end);
        disconnected.set(line, ends);
      }
    }
  }
  cleanTrackConnections(after);
  if (before.cols !== after.cols || before.rows !== after.rows) {
    return false;
  }
  const previous = new Map(
    trackStations(before).map(
      /**
       * 駅IDと編集前の駅を保持する。
       * @param station 駅
       * @returns IDと駅
       */
      station => [station.id, station],
    ),
  );
  const stations = trackStations(after);
  const changed = stations.filter(
    /**
     * 配置・形状が変わった駅を抽出する。
     * @param station 駅
     * @returns 変更された駅か
     */
    station => stationChanged(previous.get(station.id), station, after.division),
  );
  if (!changed.length && !disconnected.size) {
    return false;
  }
  for (const line of after.trackLines ?? []) {
    for (const end of ['start', 'end'] as const) {
      const field = end === 'start' ? 'startConnection' : 'endConnection';
      if (line[field]) {
        continue;
      }
      const at = position(line[end], after.division);
      const other = trackCenter(line, end === 'start' ? 'end' : 'start', after.division);
      if (
        !disconnected.get(line)?.has(end) &&
        !changed.some(
          /**
           * 変更された駅と端点が隣接するか調べる。
           * @param station 駅
           * @returns 隣接するか
           */
          station => !!nearestStationFace(station, at, other, after.division),
        )
      ) {
        continue;
      }
      for (const station of stations) {
        if (!nearestStationFace(station, at, other, after.division)) {
          continue;
        }
        const candidate = { ...line, [field]: assetConnection(station) };
        if (!trackSegmentError(after, candidate)) {
          line[field] = assetConnection(station);
          break;
        }
      }
    }
  }
  return (
    disconnected.size > 0 ||
    changed.some(
      /**
       * 位置が変わると接続が保たれていても駅間の距離が変わる。
       * @param item 配置物
       * @returns 駅か
       */
      item => item.kind === 'station',
    )
  );
}
/**
 * 不成立になった接続だけを外す。
 * @param surface 編集面
 * @returns なし
 */
export function cleanTrackConnections(surface: TrackSurface): void {
  for (const line of surface.trackLines ?? []) {
    for (const end of ['start', 'end'] as const) {
      const field = end === 'start' ? 'startConnection' : 'endConnection';
      if (line[field] && !activeTrackConnection(surface, line, end)) {
        delete line[field];
      }
    }
  }
}
/**
 * 直線上で接する2区間を統合し、接続参照を更新する。隣接する並行線は触らない。
 * @param surface 編集面
 * @param allowed 地域の共有可能な中間点
 * @returns 統合した区間数
 */
export function connectTracks(surface: TrackSurface, allowed?: ReadonlySet<string>): number {
  const lines = surface.trackLines ?? [];
  let count = 0;
  let changed = true;
  while (changed) {
    changed = false;
    // 線路の組ごとに全施設・全線路を検索せず、統合で形状が変わったときだけ作り直す。
    const endpoints: TrackLine[] = [];
    for (const line of lines) {
      endpoints.push({ start: trackEndpoint(surface, line, 'start'), end: trackEndpoint(surface, line, 'end') });
    }
    outer: for (let i = 0; i < lines.length; i++) {
      for (let j = i + 1; j < lines.length; j++) {
        const a = lines[i];
        const b = lines[j];
        for (const ae of ['start', 'end'] as const) {
          for (const be of ['start', 'end'] as const) {
            const join = endpoints[i][ae];
            if (allowed && !allowed.has(key(join.x, join.y))) {
              continue;
            }
            const other = endpoints[j][be];
            if (Math.hypot(join.x - other.x, join.y - other.y) > 1e-8) {
              continue;
            }
            const farA = ae === 'start' ? 'end' : 'start';
            const farB = be === 'start' ? 'end' : 'start';
            const p = endpoints[i][farA];
            const q = endpoints[j][farB];
            const ux = p.x - join.x;
            const uy = p.y - join.y;
            const vx = q.x - join.x;
            const vy = q.y - join.y;
            if (Math.abs(ux * vy - uy * vx) > 1e-8 || ux * vx + uy * vy >= 0) {
              continue;
            }
            const merged: TrackSegment = { id: a.id, start: a[farA], end: b[farB] };
            const ca = a[farA === 'start' ? 'startConnection' : 'endConnection'];
            const cb = b[farB === 'start' ? 'startConnection' : 'endConnection'];
            if (ca && (!('trackId' in ca) || ca.trackId !== b.id)) {
              merged.startConnection = ca;
            }
            if (cb && (!('trackId' in cb) || cb.trackId !== a.id)) {
              merged.endConnection = cb;
            }
            lines[i] = merged;
            lines.splice(j, 1);
            for (const line of lines) {
              for (const field of ['startConnection', 'endConnection'] as const) {
                const c = line[field];
                if (c && 'trackId' in c && c.trackId === b.id) {
                  c.trackId = a.id;
                }
              }
            }
            count++;
            changed = true;
            break outer;
          }
        }
      }
    }
  }
  cleanTrackConnections(surface);
  return count;
}
/**
 * 指定セルを通る線路を丸ごと消去する。
 * @param surface 編集面
 * @param at 対象セル
 * @returns なし
 */
export function eraseTrackCell(surface: TrackSurface, at: Cell): void {
  const lines = surface.trackLines;
  if (!lines) {
    return;
  }
  for (let i = lines.length - 1; i >= 0; i--) {
    if (
      trackParts(surface, lines[i]).some(
        /**
         * セルを通過する部分を探す。
         * @param part 線分
         * @returns 通過するか
         */
        part => trackInCell(part.start, part.end, at),
      )
    ) {
      lines.splice(i, 1);
    }
  }
  cleanTrackConnections(surface);
}
/**
 * 行列変更に合わせて線路の端点を移す。
 * @param surface 編集面
 * @param axis 軸
 * @param threshold 移動開始基準セル
 * @param delta 基準セル移動量
 * @returns なし
 */
export function shiftTrackLines(surface: TrackSurface, axis: 'x' | 'y', threshold: number, delta: number): void {
  const field = axis === 'x' ? 'X' : 'Y';
  for (const line of surface.trackLines ?? []) {
    for (const end of ['start', 'end'] as const) {
      if (line[end][field] >= threshold) {
        line[end][field] += delta;
      }
    }
  }
}
