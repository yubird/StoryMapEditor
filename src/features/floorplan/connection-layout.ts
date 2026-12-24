import { fixturesBlockCells } from './fixture-collision.ts';
import { shapeMembership } from '../canvas/shape-index.ts';
import type { Cell, CellKey } from '../../models/map.ts';
import type { Floorplan, LevelConnection, PlanWall } from './model.ts';
import { cell, key, point, position } from '../../utils/grid.ts';
import { floorAt, emptyFloor, connectionLevels, allFloors, floorNumber, MAX_FLOOR } from './floors.ts';
import { objectCells } from '../placed-assets/objects.ts';

/**
 * 接続の向きの単位ベクトル。
 * @param c 接続
 * @returns 向き
 */
export function layoutVector(c: LevelConnection): Cell {
  return {
    x: c.direction === 'left' ? -1 : c.direction === 'right' ? 1 : 0,
    y: c.direction === 'top' ? -1 : c.direction === 'bottom' ? 1 : 0,
  };
}
/**
 * 新形式の実寸外形を返す。
 * @param c 接続
 * @param landing 出口の正方形か
 * @returns メートル単位の矩形
 */
export function layoutBounds(c: LevelConnection, landing = false) {
  const d = layoutVector(c);
  const length = c.kind === 'ladder' ? c.width : (c.length ?? (c.stairKind === 'standard' ? 3 : 2));
  const p = landing && c.kind === 'stairs' ? { x: c.origin.x + d.x * length, y: c.origin.y + d.y * length } : c.origin;
  const l = landing ? c.width : length;
  return {
    x: p.x + (d.x < 0 ? -l : 0),
    y: p.y + (d.y < 0 ? -l : 0),
    width: d.x ? l : c.width,
    height: d.y ? l : c.width,
  };
}
/**
 * 新形式の本体または出口を分割セルに展開する。
 * @param c 接続
 * @param n 分割数
 * @param landing 出口か
 * @returns セル
 */
export function layoutCells(c: LevelConnection, n: number, landing = false): CellKey[] {
  const b = layoutBounds(c, landing);
  const result: CellKey[] = [];
  for (let y = Math.round(b.y * n); y < Math.round((b.y + b.height) * n); y++) {
    for (let x = Math.round(b.x * n); x < Math.round((b.x + b.width) * n); x++) {
      result.push(key(x, y));
    }
  }
  return result;
}
/**
 * 新形式の幅・原点・階層を検証する。
 * @param c 接続
 * @param n 分割数
 * @returns 整合するか
 */
export function validLayout(c: LevelConnection, n: number): boolean {
  return (
    (c.length === undefined ||
      (c.kind === 'stairs' &&
        Number.isFinite(c.length) &&
        c.length >= 2 &&
        c.length <= 3 &&
        Number.isInteger(c.length * n))) &&
    ['stairs', 'ladder'].includes(c.kind) &&
    ['standard', 'steep'].includes(c.stairKind) &&
    ['top', 'bottom', 'left', 'right'].includes(c.direction) &&
    Number.isFinite(c.width) &&
    c.width >= 1 / n &&
    c.width <= (c.kind === 'ladder' ? 1 : 2) &&
    Number.isInteger(c.width * n) &&
    Number.isInteger(c.origin.x * n) &&
    Number.isInteger(c.origin.y * n) &&
    Number.isInteger(c.sourceLevel) &&
    Number.isInteger(c.target) &&
    c.sourceLevel >= 0 &&
    c.target >= 0 &&
    c.sourceLevel <= MAX_FLOOR &&
    c.target <= MAX_FLOOR &&
    Math.abs(c.sourceLevel - c.target) === 1
  );
}
/**
 * 親壁の面に沿う梯子か検証する。
 * @param plan 設置階
 * @param c 梯子
 * @returns 取り付け可能か
 */
export function attachedLadder(plan: Floorplan, c: LevelConnection): boolean {
  const wall = plan.walls.find(
    /**
     * 親を探す。
     * @param w 壁
     * @returns 親か
     */
    w => w.id === c.parentWallId,
  );
  if (!wall || wall.kind !== 'wall') {
    return false;
  }
  const a = position(wall.start, plan.division);
  const b = position(wall.end, plan.division);
  const x = c.origin.x * plan.division;
  const y = c.origin.y * plan.division;
  const width = c.width * plan.division;
  const d = layoutVector(c);
  return d.x !== 0
    ? a.x === b.x && x === a.x && y >= Math.min(a.y, b.y) && y + width <= Math.max(a.y, b.y)
    : a.y === b.y && y === a.y && x >= Math.min(a.x, b.x) && x + width <= Math.max(a.x, b.x);
}
/**
 * セル範囲を横断する壁・建具・配置物を検出する。境界壁は許可する。
 * @param plan 階
 * @param cells 占有範囲
 * @param allowBoundaryWindows 階段の外周窓を許すか
 * @returns 衝突か
 */
export function layoutBlocked(plan: Floorplan, cells: CellKey[], allowBoundaryWindows = false): boolean {
  const set = new Set(cells);
  const n = plan.division;
  for (const wall of plan.walls) {
    const a = position(wall.start, n);
    const b = position(wall.end, n);
    if (a.y === b.y) {
      for (let x = Math.min(a.x, b.x); x < Math.max(a.x, b.x); x++) {
        if (set.has(key(x, a.y)) && set.has(key(x, a.y - 1))) {
          return true;
        }
      }
    } else {
      for (let y = Math.min(a.y, b.y); y < Math.max(a.y, b.y); y++) {
        if (set.has(key(a.x, y)) && set.has(key(a.x - 1, y))) {
          return true;
        }
      }
    }
  }
  for (const item of plan.objects) {
    for (const at of objectCells(item, n)) {
      if (set.has(at)) {
        return true;
      }
    }
  }
  for (const station of plan.stations) {
    const o = position(station.origin, n);
    for (const value of station.cells) {
      const p = cell(value);
      if (set.has(key(o.x + p.x, o.y + p.y))) {
        return true;
      }
    }
  }
  if (fixturesBlockCells(plan, set, allowBoundaryWindows)) {
    return true;
  }
  return false;
}
/**
 * 接続の階ごとの使用範囲。本体は地下では出口の正方形だけ。
 * @param c 接続
 * @param level 階番号
 * @param n 分割数
 * @returns 使用セル
 */
export function layoutLevelCells(c: LevelConnection, level: number, n: number): CellKey[] {
  return level === 0 && c.target === 0
    ? layoutCells(c, n, true)
    : [...new Set([...layoutCells(c, n), ...(level === c.target ? layoutCells(c, n, true) : [])])];
}
/**
 * 新形式接続の配置を判定する。
 * @param root 1階
 * @param c 接続
 * @returns 設置可能か
 */
export function canInstallLayout(root: Floorplan, c: LevelConnection): boolean {
  const n = root.division;
  const source = floorAt(root, c.sourceLevel);
  if (!source || !validLayout(c, n) || (c.kind === 'ladder' && !attachedLadder(source, c))) {
    return false;
  }
  const site = new Set(root.site);
  const body = layoutCells(c, n);
  const landing = layoutCells(c, n, true);
  for (const at of [...body, ...landing]) {
    if (!site.has(at)) {
      return false;
    }
  }
  for (const at of body) {
    if (!source.floors[at] || source.floors[at] === 'hole') {
      return false;
    }
  }
  for (const level of connectionLevels(c)) {
    const plan = floorAt(root, level);
    const cells = layoutLevelCells(c, level, n);
    if (plan) {
      if (layoutBlocked(plan, cells, c.kind === 'stairs')) {
        return false;
      }
      const own = new Set(plan.site);
      for (const at of cells) {
        if ((level !== 0 && !own.has(at)) || plan.floors[at] === 'hole') {
          return false;
        }
      }
    }
    for (const old of root.connections ?? []) {
      if (connectionLevels(old).includes(level)) {
        const occupied = layoutLevelCells(old, level, n);
        for (const at of cells) {
          if (occupied.includes(at)) {
            return false;
          }
        }
      }
    }
  }
  return true;
}
/**
 * 梯子の接地辺に対応する壁を作る。
 * @param c 梯子
 * @param n 分割数
 * @param id ID
 * @returns 壁
 */
export function ladderWall(c: LevelConnection, n: number, id: string): PlanWall {
  const d = layoutVector(c);
  return {
    id,
    kind: 'wall',
    start: point(c.origin.x * n, c.origin.y * n, n),
    end: point((c.origin.x + (d.y ? c.width : 0)) * n, (c.origin.y + (d.x ? c.width : 0)) * n, n),
  };
}
/**
 * 新形式の接続を設置し、接続先に必要な初期構造だけ作る。
 * @param root 1階
 * @param c 接続
 * @returns なし
 */
export function installLayout(root: Floorplan, c: LevelConnection): void {
  if (!canInstallLayout(root, c)) {
    throw new Error('床材・敷地・壁への取り付け・他の接続や建具との重なりを確認してください。');
  }
  let target = floorAt(root, c.target);
  if (!target) {
    target = emptyFloor(root, c.target);
    if (c.target === 0) {
      root.basement = target;
    } else {
      root.upperFloors ??= [];
      root.upperFloors.push(target);
    }
  }
  const saved = structuredClone(c);
  const n = root.division;
  const body = layoutCells(c, n);
  const landing = layoutCells(c, n, true);
  const higher = floorAt(root, Math.max(c.sourceLevel, c.target))!;
  saved.previousFloors = {};
  delete saved.generatedWallId;
  for (const at of body) {
    const floor = higher.floors[at];
    if (floor && floor !== 'hole') {
      saved.previousFloors[at] = floor;
    }
    if (higher.level !== '地下1階') {
      higher.floors[at] = 'hole';
    }
  }
  if (c.target === 0) {
    target.site = [...new Set([...target.site, ...landing])];
  } else if (c.kind === 'stairs') {
    for (const at of landing) {
      if (!target.floors[at]) {
        target.floors[at] = 'wood';
      }
    }
  } else {
    const id = crypto.randomUUID();
    const wall = ladderWall(c, n, id);
    if (
      !target.walls.some(
        /**
         * 同じ接地辺を含む壁を再利用する。
         * @param w 壁
         * @returns 取り付け可能か
         */
        w => attachedLadder(target, { ...c, parentWallId: w.id }),
      )
    ) {
      target.walls.push(wall);
      saved.generatedWallId = id;
    }
  }
  root.connections ??= [];
  root.connections.push(saved);
}
/**
 * 新形式の接続を撤去して上側の床だけ復元する。生成した踊り場・掘削は残す。
 * @param root 1階
 * @param c 接続
 * @returns なし
 */
export function removeLayout(root: Floorplan, c: LevelConnection): void {
  const higher = floorAt(root, Math.max(c.sourceLevel, c.target));
  if (higher) {
    for (const at of layoutCells(c, root.division)) {
      if (higher.floors[at] === 'hole') {
        delete higher.floors[at];
        if (c.previousFloors[at]) {
          higher.floors[at] = c.previousFloors[at];
        }
      }
    }
  }
  const target = floorAt(root, c.target);
  if (target && c.generatedWallId) {
    const expected = ladderWall(c, root.division, c.generatedWallId);
    target.walls = target.walls.filter(
      /**
       * 未編集で他要素に使われていない自動壁だけ撤去する。
       * @param wall 壁
       * @returns 残すか
       */
      wall =>
        wall.id !== c.generatedWallId ||
        JSON.stringify(wall) !== JSON.stringify(expected) ||
        target.fixtures.some(
          /**
           * 建具の使用を調べる。
           * @param f 建具
           * @returns 使用中か
           */
          f => f.parentId === wall.id,
        ) ||
        (root.connections ?? []).some(
          /**
           * 他梯子の使用を調べる。
           * @param other 接続
           * @returns 使用中か
           */
          other => other.id !== c.id && other.parentWallId === wall.id,
        ),
    );
  }
  root.connections = (root.connections ?? []).filter(
    /**
     * 対象を除く。
     * @param item 接続
     * @returns 残すか
     */
    item => item.id !== c.id,
  );
}
/**
 * 新形式接続の保存後の整合性を検証する。
 * @param root 1階
 * @param only 指定時は影響する接続だけ検証し、未変更床の全走査を省く
 * @returns なし
 */
export function validateLayouts(root: Floorplan, only?: ReadonlySet<string>): void {
  const holes = new Map<number, Set<CellKey>>();
  for (const c of root.connections ?? []) {
    if (only && !only.has(c.id)) {
      continue;
    }
    if (!validLayout(c, root.division) || !floorAt(root, c.sourceLevel) || !floorAt(root, c.target)) {
      throw new Error('階層接続が不正です。');
    }
    const body = new Set(layoutCells(c, root.division));
    for (const at of Object.keys(c.previousFloors)) {
      if (!body.has(at as CellKey)) {
        throw new Error('退避した床材が範囲外です。');
      }
    }
    const source = floorAt(root, c.sourceLevel)!;
    for (const at of layoutCells(c, root.division)) {
      if (c.sourceLevel < c.target && (!source.floors[at] || source.floors[at] === 'hole')) {
        throw new Error('階段・梯子の接地面に床材が必要です。');
      }
    }
    if (c.kind === 'stairs' && c.target > 0) {
      for (const at of layoutCells(c, root.division, true)) {
        if (!floorAt(root, c.target)!.floors[at] || floorAt(root, c.target)!.floors[at] === 'hole') {
          throw new Error('階段の出口に床材が必要です。');
        }
      }
    }
    if (c.kind === 'ladder' && !attachedLadder(source, c)) {
      throw new Error('梯子の取り付け壁がありません。');
    }
    for (const level of connectionLevels(c)) {
      const plan = floorAt(root, level)!;
      const site = shapeMembership(plan.site);
      const cells = layoutLevelCells(c, level, root.division);
      if (layoutBlocked(plan, cells, c.kind === 'stairs')) {
        throw new Error('階層接続が壁・建具・配置物と重なっています。');
      }
      for (const at of cells) {
        if (!site.has(at)) {
          throw new Error(level === 0 ? '地下出口が不正です。' : '階層接続が敷地外です。');
        }
      }
      for (const other of root.connections ?? []) {
        if (other.id === c.id || !connectionLevels(other).includes(level)) {
          continue;
        }
        const taken = new Set(layoutLevelCells(other, level, root.division));
        for (const at of cells) {
          if (taken.has(at)) {
            throw new Error('階層接続同士が重なっています。');
          }
        }
      }
    }
    const high = Math.max(c.sourceLevel, c.target);
    const set = holes.get(high) ?? new Set<CellKey>();
    for (const at of layoutCells(c, root.division)) {
      if (floorAt(root, high)!.floors[at] !== 'hole') {
        throw new Error('階層接続の穴が不正です。');
      }
      set.add(at);
    }
    holes.set(high, set);
  }
  if (only) {
    return;
  }
  for (const plan of allFloors(root)) {
    for (const [at, value] of Object.entries(plan.floors)) {
      if (value === 'hole' && !holes.get(floorNumber(plan))?.has(at as CellKey)) {
        throw new Error('接続のない穴があります。');
      }
    }
  }
}

/**
 * 親壁の変更で梯子を壁沿いに追従させ、親を失った梯子を撤去する。
 * @param root 編集後
 * @param before 編集前
 * @returns なし
 */
export function syncWallLadders(root: Floorplan, before: Floorplan): void {
  for (const c of [...(root.connections ?? [])]) {
    if (c.kind !== 'ladder') {
      continue;
    }
    const source = floorAt(root, c.sourceLevel)!;
    const old = floorAt(before, c.sourceLevel);
    const wall = source.walls.find(
      /**
       * 現在の親壁。
       * @param w 壁
       * @returns 親か
       */
      w => w.id === c.parentWallId,
    );
    const previous = old?.walls.find(
      /**
       * 旧親壁。
       * @param w 壁
       * @returns 親か
       */
      w => w.id === c.parentWallId,
    );
    if (!wall) {
      removeLayout(root, c);
      continue;
    }
    if (previous) {
      const a = position(wall.start, root.division);
      const b = position(previous.start, root.division);
      const e = position(wall.end, root.division);
      const f = position(previous.end, root.division);
      if (a.x - b.x === e.x - f.x && a.y - b.y === e.y - f.y && (a.x !== b.x || a.y !== b.y)) {
        const oldConnection = before.connections?.find(
          /**
           * 編集開始時の接続を探す。
           * @param item 接続
           * @returns 同じ接続か
           */
          item => item.id === c.id,
        );
        const origin = {
          x: (oldConnection ?? c).origin.x + (a.x - b.x) / root.division,
          y: (oldConnection ?? c).origin.y + (a.y - b.y) / root.division,
        };
        if (c.origin.x === origin.x && c.origin.y === origin.y) {
          continue;
        }
        const moved = structuredClone(c);
        removeLayout(root, c);
        moved.origin = origin;
        installLayout(root, moved);
        continue;
      }
    }
    if (!attachedLadder(source, c)) {
      removeLayout(root, c);
    }
  }
}
