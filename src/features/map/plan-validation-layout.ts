/**
 * @file 間取りの検証マークを表示中の敷地内に収め、小さい敷地には引き出し線を付ける。
 * @see [地域と間取りの入場制限](../../../docs/specs/L4/ui.region-entry.md)
 */
import type { Bounds, Cell, CellKey, Facility, MapDocument } from '../../models/map.ts';
import { cell, position } from '../../utils/grid.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { shapeBounds } from '../placed-assets/shape-bounds.ts';

const normalSize = 20;
const minimumSize = 14;
const inset = CANVAS_METRICS.rulerPx;

/** 中心座標と一辺の長さ、敷地外に置く場合の引き出し線の始点。単位はCSS画素。 */
interface Marker extends Cell {
  size: number;
  anchor?: Cell;
}

const rectangles = new WeakMap<CellKey[], { length: number; boxes: Bounds[] }>();

/**
 * 各行を底辺とし、連続して埋まっている高さが変わるごとに内接矩形を取り出す。
 * 穴やくぼみをまたがず、形状が同じなら移動・拡縮中も再利用する。
 * @param cells 原点相対の占有セル
 * @returns 敷地内の矩形候補
 */
function siteBoxes(cells: CellKey[]): Bounds[] {
  const cached = rectangles.get(cells);
  if (cached?.length === cells.length) {
    return cached.boxes;
  }
  const area = shapeBounds(cells);
  if (area.width * area.height === cells.length) {
    return [area];
  }
  const points = cells.map(cell).sort(
    /**
     * 行内で横方向に走査する。
     * @param a 比較元
     * @param b 比較先
     * @returns 行と列の順
     */
    (a, b) => a.y - b.y || a.x - b.x,
  );
  const boxes: Bounds[] = [];
  const columns = new Map<number, { y: number; height: number }>();
  const stack: { x: number; height: number }[] = [];
  for (const [i, { x, y }] of points.entries()) {
    const above = columns.get(x);
    const height = above?.y === y - 1 ? above.height + 1 : 1;
    columns.set(x, { y, height });
    extend(x, y, height);
    const next = points[i + 1];
    if (next?.y !== y || next.x !== x + 1) {
      extend(x + 1, y, 0);
    }
  }
  /**
   * これ以上右に延ばせない矩形を確定し、低い矩形に左端を引き継ぐ。
   * @param x 現在列
   * @param y 底辺の行
   * @param height この列の連続高さ。空白は0
   * @returns なし
   */
  function extend(x: number, y: number, height: number): void {
    let start = x;
    while (stack.length && stack.at(-1)!.height > height) {
      const bar = stack.pop()!;
      start = bar.x;
      boxes.push({ x: start, y: y + 1 - bar.height, width: x - start, height: bar.height });
    }
    if (height > (stack.at(-1)?.height ?? 0)) {
      stack.push({ x: start, height });
    }
  }
  rectangles.set(cells, { length: cells.length, boxes });
  return boxes;
}

/**
 * 表示中の各内接矩形で最大限確保できる寸法を比較し、同寸なら右上を優先する。
 * @param boxes 画面内の敷地
 * @returns 敷地内の配置。画面外なら未定義
 */
function inside(boxes: Bounds[]): Marker | undefined {
  let best: Marker | undefined;
  for (const box of boxes) {
    const size = Math.min(normalSize, box.width, box.height);
    const x = box.x + box.width - size / 2 - Math.min(4, (box.width - size) / 2);
    const y = box.y + size / 2 + Math.min(4, (box.height - size) / 2);
    if (!best || size > best.size || (size === best.size && (y < best.y || (y === best.y && x > best.x)))) {
      best = { x, y, size };
    }
  }
  return best;
}

/**
 * 点が有向直線のどちら側にあるかを外積で判定する。
 * @param a 始点
 * @param b 終点
 * @param p 判定点
 * @returns 向きに応じた符号付き面積の2倍
 */
function side(a: Cell, b: Cell, p: Cell): number {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
}

/**
 * 線分と正方形を水平・垂直・線分の法線方向に投影して重なりを調べる。
 * @param a 線の始点
 * @param b 線の終点
 * @param marker マーク
 * @returns 線がマークにかかるか
 */
function hits(a: Cell, b: Cell, marker: Marker): boolean {
  const r = marker.size / 2 + 1;
  return (
    Math.min(a.x, b.x) <= marker.x + r &&
    Math.max(a.x, b.x) >= marker.x - r &&
    Math.min(a.y, b.y) <= marker.y + r &&
    Math.max(a.y, b.y) >= marker.y - r &&
    Math.abs(side(a, b, marker)) <= r * (Math.abs(a.x - b.x) + Math.abs(a.y - b.y))
  );
}

/**
 * 他のマークとの重なりを最優先で避け、引き出し線の交差や他施設への被りを減らす。
 * @param candidate 引き出し線付きの候補
 * @param placed 配置済みのマーク
 * @param sites 表示中の全施設の占有範囲
 * @returns 重なりの程度。0なら干渉なし
 */
function conflict(candidate: Marker & { anchor: Cell }, placed: Iterable<Marker>, sites: Bounds[]): number {
  const a = candidate.anchor;
  const b = candidate;
  let cost = 0;
  for (const marker of placed) {
    const gap = (marker.size + b.size) / 2 + 2;
    if (Math.abs(b.x - marker.x) < gap && Math.abs(b.y - marker.y) < gap) {
      return 3;
    }
    const c = marker.anchor;
    if (
      hits(a, b, marker) ||
      (c &&
        (hits(c, marker, b) || (side(a, b, c) * side(a, b, marker) < 0 && side(c, marker, a) * side(c, marker, b) < 0)))
    ) {
      cost = 2;
    }
  }
  const r = b.size / 2;
  for (const box of sites) {
    if (b.x + r > box.x && b.x - r < box.x + box.width && b.y + r > box.y && b.y - r < box.y + box.height) {
      return Math.max(1, cost);
    }
  }
  return cost;
}

/**
 * 敷地の近くから同心状に空きを探す。密集時にも候補数を制限し、最も干渉の少ない位置を残す。
 * @param point 表示中の敷地内の点
 * @param placed 配置を決めたマーク
 * @param sites 表示中の敷地
 * @param width 画面幅
 * @param height 画面高さ
 * @returns 画面内の配置
 */
function outside(point: Cell, placed: Map<Facility, Marker>, sites: Bounds[], width: number, height: number): Marker {
  const anchor = { x: point.x, y: point.y };
  const r = normalSize / 2;
  // 横並びの端では外側へ、両側に施設がある場合は真上へ引く。
  let left = false;
  let right = false;
  for (const box of sites) {
    if (point.y < box.y || point.y > box.y + box.height) {
      continue;
    }
    const gapLeft = point.x - box.x - box.width;
    const gapRight = box.x - point.x;
    left ||= gapLeft >= 0 && gapLeft < normalSize;
    right ||= gapRight >= 0 && gapRight < normalSize;
  }
  const preferred = ((Number(left) - Number(right)) * Math.PI) / 4;
  let best: Marker | undefined;
  let lowest = Infinity;
  for (let ring = 1; ring <= 5; ring++) {
    const distance = 30 + (ring - 1) * 24;
    for (let i = 0; i < ring * 8; i++) {
      const angle = preferred + (i * Math.PI) / (4 * ring);
      const dx = Math.sin(angle);
      const dy = -Math.cos(angle);
      const length = distance / Math.max(Math.abs(dx), Math.abs(dy));
      const targetX = point.x + Math.round(dx * length);
      const targetY = point.y + Math.round(dy * length);
      const x = Math.max(inset + r, Math.min(width - r, targetX));
      const y = Math.max(inset + r, Math.min(height - r, targetY));
      if (Math.max(Math.abs(x - point.x), Math.abs(y - point.y)) < r + 6) {
        continue;
      }
      const candidate = { x, y, size: normalSize, anchor };
      // 画面端で押し戻された候補より、元の方向を保った候補を優先する。
      const cost = conflict(candidate, placed.values(), sites) + (x === targetX && y === targetY ? 0 : 0.5);
      if (!cost) {
        return candidate;
      }
      if (cost < lowest) {
        lowest = cost;
        best = candidate;
      }
    }
  }
  return best ?? { x: inset + r, y: inset + r, size: normalSize, anchor };
}

/**
 * 定規と画面外を除いて敷地内の配置を先に確定し、残りを引き出し線で結ぶ。
 * @param doc 地域
 * @param targets 検証中またはエラーの施設
 * @param scale 基準セル画素数
 * @param ox 横原点
 * @param oy 縦原点
 * @param width 表示幅
 * @param height 表示高さ
 * @returns 施設別の表示位置
 */
export function validationLayout(
  doc: MapDocument,
  targets: Iterable<Facility>,
  scale: number,
  ox: number,
  oy: number,
  width: number,
  height: number,
): Map<Facility, Marker> {
  const placed = new Map<Facility, Marker>();
  const pending = new Map<Facility, Cell>();
  const step = scale / doc.division;
  /**
   * 占有範囲を画面座標に直し、表示中の部分に切り詰める。
   * @param facility 対象施設
   * @returns 定規を除いた表示中の範囲
   */
  function visible(facility: Facility): Bounds[] {
    const origin = position(facility.origin, doc.division);
    const area = shapeBounds(facility.cells);
    if (
      ox + (origin.x + area.x + area.width) * step <= inset ||
      oy + (origin.y + area.y + area.height) * step <= inset ||
      ox + (origin.x + area.x) * step >= width ||
      oy + (origin.y + area.y) * step >= height
    ) {
      return [];
    }
    const boxes: Bounds[] = [];
    for (const box of siteBoxes(facility.cells)) {
      const left = ox + (origin.x + box.x) * step;
      const top = oy + (origin.y + box.y) * step;
      const x = Math.max(inset, left);
      const y = Math.max(inset, top);
      const right = Math.min(width, left + box.width * step);
      const bottom = Math.min(height, top + box.height * step);
      if (right > x && bottom > y) {
        boxes.push({ x, y, width: right - x, height: bottom - y });
      }
    }
    return boxes;
  }
  for (const facility of targets) {
    const marker = inside(visible(facility));
    if (!marker) {
      continue;
    }
    if (marker.size >= minimumSize) {
      placed.set(facility, marker);
    } else if (width >= inset + normalSize && height >= inset + normalSize) {
      pending.set(facility, marker);
    }
  }
  if (pending.size) {
    const sites = doc.facilities.flatMap(visible);
    for (const [facility, point] of pending) {
      placed.set(facility, outside(point, placed, sites, width, height));
    }
  }
  return placed;
}
