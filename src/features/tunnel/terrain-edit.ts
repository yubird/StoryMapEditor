import { mountainIntervals, touchingCells, tunnelPathsMeet } from './path-geometry.ts';
import type { Cell, CellKey, MapDocument } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';
import { facilityCells } from '../placed-assets/facility-cells.ts';
import { mountainPortalCandidate, mountainPathIssue } from './mountain-draft.ts';
import { setTunnelPath, tunnelPath } from './endpoints.ts';

/**
 * 旧坑口から連続して削られた範囲の新しい山際を、元の線分との交点に近い順に返す。
 * @param before 編集前
 * @param doc 編集後
 * @param end 旧坑口
 * @param next 隣の経路点
 * @returns 追従候補
 */
function shortenedPortals(before: MapDocument, doc: MapDocument, end: Cell, next: Cell): Cell[] {
  let hit: Cell | undefined;
  for (const part of mountainIntervals(end, next, doc.paint)) {
    if (part.inside) {
      hit = { x: end.x + (next.x - end.x) * part.start, y: end.y + (next.y - end.y) * part.start };
      break;
    }
  }
  if (!hit) {
    return [];
  }
  const removed = new Set<CellKey>();
  const candidates = new Map<CellKey, Cell>();
  /**
   * 同じ一操作で消えた山セルを探索に加える。
   * @param at セル
   * @returns なし
   */
  function enqueue(at: CellKey): void {
    if (before.paint[at] === 'mountain' && doc.paint[at] !== 'mountain') {
      removed.add(at);
    }
  }
  for (const at of touchingCells(end)) {
    enqueue(at);
  }
  const originalLength = Math.hypot(end.x - next.x, end.y - next.y);
  for (const at of removed) {
    const p = cell(at);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const neighbor = key(p.x + dx, p.y + dy);
      if (doc.paint[neighbor] !== 'mountain') {
        enqueue(neighbor);
        continue;
      }
      for (const offset of [0, -0.5, 0.5]) {
        const x = p.x + 0.5 + dx * 0.5 + dy * offset;
        const y = p.y + 0.5 + dy * 0.5 + dx * offset;
        if (candidates.has(key(x, y)) || Math.hypot(x - next.x, y - next.y) >= originalLength) {
          continue;
        }
        const candidate = mountainPortalCandidate(doc, { x, y });
        if (candidate?.x === x && candidate.y === y) {
          candidates.set(key(x, y), candidate);
        }
      }
    }
  }
  const boundary = hit;
  return [...candidates.values()].sort(
    /**
     * 元の経路に近い候補を優先する。
     * @param a 候補
     * @param b 候補
     * @returns 距離差
     */
    (a, b) => Math.hypot(a.x - boundary.x, a.y - boundary.y) - Math.hypot(b.x - boundary.x, b.y - boundary.y),
  );
}

/**
 * 一操作後の山と施設を照合し、全経路が有効なときだけ坑口の追従を適用する。
 * @param before 編集前
 * @param doc 編集後
 * @returns 拒否理由またはundefined
 */
export function reconcileMountainTunnels(before: MapDocument, doc: MapDocument): string | undefined {
  if (
    !doc.tunnels?.some(
      /**
       * 経路形式か確認する。
       * @param t トンネル
       * @returns 経路の有無
       */
      t => t.controls !== undefined,
    )
  ) {
    return;
  }
  const occupied = new Set<CellKey>();
  for (const f of doc.facilities) {
    for (const at of facilityCells(f, doc.division)) {
      occupied.add(at);
    }
  }
  const terrain = { ...doc, tunnels: [], facilities: [] };
  const fixed: Cell[][] = [];
  const moving: { index: number; starts: Cell[]; ends: Cell[]; controls: Cell[] }[] = [];
  /**
   * 他の経路に触れるか調べる。
   * @param path 候補
   * @param others 照合する経路
   * @returns 交差・接触するか
   */
  function conflicts(path: Cell[], others: Cell[][]): boolean {
    return others.some(
      /**
       * 折れ線同士を照合する。
       * @param other 既設経路
       * @returns 接するか
       */
      other => tunnelPathsMeet(path, other),
    );
  }
  for (const [index, tunnel] of doc.tunnels.entries()) {
    if (!tunnel.controls) {
      continue;
    }
    const path = tunnelPath(tunnel);
    const last = path.length - 1;
    /**
     * 坑口または制御点が施設に覆われるか調べる。
     * @param p 頂点
     * @returns 重なり
     */
    function covered(p: Cell): boolean {
      return touchingCells(p).some(
        /**
         * 施設セルを探す。
         * @param k セル
         * @returns 施設あり
         */
        k => occupied.has(k),
      );
    }
    if (path.some(covered)) {
      return '施設がトンネルの坑口または制御点をふさぎます。';
    }
    for (const p of tunnel.controls) {
      if (
        touchingCells(p).some(
          /**
           * 制御点に接する山の消失を調べる。
           * @param k セル
           * @returns 山が削られたか
           */
          k => before.paint[k] === 'mountain' && doc.paint[k] !== 'mountain',
        )
      ) {
        return 'トンネルの制御点の地形を変更できません。';
      }
    }
    const ends: Cell[][] = [];
    for (const i of [0, last]) {
      const end = path[i];
      const cells = touchingCells(end);
      if (
        cells.some(
          /**
           * 水域への変更を調べる。
           * @param k セル
           * @returns 新しく水域になったか
           */
          k => before.paint[k] !== 'water' && doc.paint[k] === 'water',
        )
      ) {
        return '坑口に接する区画を水域にできません。';
      }
      const same = mountainPortalCandidate(doc, end);
      if (same?.x === end.x && same.y === end.y) {
        ends.push([end]);
      } else {
        if (
          !cells.some(
            /**
             * 山が削られたか調べる。
             * @param k セル
             * @returns 山の消失
             */
            k => before.paint[k] === 'mountain' && doc.paint[k] !== 'mountain',
          )
        ) {
          return 'トンネルの坑口を維持できません。';
        }
        ends.push(shortenedPortals(before, doc, end, path[i === 0 ? 1 : last - 1]));
      }
    }
    if (ends[0][0] !== path[0] || ends[1][0] !== path[last]) {
      let entered = false;
      let left = false;
      for (let i = 1; i < path.length; i++) {
        for (const part of mountainIntervals(path[i - 1], path[i], doc.paint)) {
          if (part.inside && left) {
            return '地形の変更でトンネルの途中が分断されます。';
          }
          if (part.inside) {
            entered = true;
          } else if (entered) {
            left = true;
          }
        }
      }
    }
    if (!ends[0].length || !ends[1].length) {
      return 'トンネルの坑口が追従できる山際がありません。';
    }
    if (ends[0][0] === path[0] && ends[1][0] === path[last]) {
      const issue = mountainPathIssue(terrain, path);
      if (issue) {
        return issue;
      }
      if (conflicts(path, fixed)) {
        return '別のトンネルと交差または接触しています。';
      }
      fixed.push(path);
    } else {
      moving.push({ index, starts: ends[0], ends: ends[1], controls: tunnel.controls });
    }
  }

  let reason = '追従できる山際がありません。';
  /**
   * 全候補の直積を展開せず、利用可能な組み合わせだけを近い順に返す。
   * @param entry 移動対象
   * @returns 候補経路
   */
  function* candidates(entry: (typeof moving)[number]): Generator<Cell[]> {
    for (const start of entry.starts) {
      for (const end of entry.ends) {
        const path = [start, ...entry.controls, end];
        if ([start, end].flatMap(touchingCells).some(occupied.has.bind(occupied))) {
          reason = '追従先の坑口を施設がふさぎます。';
          continue;
        }
        const issue = mountainPathIssue(terrain, path);
        if (issue) {
          reason = issue;
          continue;
        }
        if (conflicts(path, fixed)) {
          reason = '追従先で別のトンネルと交差または接触します。';
          continue;
        }
        yield path;
      }
    }
  }
  // 地形の途中状態を参照せず、全トンネルが追従できる組み合わせを選ぶ。
  const chosen: Cell[][] = [];
  const iterators: Generator<Cell[]>[] = [];
  while (chosen.length < moving.length) {
    const i = chosen.length;
    const options = (iterators[i] ??= candidates(moving[i]));
    const candidate = options.next();
    if (candidate.done) {
      if (i === 0) {
        return reason;
      }
      iterators.pop();
      chosen.pop();
    } else if (conflicts(candidate.value, chosen)) {
      reason = '追従先で別のトンネルと交差または接触します。';
    } else {
      chosen.push(candidate.value);
    }
  }
  for (const [i, path] of chosen.entries()) {
    setTunnelPath(doc.tunnels[moving[i].index], path);
  }
}
