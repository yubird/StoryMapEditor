import { cloneDrawing } from '../../models/tile-layer.ts';
import type { Cell, CellKey, GridPoint } from '../../models/map.ts';
import type { Floorplan } from './model.ts';
import type { StructureSelection } from './structure-selection.ts';
import { allFloors, floorNumber, floorAt, unreachableUpperFloors } from './floors.ts';
import { cell, key, point, position } from '../../utils/grid.ts';
import { removeConnection, validateLevels } from './levels.ts';
import { parseFloorplan } from './persistence.ts';
import { lineInsideSite } from './site.ts';
import { crossesWall, parallelTooClose } from './walls.ts';
import { roomMatches } from './rooms.ts';
import { objectCells } from '../placed-assets/objects.ts';
import { pillarCells } from './pillars.ts';
import {
  buildingCells,
  updateBuilding,
  confirmedBuildingSelection,
  validateBuildingOverlap,
  connectsBuilding,
} from './buildings.ts';
import { selectStructure, structureLevels } from './structure-selection.ts';

/**
 * 選択構造を元に残す内容と配置する内容に分離する。
 * @param root 元1階
 * @param selection 選択内容
 * @param copy 元に残すか
 * @returns 残置と配置内容
 */
export function structureContents(
  root: Floorplan,
  selection: StructureSelection,
  copy: boolean,
): { stationary: Floorplan; moving: Floorplan } {
  const stationary = cloneDrawing(root);
  const moving = cloneDrawing(root);
  for (const s of allFloors(stationary)) {
    const l = floorNumber(s);
    const m = floorAt(moving, l)!;
    const sel = selection.levels[l];
    const floorCells = new Set(sel?.floors ?? []);
    const siteCells = new Set(sel?.site ?? []);
    m.floors = {};
    for (const value of floorCells) {
      m.floors[value] = s.floors[value];
      if (!copy) {
        delete s.floors[value];
      }
    }
    const walls = new Set(sel?.walls ?? []);
    m.walls = [];
    m.fixtures = [];
    m.objects = [];
    m.rooms = [];
    m.labels = [];
    m.pillars = [];
    m.paint = {};
    m.tracks = {};
    m.trackLines = [];
    m.stations = [];
    m.entrances = [];
    s.walls = s.walls.filter(
      /**
       * 選択壁を抽出する。
       * @param item 壁
       * @returns 残すか
       */
      item => {
        if (!walls.has(item.id)) {
          return true;
        }
        m.walls.push(cloneDrawing(item));
        return copy;
      },
    );
    s.fixtures = s.fixtures.filter(
      /**
       * 壁付属建具を抽出する。
       * @param item 建具
       * @returns 残すか
       */
      item => {
        if (!walls.has(item.parentId)) {
          return true;
        }
        m.fixtures.push(cloneDrawing(item));
        return copy;
      },
    );
    s.objects = s.objects.filter(
      /**
       * 家具・景観を抽出する。
       * @param item 設置物
       * @returns 残すか
       */
      item => {
        if (!sel?.objects.includes(item.id)) {
          return true;
        }
        m.objects.push(cloneDrawing(item));
        return copy;
      },
    );
    s.rooms = s.rooms.filter(
      /**
       * 部屋を抽出する。
       * @param item 部屋
       * @returns 残すか
       */
      item => {
        if (!sel?.rooms.includes(item.id)) {
          return true;
        }
        m.rooms.push(cloneDrawing(item));
        return copy;
      },
    );
    if (s.labels) {
      s.labels = s.labels.filter(
        /**
         * 名称を抽出する。
         * @param item 名称
         * @returns 残すか
         */
        item => {
          if (!sel?.labels.includes(item.id)) {
            return true;
          }
          m.labels!.push(cloneDrawing(item));
          return copy;
        },
      );
    }
    if (s.pillars) {
      s.pillars = s.pillars.filter(
        /**
         * 柱を抽出する。
         * @param item 柱
         * @returns 残すか
         */
        item => {
          if (!sel?.pillars.includes(item.id)) {
            return true;
          }
          m.pillars!.push(cloneDrawing(item));
          return copy;
        },
      );
    }
    if (s.lights?.length) {
      const cells = buildingCells(root, selection, l);
      for (const room of m.rooms) {
        for (const value of room.cells) {
          cells.add(value);
        }
      }
      m.lights = [];
      s.lights = s.lights.filter(
        /**
         * 同伴する光源を分離する。
         * @param light 光源
         * @returns 元の階に残すか
         */
        light => {
          if (!cells.has(key(light.cell.x, light.cell.y))) {
            return true;
          }
          m.lights!.push(structuredClone(light));
          return copy;
        },
      );
    }
    if (l === 0) {
      m.site = [...siteCells];
      if (!copy) {
        s.site = s.site.filter(
          /**
           * 選択外の掘削を残す。
           * @param value セル
           * @returns 残すか
           */
          value => !siteCells.has(value),
        );
      }
    }
  }
  moving.connections = [];
  stationary.connections = (stationary.connections ?? []).filter(
    /**
     * 階層接続を抽出する。
     * @param item 接続
     * @returns 残すか
     */
    item => {
      if (!selection.connections.includes(item.id)) {
        return true;
      }
      moving.connections!.push(cloneDrawing(item));
      return copy;
    },
  );
  return { stationary, moving };
}
/**
 * 構造を全階一括で移動またはコピーする。
 * @param root 1階
 * @param selection 選択構造
 * @param delta 分割座標の移動量
 * @param copy コピーか
 * @param preview 検証を省いたプレビューだけか
 * @returns 配置結果またはプレビュー
 */
export function placeStructure(
  root: Floorplan,
  selection: StructureSelection,
  delta: Cell,
  copy: boolean,
  preview = false,
): Floorplan {
  for (const building of root.buildings ?? []) {
    if (connectsBuilding(selection, building)) {
      confirmedBuildingSelection(building);
    }
  }
  if (!Number.isInteger(delta.x) || !Number.isInteger(delta.y)) {
    throw new Error('構造は分割セル刻みで移動してください。');
  }
  const contents = structureContents(root, selection, copy);
  const stationary = contents.stationary;
  const n = root.division;
  const ids = new Map<string, string>();
  const moving = contents.moving;
  /**
   * コピー用IDを割り当てる。
   * @param id 元ID
   * @returns 新IDまたは元ID
   */
  function remap(id: string): string {
    if (!copy) {
      return id;
    }
    if (!ids.has(id)) {
      ids.set(id, crypto.randomUUID());
    }
    return ids.get(id)!;
  }
  /**
   * セルを平行移動する。
   * @param value セル
   * @returns 移動先
   */
  function shifted(value: CellKey): CellKey {
    const p = cell(value);
    return key(p.x + delta.x, p.y + delta.y);
  }
  /**
   * 保存座標を平行移動する。
   * @param value 保存座標
   * @returns 移動先
   */
  function shiftedPoint(value: GridPoint): GridPoint {
    const p = position(value, n);
    return point(p.x + delta.x, p.y + delta.y, n);
  }
  for (const m of allFloors(moving)) {
    m.floors = Object.fromEntries(
      Object.entries(m.floors).map(
        /**
         * 床を移す。
         * @param entry セルと素材
         * @returns 移動床
         */
        ([value, material]) => [shifted(value as CellKey), material],
      ),
    );
    if (floorNumber(m) === 0) {
      m.site = m.site.map(shifted);
    }
    for (const light of m.lights ?? []) {
      light.id = remap(light.id);
      light.cell = { x: light.cell.x + delta.x, y: light.cell.y + delta.y };
      if (light.capCenter) {
        light.capCenter = { x: light.capCenter.x + delta.x, y: light.capCenter.y + delta.y };
      }
    }
    for (const wall of m.walls) {
      wall.id = remap(wall.id);
      wall.start = shiftedPoint(wall.start);
      wall.end = shiftedPoint(wall.end);
    }
    for (const fixture of m.fixtures) {
      fixture.id = remap(fixture.id);
      fixture.parentId = remap(fixture.parentId);
    }
    for (const item of m.objects) {
      item.id = remap(item.id);
      item.origin = shiftedPoint(item.origin);
    }
    for (const pillar of m.pillars ?? []) {
      pillar.id = remap(pillar.id);
      pillar.origin = shiftedPoint(pillar.origin);
    }
    for (const room of m.rooms) {
      room.id = remap(room.id);
      room.cells = room.cells.map(shifted);
      if (room.label) {
        room.label = shiftedPoint(room.label);
      }
    }
    for (const label of m.labels ?? []) {
      label.id = remap(label.id);
      label.cells = label.cells.map(shifted);
      label.label = shiftedPoint(label.label);
    }
  }
  for (const c of moving.connections ?? []) {
    c.id = remap(c.id);
    if (c.parentWallId) {
      c.parentWallId = remap(c.parentWallId);
    }
    if (c.generatedWallId) {
      c.generatedWallId = remap(c.generatedWallId);
    }
    c.origin = { x: c.origin.x + delta.x / n, y: c.origin.y + delta.y / n };
    c.previousFloors = Object.fromEntries(
      Object.entries(c.previousFloors).map(
        /**
         * 退避床を移す。
         * @param entry セルと素材
         * @returns 移動床
         */
        ([value, material]) => [shifted(value as CellKey), material],
      ),
    );
  }
  if (preview) {
    return moving;
  }
  const rootSite = new Set(root.site);
  for (const m of allFloors(moving)) {
    const l = floorNumber(m);
    const s = floorAt(stationary, l)!;
    const footprint = new Set<CellKey>([
      ...(Object.keys(m.floors) as CellKey[]),
      ...m.rooms.flatMap(
        /**
         * 部屋範囲を取る。
         * @param room 部屋
         * @returns セル
         */
        room => room.cells,
      ),
    ]);
    if (l === 0) {
      for (const value of m.site) {
        if (!rootSite.has(value)) {
          throw new Error('地下構造が敷地外に出ます。');
        }
      }
      s.site = [...new Set([...s.site, ...m.site])];
    }
    const site = new Set(s.site);
    for (const wall of m.walls) {
      if (!lineInsideSite(wall, n, site)) {
        throw new Error('構造の壁が敷地外に出ます。');
      }
      if (crossesWall(wall, s.walls, n) || parallelTooClose(wall, s.walls, n)) {
        throw new Error('移動先の壁・塀と重なります。');
      }
      const a = position(wall.start, n);
      const b = position(wall.end, n);
      const dx = Math.sign(b.x - a.x);
      const dy = Math.sign(b.y - a.y);
      const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      for (let i = 0; i < length; i++) {
        const x = a.x + dx * i;
        const y = a.y + dy * i;
        for (const value of dx
          ? [key(Math.min(x, x + dx), y - 1), key(Math.min(x, x + dx), y)]
          : [key(x - 1, Math.min(y, y + dy)), key(x, Math.min(y, y + dy))]) {
          if (site.has(value)) {
            footprint.add(value);
          }
        }
      }
    }
    for (const value of Object.keys(m.floors) as CellKey[]) {
      if (!site.has(value)) {
        throw new Error('構造の床材が敷地外に出ます。');
      }
      if (s.floors[value]) {
        throw new Error('移動先に床材があります。');
      }
    }
    const floorCells = new Set(Object.keys(m.floors));
    for (const wall of s.walls) {
      const a = position(wall.start, n);
      const b = position(wall.end, n);
      const dx = Math.sign(b.x - a.x);
      const dy = Math.sign(b.y - a.y);
      const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      for (let i = 0; i < length; i++) {
        const x = a.x + dx * i;
        const y = a.y + dy * i;
        const left = dx ? key(Math.min(x, x + dx), y - 1) : key(x - 1, Math.min(y, y + dy));
        const right = dx ? key(Math.min(x, x + dx), y) : key(x, Math.min(y, y + dy));
        if (floorCells.has(left) && floorCells.has(right)) {
          throw new Error('移動先の構造内部に既存の壁があります。');
        }
      }
    }
    for (const item of m.objects) {
      for (const value of objectCells(item, n)) {
        footprint.add(value);
      }
    }
    for (const pillar of m.pillars ?? []) {
      for (const value of pillarCells(pillar, n)) {
        footprint.add(value);
      }
    }
    for (const value of footprint) {
      delete s.paint[value];
      if (s.stairs) {
        delete s.stairs[value];
      }
    }
    if (m.lights?.length) {
      (s.lights ??= []).push(...m.lights);
    }
    Object.assign(s.floors, m.floors);
    s.walls.push(...m.walls);
    s.fixtures.push(...m.fixtures);
    s.objects.push(...m.objects);
    s.rooms.push(...m.rooms);
    if (m.labels?.length) {
      s.labels = [...(s.labels ?? []), ...m.labels];
    }
    if (m.pillars?.length) {
      s.pillars = [...(s.pillars ?? []), ...m.pillars];
    }
  }
  stationary.connections!.push(...(moving.connections ?? []));
  const placed: StructureSelection = { levels: {}, connections: [], count: 0 };
  const excluded = new Set<string>();
  for (const plan of allFloors(moving)) {
    placed.levels[floorNumber(plan)] = {
      floors: Object.keys(plan.floors) as CellKey[],
      walls: plan.walls.map(
        /**
         * 配置壁IDを取る。
         * @param item 壁
         * @returns ID
         */
        item => item.id,
      ),
      pillars: (plan.pillars ?? []).map(
        /**
         * 配置柱IDを取る。
         * @param item 柱
         * @returns ID
         */
        item => item.id,
      ),
      objects: [],
      rooms: [],
      labels: [],
      site: floorNumber(plan) === 0 ? plan.site : [],
    };
  }
  if (!copy) {
    for (const building of root.buildings ?? []) {
      if (connectsBuilding(selection, building)) {
        excluded.add(building.id);
      }
    }
  }
  validateBuildingOverlap(stationary, placed, excluded);

  for (const building of root.buildings ?? []) {
    if (connectsBuilding(selection, building)) {
      const target = structuredClone(building);
      target.anchor = { x: target.anchor.x + delta.x, y: target.anchor.y + delta.y };
      target.label = { x: target.label.x + delta.x, y: target.label.y + delta.y };
      if (target.anchorWallId) {
        target.anchorWallId = remap(target.anchorWallId);
      }
      if (copy) {
        target.id = crypto.randomUUID();
        target.name = target.name.slice(0, 294) + '（コピー）';
        stationary.buildings ??= [];
        stationary.buildings.push(target);
      } else {
        const index = stationary.buildings!.findIndex(
          /**
           * 元登録を探す。
           * @param item 建物
           * @returns 同じ登録か
           */
          item => item.id === target.id,
        );
        stationary.buildings![index] = target;
      }
      const detected = selectStructure(stationary, 1, target.anchor, target.anchorWallId);
      if (!detected) {
        throw new Error('移動先で建物範囲を確定できません。');
      }
      validateBuildingOverlap(stationary, detected, new Set([target.id]));
      target.selection = detected;
      target.needsReview = false;
    }
  }
  validateStructure(root, stationary);
  return stationary;
}
/**
 * 構造編集後の全階・残置部屋・保存形式を確認する。
 * @param before 編集前
 * @param after 編集後
 * @returns なし
 */
function validateStructure(before: Floorplan, after: Floorplan): void {
  for (const old of allFloors(before)) {
    const plan = floorAt(after, floorNumber(old));
    if (!plan) {
      continue;
    }
    for (const room of plan.rooms) {
      const previous = old.rooms.find(
        /**
         * 元部屋を探す。
         * @param item 部屋
         * @returns 同じIDか
         */
        item => item.id === room.id,
      );
      if (previous && roomMatches(old, previous) && !roomMatches(plan, room)) {
        throw new Error('構造の編集で部屋の境界が成立しなくなります。');
      }
    }
  }
  validateLevels(after);
  parseFloorplan(after);
}
/**
 * 選択した構造を全階から削除する。
 * @param root 元1階
 * @param selection 選択構造
 * @returns 削除した1階
 */
export function deleteStructure(root: Floorplan, selection: StructureSelection): Floorplan {
  for (const building of root.buildings ?? []) {
    if (connectsBuilding(selection, building)) {
      confirmedBuildingSelection(building);
    }
  }
  const { stationary } = structureContents(root, selection, false);
  const unreachable = unreachableUpperFloors(stationary);
  if (stationary.buildings) {
    stationary.buildings = stationary.buildings.filter(
      /**
       * 削除対象の建物登録を外す。
       * @param building 建物
       * @returns 残すか
       */
      building => !connectsBuilding(selection, building),
    );
  }
  if (stationary.upperFloors) {
    stationary.upperFloors = stationary.upperFloors.filter(
      /**
       * 空で到達不能になった階を片付ける。
       * @param plan 階
       * @returns 残すか
       */
      plan => {
        if (!unreachable.includes(floorNumber(plan))) {
          return true;
        }
        if (
          Object.keys(plan.floors).length ||
          plan.walls.length ||
          plan.objects.length ||
          plan.rooms.length ||
          (plan.labels?.length ?? 0) ||
          (plan.pillars?.length ?? 0)
        ) {
          return true;
        }
        return false;
      },
    );
  }
  if (
    stationary.basement &&
    !(stationary.connections ?? []).some(
      /**
       * 地下接続が残るか確認する。
       * @param c 接続
       * @returns 地下に接続するか
       */
      c => c.sourceLevel === 0 || c.target === 0,
    )
  ) {
    const basement = stationary.basement;
    if (
      !basement.site.length &&
      !Object.keys(basement.floors).length &&
      !basement.walls.length &&
      !basement.objects.length &&
      !basement.rooms.length &&
      !(basement.labels?.length ?? 0) &&
      !(basement.pillars?.length ?? 0)
    ) {
      delete stationary.basement;
    }
  }
  validateStructure(root, stationary);
  return stationary;
}

/**
 * 建物の最上層だけを削除し残りの登録範囲を更新する。
 * @param root 1階
 * @param id 建物ID
 * @param level 削除階
 * @returns 更新した1階
 */
export function deleteBuildingLevel(root: Floorplan, id: string, level: number): Floorplan {
  const building = root.buildings?.find(
    /**
     * 対象登録を探す。
     * @param item 建物
     * @returns 一致か
     */
    item => item.id === id,
  );
  if (!building || building.needsReview) {
    throw new Error('建物の範囲を更新してください。');
  }
  if (level <= 1 || !building.selection.levels[level]) {
    throw new Error('削除する上層構造がありません。');
  }
  if (structureLevels(building.selection).at(-1)! > level) {
    throw new Error('先に上の階の構造を削除してください。');
  }
  const candidate = cloneDrawing(root);
  for (const connection of [...(candidate.connections ?? [])]) {
    if (
      building.selection.connections.includes(connection.id) &&
      (connection.sourceLevel === level || connection.target === level)
    ) {
      removeConnection(candidate, connection.id);
    }
  }
  const selection: StructureSelection = {
    levels: { [level]: structuredClone(building.selection.levels[level]) },
    connections: [],
    count: building.selection.count,
  };
  const next = deleteStructure(candidate, selection);
  next.buildings = structuredClone(root.buildings);
  updateBuilding(next, id);
  return next;
}
