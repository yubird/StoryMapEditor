/** 分割セル単位の座標。 */
export interface TrackPoint {
  x: number;
  y: number;
}
/** 線路の中心線。端点は分割セルの中心を座標として表す。 */
export interface TrackLine {
  start: TrackPoint;
  end: TrackPoint;
}

/**
 * 2点が同じ位置にあるか判定する。
 * @param a 一方の点
 * @param b 他方の点
 * @returns 同じ位置ならtrue
 */
function samePoint(a: TrackPoint, b: TrackPoint): boolean {
  return a.x === b.x && a.y === b.y;
}

/**
 * 始点と終点が異なる線分か判定する。
 * @param line 線路線分
 * @returns 有効ならtrue
 */
export function validTrackLine(line: TrackLine): boolean {
  return (
    [line.start.x, line.start.y, line.end.x, line.end.y].every(Number.isFinite) && !samePoint(line.start, line.end)
  );
}

/**
 * 同一直線上の区間が正の長さで重なるか判定する。端点の接触や交差は重なりに含めない。
 * @param a 一方の線路
 * @param b 他方の線路
 * @returns 重なる場合true
 */
export function trackLinesOverlap(a: TrackLine, b: TrackLine): boolean {
  if (!validTrackLine(a) || !validTrackLine(b)) {
    return false;
  }
  const dx = a.end.x - a.start.x;
  const dy = a.end.y - a.start.y;
  const crossStart = dx * (b.start.y - a.start.y) - dy * (b.start.x - a.start.x);
  const crossEnd = dx * (b.end.y - a.start.y) - dy * (b.end.x - a.start.x);
  if (Math.abs(crossStart) > 1e-9 || Math.abs(crossEnd) > 1e-9) {
    return false;
  }
  const lengthSquared = dx * dx + dy * dy;
  const first = ((b.start.x - a.start.x) * dx + (b.start.y - a.start.y) * dy) / lengthSquared;
  const last = ((b.end.x - a.start.x) * dx + (b.end.y - a.start.y) * dy) / lengthSquared;
  return Math.min(1, Math.max(first, last)) - Math.max(0, Math.min(first, last)) > 1e-9;
}

/**
 * 点から線分上の最も近い位置を求める。
 * @param line 接続先の線分
 * @param point 接続元の点
 * @returns 線分上の最近点。無効な線分ならundefined
 */
export function closestTrackPoint(line: TrackLine, point: TrackPoint): TrackPoint | undefined {
  if (!validTrackLine(line) || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    return undefined;
  }
  const dx = line.end.x - line.start.x;
  const dy = line.end.y - line.start.y;
  const t = Math.max(
    0,
    Math.min(1, ((point.x - line.start.x) * dx + (point.y - line.start.y) * dy) / (dx * dx + dy * dy)),
  );
  return { x: line.start.x + t * dx, y: line.start.y + t * dy };
}
