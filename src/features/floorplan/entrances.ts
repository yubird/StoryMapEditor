import type { Cell, Edge, Facility } from '../../models/map.ts';
import { bounds } from '../../utils/grid.ts';
import { boundaries } from '../placed-assets/entrances.ts';
import type { Floorplan, PlanEntrance } from './model.ts';

/**
 * 辺に沿った左右・上下の位置を返す。
 * @param entrance 方向と位置
 * @returns 比較用の位置
 */
function tangent(entrance: { side: Edge; x: number | null; y: number | null }): number {
  return (entrance.side === 'top' || entrance.side === 'bottom' ? entrance.x : entrance.y) ?? 0;
}
/**
 * 同方向の境界上にある半刻みの候補を列挙する。
 * @param plan 敷地
 * @param side 方向
 * @returns 重複のない候補
 */
function candidates(plan: Floorplan, side: Edge): Cell[] {
  const values = new Map<string, Cell>();
  for (const edge of boundaries({ cells: plan.site }, plan.division)) {
    if (edge.side === side) {
      for (const fraction of [0, 0.5, 1]) {
        const at = { x: edge.a.x + (edge.b.x - edge.a.x) * fraction, y: edge.a.y + (edge.b.y - edge.a.y) * fraction };
        values.set(`${at.x},${at.y}`, at);
      }
    }
  }
  return [...values.values()];
}
/**
 * 配置失敗の説明を作る。
 * @param entry 出入り口
 * @returns エラー
 */
function unavailable(entry: PlanEntrance): Error {
  return new Error(
    `出入り口${entry.number}を同じ方向の境界に並び順を保って配置できません。敷地を広げるか、対象の出入り口を消しゴムで削除してください。`,
  );
}
/**
 * 位置が指定方向の候補上にあるか調べる。
 * @param entry 出入り口
 * @param choices 候補
 * @returns 有効な位置か
 */
function onBoundary(entry: PlanEntrance, choices: Cell[]): boolean {
  for (const at of choices) {
    if (entry.x === at.x && entry.y === at.y) {
      return true;
    }
  }
  return false;
}
/**
 * 敷地中央に近い基準位置を作る。
 * @param plan 敷地
 * @param entry 出入り口
 * @param index 同方向の順序
 * @param count 同方向の総数
 * @returns 初期位置の目標
 */
function center(plan: Floorplan, entry: PlanEntrance, index: number, count: number): Cell {
  const b = bounds(plan.site);
  const n = plan.division;
  const offset = (index - (count - 1) / 2) * Math.max(0.625, 1 / (n * 2));
  const at = { x: (b.x + b.width / 2) / n, y: (b.y + b.height / 2) / n };
  if (entry.side === 'top' || entry.side === 'bottom') {
    at.x += offset;
    at.y = (b.y + (entry.side === 'bottom' ? b.height : 0)) / n;
  } else {
    at.y += offset;
    at.x = (b.x + (entry.side === 'right' ? b.width : 0)) / n;
  }
  return at;
}
/**
 * 固定位置を保ち、未配置・境界外の出入り口だけを同方向へ再配置する。変更は成功時のみ反映する。
 * @param plan 間取り
 * @returns なし
 * @throws 配置不能
 */
export function refreshPlanEntrances(plan: Floorplan): void {
  if (!plan.site.length) {
    for (const entry of plan.entrances) {
      if (entry.x !== null || entry.y !== null) {
        throw unavailable(entry);
      }
    }
    return;
  }
  const result = structuredClone(plan.entrances);
  for (const side of ['top', 'bottom', 'left', 'right'] as const) {
    const group: PlanEntrance[] = [];
    for (const entry of result) {
      if (entry.side === side) {
        group.push(entry);
      }
    }
    group.sort(compareOrder);
    const choices = candidates(plan, side);
    const fixed = new Set<string>();
    for (const entry of group) {
      if (onBoundary(entry, choices)) {
        fixed.add(entry.id);
      }
    }
    let lower = -Infinity;
    for (let i = 0; i < group.length; i++) {
      const entry = group[i];
      if (fixed.has(entry.id)) {
        if (tangent(entry) <= lower) {
          throw unavailable(entry);
        }
        lower = tangent(entry);
        continue;
      }
      let upper = Infinity;
      let required = group.length - i - 1;
      for (let j = i + 1; j < group.length; j++) {
        if (fixed.has(group[j].id)) {
          upper = tangent(group[j]);
          required = j - i - 1;
          break;
        }
      }
      const slots = new Set<number>();
      for (const at of choices) {
        const t = tangent({ ...at, side });
        if (t > lower && t < upper) {
          slots.add(t);
        }
      }
      const ordered = [...slots].sort(compareNumber);
      const limit = ordered.length - required;
      if (limit <= 0) {
        throw unavailable(entry);
      }
      const target =
        entry.x === null || entry.y === null ? center(plan, entry, i, group.length) : { x: entry.x, y: entry.y };
      let best: Cell | undefined;
      let distance = Infinity;
      const allowed = new Set(ordered.slice(0, limit));
      for (const at of choices) {
        if (allowed.has(tangent({ ...at, side }))) {
          const d = (at.x - target.x) ** 2 + (at.y - target.y) ** 2;
          if (d < distance) {
            best = at;
            distance = d;
          }
        }
      }
      if (!best) {
        throw unavailable(entry);
      }
      entry.x = best.x;
      entry.y = best.y;
      lower = tangent(entry);
    }
  }
  plan.entrances = result;
}
/**
 * 順序番号で整列する。
 * @param a 左
 * @param b 右
 * @returns 比較結果
 */
function compareOrder(a: PlanEntrance, b: PlanEntrance): number {
  return a.order - b.order;
}
/**
 * 数値を昇順に整列する。
 * @param a 左
 * @param b 右
 * @returns 比較結果
 */
function compareNumber(a: number, b: number): number {
  return a - b;
}
/**
 * 現在のマップの番号・方向・並びを取得し、中央付近へ配置する。
 * @param plan 間取り
 * @param facility マップ施設
 * @returns 新しい出入り口一覧
 */
export function inheritPlanEntrances(plan: Floorplan, facility: Facility): PlanEntrance[] {
  const entries: PlanEntrance[] = [];
  for (let index = 0; index < facility.entrances.length; index++) {
    const source = facility.entrances[index];
    let order = 0;
    for (let other = 0; other < facility.entrances.length; other++) {
      const e = facility.entrances[other];
      if (
        e.side === source.side &&
        (tangent(e) < tangent(source) || (tangent(e) === tangent(source) && other < index))
      ) {
        order++;
      }
    }
    entries.push({
      id: `${facility.id}:entrance:${index + 1}`,
      number: (index + 1) as PlanEntrance['number'],
      side: source.side,
      order,
      x: null,
      y: null,
    });
  }
  const candidate = { ...plan, entrances: entries };
  refreshPlanEntrances(candidate);
  return candidate.entrances;
}
/**
 * 同方向・同じ並び順の範囲内で半刻みへドラッグ移動する。
 * @param plan 間取り
 * @param id 出入り口ID
 * @param target m単位位置
 * @returns なし
 */
export function movePlanEntrance(plan: Floorplan, id: string, target: Cell): void {
  const entry = plan.entrances.find(
    /**
     * 対象IDを照合する。
     * @param value 出入り口
     * @returns 一致か
     */
    value => value.id === id,
  );
  if (!entry) {
    throw new Error('出入り口が見つかりません。');
  }
  let lower = -Infinity;
  let upper = Infinity;
  for (const other of plan.entrances) {
    if (other.id !== id && other.side === entry.side && other.x !== null && other.y !== null) {
      if (other.order < entry.order) {
        lower = Math.max(lower, tangent(other));
      } else {
        upper = Math.min(upper, tangent(other));
      }
    }
  }
  let best: Cell | undefined;
  let distance = Infinity;
  for (const at of candidates(plan, entry.side)) {
    if (tangent({ ...at, side: entry.side }) > lower && tangent({ ...at, side: entry.side }) < upper) {
      const d = (at.x - target.x) ** 2 + (at.y - target.y) ** 2;
      if (d < distance) {
        best = at;
        distance = d;
      }
    }
  }
  if (!best) {
    throw unavailable(entry);
  }
  entry.x = best.x;
  entry.y = best.y;
}
/**
 * 保存データの番号・方向・位置と並び順を検証する。
 * @param plan 間取り
 * @returns なし
 * @throws 不正データ
 */
export function validatePlanEntrances(plan: Floorplan): void {
  const ids = new Set<string>();
  const numbers = new Set<number>();
  if (plan.entrances.length > 4) {
    throw new Error('出入り口は最大4つです。');
  }
  for (const entry of plan.entrances) {
    if (
      !entry.id ||
      ids.has(entry.id) ||
      numbers.has(entry.number) ||
      !Number.isInteger(entry.number) ||
      entry.number < 1 ||
      entry.number > 4 ||
      !Number.isInteger(entry.order) ||
      entry.order < 0 ||
      entry.order > 3 ||
      !['top', 'bottom', 'left', 'right'].includes(entry.side)
    ) {
      throw new Error('出入り口の識別情報が不正です。');
    }
    ids.add(entry.id);
    numbers.add(entry.number);
    for (const other of plan.entrances) {
      if (other.id !== entry.id && other.side === entry.side && other.order === entry.order) {
        throw new Error('出入り口の並び順が不正です。');
      }
    }
    if (entry.x === null && entry.y === null && !plan.site.length) {
      continue;
    }
    if (
      entry.x === null ||
      entry.y === null ||
      !Number.isFinite(entry.x) ||
      !Number.isFinite(entry.y) ||
      !Number.isInteger(entry.x * plan.division * 2) ||
      !Number.isInteger(entry.y * plan.division * 2)
    ) {
      throw new Error('出入り口位置の刻みが不正です。');
    }
    if (!onBoundary(entry, candidates(plan, entry.side))) {
      throw new Error('出入り口が指定方向の敷地境界にありません。');
    }
    for (const other of plan.entrances) {
      if (
        other.id !== entry.id &&
        other.side === entry.side &&
        (other.order === entry.order ||
          (other.x !== null &&
            other.y !== null &&
            Math.sign(tangent(other) - tangent(entry)) !== Math.sign(other.order - entry.order)))
      ) {
        throw new Error('出入り口の並び順が不正です。');
      }
    }
  }
}
