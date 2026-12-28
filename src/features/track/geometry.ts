/**
 * @file 線路の形状、接続、当たり判定と座標移動を扱う。
 * @see [関連仕様](../../../docs/specs/L5/editor.track-lines.md)
 */
import { point, position, cell, key } from '../../utils/grid.ts';
import type { Cell, Facility } from '../../models/map.ts';
import type { TrackSegment, TrackConnection, TrackSurface } from './model.ts';
import { shapeMembership } from '../canvas/shape-index.ts';
import { closestTrackPoint, trackLinesOverlap, validTrackLine, type TrackLine } from './line-geometry.ts';

/**
 * 編集面の接続対象を返す。
 * @param surface 編集面
 * @returns 施設と駅
 */
export function trackStations(surface: TrackSurface): Facility[] {
  return surface.stations ?? surface.facilities ?? [];
}
/**
 * 配置物に対応する接続情報を作る。
 * @param asset 施設または駅
 * @returns 接続情報
 */
function assetConnection(asset: Facility): TrackConnection {
  return asset.kind === 'station' ? { stationId: asset.id } : { facilityId: asset.id };
}
/**
 * 接続情報が指定の配置物を指すか判定する。
 * @param connection 接続情報
 * @param asset 施設または駅
 * @returns 一致するか
 */
function matchesAsset(connection: TrackConnection | undefined, asset: Facility): boolean {
  return (
    !!connection &&
    (asset.kind === 'station'
      ? 'stationId' in connection && connection.stationId === asset.id
      : 'facilityId' in connection && connection.facilityId === asset.id)
  );
}
type AssetBounds = { minX: number; maxX: number; minY: number; maxY: number };
/**
 * 配置物のセル範囲を求める。
 * @param asset 施設または駅
 * @param n 分割数
 * @returns 外接範囲
 */
function assetBounds(asset: Facility, n: number): AssetBounds {
  const origin = position(asset.origin, n);
  const result = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const value of asset.cells) {
    const p = cell(value);
    const x = origin.x + p.x;
    const y = origin.y + p.y;
    result.minX = Math.min(result.minX, x);
    result.maxX = Math.max(result.maxX, x + 1);
    result.minY = Math.min(result.minY, y);
    result.maxY = Math.max(result.maxY, y + 1);
  }
  return result;
}
/**
 * 線路検証中に利用する施設範囲を作る。
 * @param surface 編集面
 * @returns 配置物ID別の範囲
 */
function trackAssetBounds(surface: TrackSurface): Map<string, AssetBounds> {
  const result = new Map<string, AssetBounds>();
  for (const asset of trackStations(surface)) {
    result.set(asset.id, assetBounds(asset, surface.division));
  }
  return result;
}
/**
 * 保存された端点を描画用のセル中央へ変換する。
 * @param segment 線路
 * @param end 端点
 * @param n 分割数
 * @returns セル中央
 */
export function trackCenter(segment: TrackSegment, end: 'start' | 'end', n: number): Cell {
  const p = position(segment[end], n);
  return { x: p.x + 0.5, y: p.y + 0.5 };
}
/**
 * 線分が閉じたセル範囲と接するパラメータ区間を求める。
 * @param a 始点
 * @param b 終点
 * @param at セル位置
 * @returns 接する区間、接しない場合undefined
 */
function trackCellInterval(a: Cell, b: Cell, at: Cell): { start: number; end: number } | undefined {
  let low = 0;
  let high = 1;
  for (const axis of ['x', 'y'] as const) {
    const delta = b[axis] - a[axis];
    const min = Math.floor(at[axis]);
    const max = min + 1;
    if (Math.abs(delta) < 1e-10) {
      if (a[axis] < min - 1e-9 || a[axis] > max + 1e-9) {
        return undefined;
      }
    } else {
      const first = (min - a[axis]) / delta;
      const last = (max - a[axis]) / delta;
      low = Math.max(low, Math.min(first, last));
      high = Math.min(high, Math.max(first, last));
      if (high < low - 1e-9) {
        return undefined;
      }
    }
  }
  return { start: low, end: high };
}
/**
 * セルの中を線分が通るか判定する。
 * @param a 始点
 * @param b 終点
 * @param at セル位置
 * @returns セルを通る場合true
 */
export function trackInCell(a: Cell, b: Cell, at: Cell): boolean {
  return trackCellInterval(a, b, at) !== undefined;
}
/**
 * 端点に隣接する駅面から進入方向に最も正対する面を返す。
 * @param station 駅
 * @param at 端点のセル位置
 * @param other 線の反対端
 * @param n 分割数
 * @returns 面の中央、隣接面がなければundefined
 */
function nearestStationFace(station: Facility, at: Cell, other: Cell, n: number): Cell | undefined {
  const origin = position(station.origin, n);
  const cells = shapeMembership(station.cells);
  const local = { x: at.x - origin.x, y: at.y - origin.y };
  if (cells.has(key(local.x, local.y))) {
    return undefined;
  }
  let result: Cell | undefined;
  let best = -Infinity;
  for (const [dx, dy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ]) {
    if (!cells.has(key(local.x + dx, local.y + dy))) {
      continue;
    }
    const face = { x: at.x + 0.5 + dx * 0.5, y: at.y + 0.5 + dy * 0.5 };
    const score = (at.x + 0.5 - other.x) * dx + (at.y + 0.5 - other.y) * dy;
    if (score > best) {
      best = score;
      result = face;
    }
  }
  return result;
}
/**
 * 駅接続は端点セルの中央を経由する描画経路を返す。
 * @param surface 編集面
 * @param segment 線路
 * @returns 始点から終点までの座標
 */
export function trackPath(surface: TrackSurface, segment: TrackSegment): Cell[] {
  const result = [trackEndpoint(surface, segment, 'start')];
  for (const end of ['start', 'end'] as const) {
    const connection = activeTrackConnection(surface, segment, end);
    if (connection && !('trackId' in connection)) {
      result.push(trackCenter(segment, end, surface.division));
    }
  }
  result.push(trackEndpoint(surface, segment, 'end'));
  return result;
}
/**
 * 描画経路を連続する線分に分ける。
 * @param surface 編集面
 * @param segment 線路
 * @returns 描画線分
 */
function trackParts(surface: TrackSurface, segment: TrackSegment): { start: Cell; end: Cell }[] {
  const path = trackPath(surface, segment);
  const parts: { start: Cell; end: Cell }[] = [];
  for (let i = 1; i < path.length; i++) {
    const part = { start: path[i - 1], end: path[i] };
    if (validTrackLine(part)) {
      parts.push(part);
    }
  }
  return parts;
}
/**
 * 指定した接続が現在も有効か調べる。
 * @param surface 編集面
 * @param segment 元線路
 * @param end 端点
 * @returns 有効な接続情報
 */
export function activeTrackConnection(
  surface: TrackSurface,
  segment: TrackSegment,
  end: 'start' | 'end',
): TrackConnection | undefined {
  const connection = segment[end === 'start' ? 'startConnection' : 'endConnection'];
  if (!connection) {
    return undefined;
  }
  const p = position(segment[end], surface.division);
  if ('trackId' in connection) {
    const target = surface.trackLines?.find(
      /**
       * 接続相手を探す。
       * @param line 線路
       * @returns 相手か
       */
      line => line.id === connection.trackId && line.id !== segment.id,
    );
    return target &&
      trackInCell(trackCenter(target, 'start', surface.division), trackCenter(target, 'end', surface.division), p)
      ? connection
      : undefined;
  }
  const station = trackStations(surface).find(
    /**
     * 接続駅を探す。
     * @param item 駅
     * @returns 相手か
     */
    item => matchesAsset(connection, item),
  );
  return station &&
    nearestStationFace(
      station,
      p,
      trackCenter(segment, end === 'start' ? 'end' : 'start', surface.division),
      surface.division,
    )
    ? connection
    : undefined;
}
/**
 * 接続情報から実際に描く端点を求める。再帰参照はせず相手の基本線へ投影する。
 * @param surface 編集面
 * @param segment 線路
 * @param end 端点
 * @returns 描画上の端点
 */
export function trackEndpoint(surface: TrackSurface, segment: TrackSegment, end: 'start' | 'end'): Cell {
  const p = trackCenter(segment, end, surface.division);
  const connection = activeTrackConnection(surface, segment, end);
  if (!connection) {
    return p;
  }
  if ('trackId' in connection) {
    const target = surface.trackLines!.find(
      /**
       * 接続相手を探す。
       * @param line 線路
       * @returns 相手か
       */
      line => line.id === connection.trackId,
    )!;
    return (
      closestTrackPoint(
        { start: trackCenter(target, 'start', surface.division), end: trackCenter(target, 'end', surface.division) },
        p,
      ) ?? p
    );
  }
  const station = trackStations(surface).find(
    /**
     * 接続駅を探す。
     * @param item 駅
     * @returns 相手か
     */
    item => matchesAsset(connection, item),
  )!;
  return (
    nearestStationFace(
      station,
      position(segment[end], surface.division),
      trackCenter(segment, end === 'start' ? 'end' : 'start', surface.division),
      surface.division,
    ) ?? p
  );
}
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
 * 点の近くにある線路を探す。
 * @param surface 編集面
 * @param at ポインタ位置
 * @param tolerance 許容距離
 * @returns 最寄りの線路
 */
export function hitTrack(surface: TrackSurface, at: Cell, tolerance: number): TrackSegment | undefined {
  let result: TrackSegment | undefined;
  let distance = tolerance;
  for (const line of surface.trackLines ?? []) {
    for (const part of trackParts(surface, line)) {
      const p = closestTrackPoint(part, at);
      if (!p) {
        continue;
      }
      const d = Math.hypot(at.x - p.x, at.y - p.y);
      if (d <= distance) {
        distance = d;
        result = line;
      }
    }
  }
  return result;
}
/**
 * ポインタから駅外周・線路上・通常セル中央の端点を作る。
 * @param surface 編集面
 * @param at ポインタ位置
 * @param tolerance 選択許容距離
 * @param exclude 編集中の線路ID
 * @returns 端点と任意の接続
 */
export function snapTrackEndpoint(
  surface: TrackSurface,
  at: Cell,
  tolerance: number,
  exclude?: string,
): { point: import('../../models/map.ts').GridPoint; connection?: TrackConnection } {
  const n = surface.division;
  let nearest = Infinity;
  let result: ReturnType<typeof snapTrackEndpoint> | undefined;
  for (const station of trackStations(surface)) {
    const origin = position(station.origin, n);
    const occupied = new Set(station.cells);
    for (const value of station.cells) {
      const p = cell(value);
      for (const [dx, dy] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        if (occupied.has(key(p.x + dx, p.y + dy))) {
          continue;
        }
        const x = origin.x + p.x;
        const y = origin.y + p.y;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= surface.cols * n || ny >= surface.rows * n) {
          continue;
        }
        const distance = Math.hypot(at.x - x - 0.5 - dx * 0.5, at.y - y - 0.5 - dy * 0.5);
        const neighboring = Math.floor(at.x) === nx && Math.floor(at.y) === ny;
        if ((distance <= tolerance || neighboring) && distance < nearest) {
          nearest = distance;
          result = { point: point(nx, ny, n), connection: assetConnection(station) };
        }
      }
    }
  }
  if (result) {
    return result;
  }
  const lines = (surface.trackLines ?? []).filter(
    /**
     * 自分を接続候補から除く。
     * @param line 線路
     * @returns 他の線路か
     */
    line => line.id !== exclude,
  );
  const hit = hitTrack({ ...surface, trackLines: lines }, at, tolerance);
  const x = Math.max(0, Math.min(surface.cols * n - 1, Math.floor(at.x)));
  const y = Math.max(0, Math.min(surface.rows * n - 1, Math.floor(at.y)));
  return {
    point: point(x, y, n),
    ...(hit && trackInCell(trackCenter(hit, 'start', n), trackCenter(hit, 'end', n), { x, y })
      ? { connection: { trackId: hit.id } }
      : {}),
  };
}
/**
 * 接触・重なりの検証で使う線分と外接範囲を求める。
 * @param surface 編集面
 * @param line 線路
 * @returns 外接範囲付きの線分
 */
function boundedTrackParts(surface: TrackSurface, line: TrackSegment): (TrackLine & AssetBounds)[] {
  return trackParts(surface, line).map(
    /**
     * 線分に外接範囲を付ける。
     * @param part 線分
     * @returns 外接範囲付きの線分
     */
    part => ({
      ...part,
      minX: Math.min(part.start.x, part.end.x),
      maxX: Math.max(part.start.x, part.end.x),
      minY: Math.min(part.start.y, part.end.y),
      maxY: Math.max(part.start.y, part.end.y),
    }),
  );
}

/**
 * 線路と駅の接触が、明示された端点の外周接続だけか調べる。
 * @param surface 編集面
 * @param line 線路
 * @param parts 外接範囲付きの線分
 * @param station 施設または駅
 * @param bounds 配置物の外接範囲
 * @returns 不正な接触の説明
 */
function trackStationContactError(
  surface: TrackSurface,
  line: TrackSegment,
  parts: readonly (TrackLine & AssetBounds)[],
  station: Facility,
  bounds?: AssetBounds,
): string | undefined {
  if (
    bounds &&
    !parts.some(
      /**
       * 配置物の範囲に線分が接し得るか判定する。
       * @param part 線分
       * @returns 接し得るか
       */
      part =>
        part.maxX >= bounds.minX && part.minX <= bounds.maxX && part.maxY >= bounds.minY && part.minY <= bounds.maxY,
    )
  ) {
    return undefined;
  }
  const origin = position(station.origin, surface.division);
  const start = activeTrackConnection(surface, line, 'start');
  const end = activeTrackConnection(surface, line, 'end');
  const startsHere = matchesAsset(start, station);
  const endsHere = matchesAsset(end, station);
  for (const value of station.cells) {
    const local = cell(value);
    const at = { x: origin.x + local.x, y: origin.y + local.y };
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (at.x > part.maxX || at.x + 1 < part.minX || at.y > part.maxY || at.y + 1 < part.minY) {
        continue;
      }
      const interval = trackCellInterval(part.start, part.end, at);
      if (!interval) {
        continue;
      }
      if (interval.end - interval.start > 1e-9) {
        return '線路は施設・駅の内部や外周に沿って重ねられません。外側から外周の辺中央へ接続してください。';
      }
      if (
        (i === 0 && interval.end <= 1e-9 && startsHere) ||
        (i === parts.length - 1 && interval.start >= 1 - 1e-9 && endsHere)
      ) {
        continue;
      }
      return '施設・駅への接続は線路の端点を外周の辺中央に合わせてください。途中を通過したり接続情報なしで接したりすることはできません。';
    }
  }
  return undefined;
}
/**
 * 駅の配置・移動・形状候補が既存線路を内部へ取り込まないか検証する。
 * @param surface 編集面
 * @param station 候補の駅
 * @returns 配置エラー
 */
export function stationTrackError(surface: TrackSurface, station: Facility): string | undefined {
  const stations = trackStations(surface).filter(
    /**
     * 元の駅を候補へ置き換える。
     * @param item 駅
     * @returns 他の駅か
     */
    item => item.id !== station.id,
  );
  stations.push(station);
  const view = { ...surface, stations };
  const bounds = assetBounds(station, surface.division);
  let connectedTrackBounds: Map<string, AssetBounds> | undefined;
  for (const line of surface.trackLines ?? []) {
    const issue = trackStationContactError(view, line, boundedTrackParts(view, line), station, bounds);
    if (issue) {
      return issue;
    }
    if (
      [line.startConnection, line.endConnection].some(
        /**
         * この駅に接続する端点を調べる。
         * @param connection 接続情報
         * @returns この駅への接続か
         */
        connection => matchesAsset(connection, station),
      )
    ) {
      connectedTrackBounds ??= trackAssetBounds(view);
      const changed = trackSegmentError(view, line, connectedTrackBounds);
      if (changed) {
        return changed;
      }
    }
  }
  return undefined;
}
/**
 * 新規または伸縮後の線分を検証する。
 * @param surface 編集面
 * @param candidate 候補
 * @param bounds 配置物の外接範囲
 * @returns 問題の説明、正常ならundefined
 */
export function trackSegmentError(
  surface: TrackSurface,
  candidate: TrackSegment,
  bounds?: Map<string, AssetBounds>,
): string | undefined {
  const view = {
    ...surface,
    trackLines: [
      ...(surface.trackLines ?? []).filter(
        /**
         * 元の線を候補へ置き換える。
         * @param line 線路
         * @returns 他の線か
         */
        line => line.id !== candidate.id,
      ),
      candidate,
    ],
  };
  return trackSegmentValidator(view, bounds)(candidate);
}

/**
 * 形状が変わらない一回の検証で、線路ごとの線分と外接範囲を再利用する。
 * @param surface 検証中に変更しない編集面
 * @param bounds 既に求めた配置物の外接範囲
 * @returns 線分の検証処理
 */
export function trackSegmentValidator(
  surface: TrackSurface,
  bounds: Map<string, AssetBounds> = trackAssetBounds(surface),
): (candidate: TrackSegment) => string | undefined {
  const shapes = new Map<TrackSegment, (TrackLine & AssetBounds)[]>();
  const stations = trackStations(surface);
  /**
   * 線分を必要になった時に求める。
   * @param line 線路
   * @returns 外接範囲付きの線分
   */
  function partsFor(line: TrackSegment): (TrackLine & AssetBounds)[] {
    let parts = shapes.get(line);
    if (!parts) {
      parts = boundedTrackParts(surface, line);
      shapes.set(line, parts);
    }
    return parts;
  }
  /**
   * 線路の端点・接触・重なりを検証する。
   * @param candidate 対象線路
   * @returns 最初の配置エラー
   */
  function validate(candidate: TrackSegment): string | undefined {
    const a = position(candidate.start, surface.division);
    const b = position(candidate.end, surface.division);
    if (a.x === b.x && a.y === b.y) {
      return '始点と終点は別の分割セルを選んでください。';
    }
    for (const p of [a, b]) {
      if (
        !Number.isInteger(p.x) ||
        !Number.isInteger(p.y) ||
        p.x < 0 ||
        p.y < 0 ||
        p.x >= surface.cols * surface.division ||
        p.y >= surface.rows * surface.division
      ) {
        return '線路の端点が描画範囲外です。';
      }
    }
    const parts = partsFor(candidate);
    if (!parts.length) {
      return '線路の長さがありません。';
    }
    for (const station of stations) {
      const issue = trackStationContactError(surface, candidate, parts, station, bounds.get(station.id));
      if (issue) {
        return issue;
      }
    }
    for (const line of surface.trackLines ?? []) {
      if (line.id === candidate.id) {
        continue;
      }
      const otherParts = partsFor(line);
      for (const a of parts) {
        for (const b of otherParts) {
          if (trackLinesOverlap(a, b)) {
            return '既存の線路に線を重ねることはできません。';
          }
        }
      }
    }
    return undefined;
  }
  return validate;
}
/**
 * 線路が通る行列を求める。
 * @param surface 編集面
 * @param axis 軸
 * @param index 開始基準セル番号
 * @param end 終了基準セル番号（含む）
 * @returns 線路がある場合true
 */
export function trackOccupiesAxis(surface: TrackSurface, axis: 'x' | 'y', index: number, end = index): boolean {
  const min = index * surface.division;
  const max = (end + 1) * surface.division;
  for (const line of surface.trackLines ?? []) {
    for (const part of trackParts(surface, line)) {
      const a = part.start[axis];
      const b = part.end[axis];
      if (Math.max(a, b) >= min && Math.min(a, b) < max) {
        return true;
      }
    }
  }
  return false;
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
/**
 * 指定セルに線路があるか調べる。
 * @param surface 編集面
 * @param value セルキー
 * @returns 線路の通過セルか
 */
export function hasTrackCell(surface: TrackSurface, value: import('../../models/map.ts').CellKey): boolean {
  const at = cell(value);
  for (const line of surface.trackLines ?? []) {
    for (const part of trackParts(surface, line)) {
      if (trackInCell(part.start, part.end, at)) {
        return true;
      }
    }
  }
  return false;
}
