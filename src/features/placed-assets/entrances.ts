import type { Cell, Edge, Facility, FacilityEntrance } from '../../models/map.ts';
import { bounds, cell, key } from '../../utils/grid.ts';

export interface Boundary {
  side: Edge;
  a: Cell;
  b: Cell;
}

/**
 * 施設形状の露出した辺を基準セル単位の相対座標で列挙する。
 * @param facility 施設
 * @param n サブガイド分割数
 * @returns 境界線分
 */
export function boundaries(facility: Pick<Facility, 'cells'>, n: number): Boundary[] {
  const occupied = new Set(facility.cells);
  const result: Boundary[] = [];
  for (const value of occupied) {
    const p = cell(value);
    const x = p.x / n;
    const y = p.y / n;
    const step = 1 / n;
    if (!occupied.has(key(p.x, p.y - 1))) {
      result.push({ side: 'top', a: { x, y }, b: { x: x + step, y } });
    }
    if (!occupied.has(key(p.x, p.y + 1))) {
      result.push({ side: 'bottom', a: { x, y: y + step }, b: { x: x + step, y: y + step } });
    }
    if (!occupied.has(key(p.x - 1, p.y))) {
      result.push({ side: 'left', a: { x, y }, b: { x, y: y + step } });
    }
    if (!occupied.has(key(p.x + 1, p.y))) {
      result.push({ side: 'right', a: { x: x + step, y }, b: { x: x + step, y: y + step } });
    }
  }
  return result;
}

/**
 * サブガイド半分の刻みで最寄りの施設境界へ出入り口を置く。
 * @param facility 施設
 * @param n 分割数
 * @param target 基準セル単位の相対位置
 * @param preferred 同距離時に優先する辺
 * @returns スナップ済みの手動出入り口
 */
export function nearestEntrance(
  facility: Facility,
  n: number,
  target: Cell,
  preferred: Edge = 'bottom',
): FacilityEntrance {
  let best: FacilityEntrance | undefined;
  let distance = Infinity;
  const snapped = { x: Math.round(target.x * n * 2) / (n * 2), y: Math.round(target.y * n * 2) / (n * 2) };
  for (const edge of boundaries(facility, n)) {
    const x = Math.max(edge.a.x, Math.min(edge.b.x, snapped.x)) || 0;
    const y = Math.max(edge.a.y, Math.min(edge.b.y, snapped.y)) || 0;
    const d = (target.x - x) ** 2 + (target.y - y) ** 2;
    if (
      d < distance - 1e-10 ||
      (Math.abs(d - distance) < 1e-10 && edge.side === preferred && best?.side !== preferred)
    ) {
      best = { x, y, side: edge.side, automatic: false };
      distance = d;
    }
  }
  if (!best) {
    throw new Error('出入り口を設置できる施設の辺がありません。');
  }
  return best;
}

/**
 * 下辺中央を基準に初期出入り口を自動決定する。
 * @param facility 施設
 * @param n 分割数
 * @returns 自動出入り口
 */
export function defaultEntrance(facility: Facility, n: number): FacilityEntrance {
  const b = bounds(facility.cells);
  const entrance = nearestEntrance(facility, n, { x: (b.x + b.width / 2) / n, y: (b.y + b.height) / n });
  entrance.automatic = true;
  return entrance;
}

/**
 * 形状変更後も各出入り口を境界上に保つ。
 * @param facility 施設
 * @param n 分割数
 * @returns なし
 */
export function refreshEntrances(facility: Facility, n: number): void {
  facility.entrances = facility.entrances.map(adjust);
  /**
   * 自動位置を再決定し、手動位置は近い境界へ追従させる。
   * @param entrance 出入り口
   * @param index 順序
   * @returns 調整後
   */
  function adjust(entrance: FacilityEntrance, index: number): FacilityEntrance {
    const adjusted =
      index === 0 && entrance.automatic
        ? defaultEntrance(facility, n)
        : nearestEntrance(facility, n, entrance, entrance.side);
    if (entrance.id) {
      adjusted.id = entrance.id;
    }
    return adjusted;
  }
}

/**
 * 先頭は主出入り口、それ以降は副出入り口として最大4つまで設置する。
 * @param facility 施設
 * @param n 分割数
 * @returns なし
 */
export function addEntrance(facility: Facility, n: number): void {
  if (facility.entrances.length >= 4) {
    throw new Error('追加の出入り口は最大3つです。');
  }
  if (!facility.entrances.length) {
    facility.entrances.push(defaultEntrance(facility, n));
    return;
  }
  const b = bounds(facility.cells);
  const sides: Edge[] = ['right', 'left', 'top'];
  const side = sides[facility.entrances.length - 1];
  const target = { x: (b.x + b.width / 2) / n, y: (b.y + b.height / 2) / n };
  if (side === 'right') {
    target.x = (b.x + b.width) / n;
  } else if (side === 'left') {
    target.x = b.x / n;
  } else {
    target.y = b.y / n;
  }
  let entrance = nearestEntrance(facility, n, target, side);
  if (overlaps(entrance)) {
    let distance = Infinity;
    for (const edge of boundaries(facility, n)) {
      const candidate: FacilityEntrance = {
        x: (edge.a.x + edge.b.x) / 2,
        y: (edge.a.y + edge.b.y) / 2,
        side: edge.side,
        automatic: false,
      };
      const d = (candidate.x - target.x) ** 2 + (candidate.y - target.y) ** 2;
      if (!overlaps(candidate) && d < distance) {
        entrance = candidate;
        distance = d;
      }
    }
  }
  facility.entrances.push(entrance);
  /**
   * 既存の三角と表示位置が重なるか調べる。
   * @param candidate 候補
   * @returns 重なるならtrue
   */
  function overlaps(candidate: FacilityEntrance): boolean {
    for (const existing of facility.entrances) {
      if (Math.hypot(existing.x - candidate.x, existing.y - candidate.y) < 0.3) {
        return true;
      }
    }
    return false;
  }
}

/**
 * 出入り口が向きに対応する境界上にあるか検証する。
 * @param facility 施設
 * @param n 分割数
 * @param entrance 出入り口
 * @returns 境界上ならtrue
 */
export function entranceOnBoundary(facility: Facility, n: number, entrance: FacilityEntrance): boolean {
  for (const edge of boundaries(facility, n)) {
    if (edge.side !== entrance.side) {
      continue;
    }
    const x = Math.max(edge.a.x, Math.min(edge.b.x, entrance.x));
    const y = Math.max(edge.a.y, Math.min(edge.b.y, entrance.y));
    if (Math.abs(x - entrance.x) < 1e-8 && Math.abs(y - entrance.y) < 1e-8) {
      return true;
    }
  }
  return false;
}
