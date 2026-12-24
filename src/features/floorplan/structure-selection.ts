import type { Cell, CellKey } from '../../models/map.ts';
import type { Floorplan } from './model.ts';
import { allFloors, floorNumber } from './floors.ts';
import { cell, key, position } from '../../utils/grid.ts';
import { objectCells } from '../placed-assets/objects.ts';
import { pillarBounds, pillarCells } from './pillars.ts';
import { layoutLevelCells } from './connection-layout.ts';
import { structureEnclosure } from './rooms.ts';

export interface StructureSelection {
  levels: Record<
    number,
    {
      floors: CellKey[];
      walls: string[];
      objects: string[];
      pillars: string[];
      rooms: string[];
      labels: string[];
      site: CellKey[];
    }
  >;
  connections: string[];
  count: number;
}

/**
 * つながった実体がある階を低い順に返す。
 * @param selection 探索範囲
 * @returns 階番号の一覧
 */
export function structureLevels(selection: StructureSelection): number[] {
  const levels: number[] = [];
  for (const [level, part] of Object.entries(selection.levels)) {
    if (part.floors.length || part.walls.length || part.pillars.length || part.site.length) {
      levels.push(Number(level));
    }
  }
  return levels;
}

type StructureGraph = Map<string, Set<string>>;

/**
 * 塀を除く各階の構造と階段・梯子の接続関係を図面から作る。
 * @param root 間取りの1階
 * @returns 無向グラフ
 */
export function structureGraph(root: Floorplan): StructureGraph {
  const graph = new Map<string, Set<string>>();
  const n = root.division;
  /**
   * グラフの節点を追加する。
   * @param id 識別子
   * @returns なし
   */
  function node(id: string): void {
    if (!graph.has(id)) {
      graph.set(id, new Set());
    }
  }
  /**
   * 存在する節点を双方向につなぐ。
   * @param a 識別子
   * @param b 識別子
   * @returns なし
   */
  function link(a: string, b: string): void {
    if (!graph.has(a) || !graph.has(b)) {
      return;
    }
    graph.get(a)!.add(b);
    graph.get(b)!.add(a);
  }
  /**
   * 同じ階の床・地下敷地と節点をつなぐ。
   * @param l 階
   * @param value セル
   * @param id 節点
   * @returns なし
   */
  function linkCell(l: number, value: CellKey, id: string): void {
    link(`${l}:f:${value}`, id);
    link(`${l}:s:${value}`, id);
  }
  for (const plan of allFloors(root)) {
    const l = floorNumber(plan);
    const vertices = new Map<string, string[]>();
    const roomCells = new Map<CellKey, string[]>();
    for (const value of Object.keys(plan.floors)) {
      node(`${l}:f:${value}`);
    }
    if (l === 0) {
      for (const value of plan.site) {
        node(`${l}:s:${value}`);
      }
    }
    for (const room of plan.rooms) {
      const id = `${l}:r:${room.id}`;
      node(id);
      for (const value of room.cells) {
        const ids = roomCells.get(value) ?? [];
        ids.push(id);
        roomCells.set(value, ids);
        linkCell(l, value, id);
      }
    }
    for (const value of [...(Object.keys(plan.floors) as CellKey[]), ...(l === 0 ? plan.site : [])]) {
      const p = cell(value);
      const id = graph.has(`${l}:f:${value}`) ? `${l}:f:${value}` : `${l}:s:${value}`;
      linkCell(l, value, id);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        linkCell(l, key(p.x + dx, p.y + dy), id);
      }
    }
    for (const wall of plan.walls) {
      if (wall.kind === 'fence') {
        continue;
      }
      const id = `${l}:w:${wall.id}`;
      const a = position(wall.start, n);
      const b = position(wall.end, n);
      const dx = Math.sign(b.x - a.x);
      const dy = Math.sign(b.y - a.y);
      const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      node(id);
      for (let i = 0; i <= length; i++) {
        const x = a.x + dx * i;
        const y = a.y + dy * i;
        const value = key(x, y);
        const ids = vertices.get(value) ?? [];
        for (const other of ids) {
          link(id, other);
        }
        ids.push(id);
        vertices.set(value, ids);
        if (i === length) {
          continue;
        }
        const sides = dx
          ? [key(Math.min(x, x + dx), y - 1), key(Math.min(x, x + dx), y)]
          : [key(x - 1, Math.min(y, y + dy)), key(x, Math.min(y, y + dy))];
        for (const side of sides) {
          linkCell(l, side, id);
          for (const roomId of roomCells.get(side) ?? []) {
            link(id, roomId);
          }
        }
      }
    }
  }
  for (const plan of allFloors(root)) {
    const l = floorNumber(plan);
    for (const pillar of plan.pillars ?? []) {
      const id = `${l}:p:${pillar.id}`;
      const b = pillarBounds(pillar, n);
      node(id);
      for (const value of pillarCells(pillar, n)) {
        linkCell(l, value, id);
      }
      for (const wall of plan.walls) {
        const a = position(wall.start, n);
        const end = position(wall.end, n);
        const overlaps =
          a.y === end.y
            ? a.y > b.y && a.y < b.y + b.height && Math.max(a.x, end.x) > b.x && Math.min(a.x, end.x) < b.x + b.width
            : a.x > b.x && a.x < b.x + b.width && Math.max(a.y, end.y) > b.y && Math.min(a.y, end.y) < b.y + b.height;
        if (overlaps) {
          link(id, `${l}:w:${wall.id}`);
        }
      }
    }
  }
  for (const c of root.connections ?? []) {
    const id = `c:${c.id}`;
    node(id);
    for (const l of [c.sourceLevel, c.target]) {
      const values = layoutLevelCells(c, l, n);
      for (const value of values) {
        linkCell(l, value, id);
      }
    }
    if (c.parentWallId) {
      link(id, `${c.sourceLevel}:w:${c.parentWallId}`);
    }
    if (c.generatedWallId) {
      link(id, `${c.target}:w:${c.generatedWallId}`);
    }
  }
  return graph;
}

/**
 * 指定の構造からたどれる節点を重複なく収集する。
 * @param graph 対象図面の接続関係
 * @param seeds 探索開始点
 * @returns 到達できる節点
 */
function connectedNodes(graph: StructureGraph, seeds: Iterable<string>): Set<string> {
  const reached = new Set<string>();
  for (const seed of seeds) {
    if (graph.has(seed)) {
      reached.add(seed);
    }
  }
  for (const id of reached) {
    for (const next of graph.get(id)!) {
      reached.add(next);
    }
  }
  return reached;
}

/**
 * 撤去前は1階に接続し、撤去後に構造が残ったまま切り離される階を列挙する。
 * @param before 撤去前の間取り
 * @param after 親壁の編集と開口復元を含む撤去後の間取り
 * @returns 警告する階名
 */
export function detachedLevels(before: Floorplan, after: Floorplan): Floorplan['level'][] {
  const remaining = new Set<string>();
  const removed: string[] = [];
  for (const link of after.connections ?? []) {
    remaining.add(link.id);
  }
  for (const link of before.connections ?? []) {
    if (!remaining.has(link.id)) {
      removed.push(`c:${link.id}`);
    }
  }
  if (!removed.length) {
    return [];
  }

  const previous = structureGraph(before);
  const current = structureGraph(after);
  // 登録IDや階単位の接続数では、離れた別棟にある階段を区別できない。
  const affected = connectedNodes(previous, removed);
  const ground: string[] = [];
  for (const id of affected) {
    if (id.startsWith('1:')) {
      ground.push(id);
    }
  }
  if (!ground.length) {
    return [];
  }
  const original = connectedNodes(previous, ground);
  const starts: string[] = [];
  for (const id of current.keys()) {
    if (id.startsWith('1:')) {
      starts.push(id);
    }
  }
  const reachable = connectedNodes(current, starts);
  const levels = new Set<number>();
  for (const id of original) {
    if (id.startsWith('c:') || !current.has(id) || reachable.has(id)) {
      continue;
    }
    levels.add(Number.parseInt(id, 10));
  }
  const result: Floorplan['level'][] = [];
  for (const floor of allFloors(after)) {
    if (levels.has(floorNumber(floor))) {
      result.push(floor.level);
    }
  }
  return result;
}

/**
 * 塀を除き、接続している壁・床材・階層接続を全階から認識する。
 * @param root 1階
 * @param level クリックした階
 * @param at 分割セル位置
 * @param wallId クリックした壁ID
 * @param pillarId クリックした柱ID
 * @param graph 同じ図面の接続関係
 * @returns 構造選択、構造がなければnull
 */
export function selectStructure(
  root: Floorplan,
  level: number,
  at: Cell,
  wallId?: string,
  pillarId?: string,
  graph = structureGraph(root),
): StructureSelection | null {
  const n = root.division;
  const seed = pillarId
    ? `${level}:p:${pillarId}`
    : wallId
      ? `${level}:w:${wallId}`
      : `${level}:f:${key(Math.floor(at.x), Math.floor(at.y))}`;
  const actualSeed = graph.has(seed)
    ? seed
    : level === 0 && graph.has(`${level}:s:${key(Math.floor(at.x), Math.floor(at.y))}`)
      ? `${level}:s:${key(Math.floor(at.x), Math.floor(at.y))}`
      : seed;
  if (!graph.has(actualSeed)) {
    return null;
  }
  const chosen = connectedNodes(graph, [actualSeed]);
  const selection: StructureSelection = { levels: {}, connections: [], count: 0 };
  for (const plan of allFloors(root)) {
    const l = floorNumber(plan);
    const floors = Object.keys(plan.floors).filter(
      /**
       * 選択床を取る。
       * @param value セル
       * @returns 選択中か
       */
      value => chosen.has(`${l}:f:${value}`),
    ) as CellKey[];
    const walls = plan.walls
      .filter(
        /**
         * 選択壁を取る。
         * @param wall 壁
         * @returns 選択中か
         */
        wall => chosen.has(`${l}:w:${wall.id}`),
      )
      .map(
        /**
         * IDを取る。
         * @param wall 壁
         * @returns ID
         */
        wall => wall.id,
      );
    const rooms = plan.rooms.filter(
      /**
       * 選択部屋を取る。
       * @param room 部屋
       * @returns 選択中か
       */
      room => chosen.has(`${l}:r:${room.id}`),
    );
    const area = new Set(floors);
    const wallIds = new Set(walls);
    for (const room of rooms) {
      for (const value of room.cells) {
        area.add(value);
      }
    }
    const inside = structureEnclosure(plan, wallIds);

    /**
     * 形状が選択床・選択壁に囲まれた空間に含まれるか調べる。
     * @param values セル
     * @param name 種別
     * @returns 同伴するか
     */
    function contained(values: CellKey[], name: string): boolean {
      let selected = 0;
      for (const value of values) {
        if (area.has(value) || inside(value)) {
          selected++;
        }
      }
      if (selected && selected !== values.length) {
        throw new Error(`${name}が別の構造にもまたがっています。全体を同時に扱えません。`);
      }
      return selected > 0;
    }
    const objects = plan.objects
      .filter(
        /**
         * 床上の家具と構造内の景観を同伴する。
         * @param item 設置物
         * @returns 選択するか
         */
        item => contained(objectCells(item, n), '家具・景観'),
      )
      .map(
        /**
         * IDを取る。
         * @param item 設置物
         * @returns ID
         */
        item => item.id,
      );
    const pillars = (plan.pillars ?? [])
      .filter(
        /**
         * 柱を同伴する。
         * @param item 柱
         * @returns 選択するか
         */
        item => chosen.has(`${l}:p:${item.id}`),
      )
      .map(
        /**
         * IDを取る。
         * @param item 柱
         * @returns ID
         */
        item => item.id,
      );
    const labels = (plan.labels ?? [])
      .filter(
        /**
         * 名称を同伴する。
         * @param label 名称
         * @returns 選択するか
         */
        label => contained(label.cells, '名称範囲'),
      )
      .map(
        /**
         * IDを取る。
         * @param label 名称
         * @returns ID
         */
        label => label.id,
      );
    const site =
      l === 0
        ? plan.site.filter(
            /**
             * 地下構造を取る。
             * @param value セル
             * @returns 選択中か
             */
            value => chosen.has(`${l}:s:${value}`),
          )
        : [];
    selection.levels[l] = {
      floors,
      walls,
      objects,
      pillars,
      labels,
      rooms: rooms.map(
        /**
         * IDを取る。
         * @param room 部屋
         * @returns ID
         */
        room => room.id,
      ),
      site,
    };
    selection.count +=
      floors.length + walls.length + objects.length + pillars.length + labels.length + rooms.length + site.length;
  }
  for (const c of root.connections ?? []) {
    if (chosen.has(`c:${c.id}`)) {
      selection.connections.push(c.id);
    }
  }
  selection.count += selection.connections.length;
  return selection;
}
