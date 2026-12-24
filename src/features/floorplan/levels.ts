import { cloneDrawing } from '../../models/tile-layer.ts';
import {
  layoutCells,
  layoutLevelCells,
  canInstallLayout,
  installLayout,
  removeLayout,
  validateLayouts,
} from './connection-layout.ts';
import { pillarCells, validatePillars } from './pillars.ts';
import { objectCells, validateObjects } from '../placed-assets/objects.ts';
import { MAX_FLOOR, floorAt, floorNumber, allFloors, connectionLevels } from './floors.ts';
import type { Cell, CellKey } from '../../models/map.ts';
import { key, position } from '../../utils/grid.ts';
import type { Floorplan, LevelConnection } from './model.ts';
import { lineInsideSite } from './site.ts';

/**
 * 接続本体の占有セルを返す。
 * @param connection 接続
 * @param division 分割数
 * @returns 占有セル
 */
export function connectionCells(connection: LevelConnection, division: number): CellKey[] {
  return layoutCells(connection, division);
}
/**
 * 地下接続の出口用掘削セルを返す。
 * @param connection 接続
 * @param division 分割数
 * @returns 掘削セル
 */
export function initialExcavation(connection: LevelConnection, division: number): CellKey[] {
  return layoutCells(connection, division, connection.target === 0);
}
/**
 * 地下側の出口セルを返す。
 * @param connection 接続
 * @param division 分割数
 * @returns 地下出口、地下向きでなければ空配列
 */
export function basementExitCells(connection: LevelConnection, division: number): CellKey[] {
  return connection.target === 0 ? layoutLevelCells(connection, 0, division) : [];
}
/**
 * 地下出口の内部を壁や設置物が塞がないか調べる。外周の壁と床材は許可する。
 * @param root 1階
 * @param only 指定接続のみ検証する場合のID
 * @returns なし
 */
export function validateBasementExits(root: Floorplan, only?: ReadonlySet<string>): void {
  const plan = root.basement;
  if (!plan) {
    return;
  }
  for (const connection of root.connections ?? []) {
    if (only && !only.has(connection.id)) {
      continue;
    }
    const cells = basementExitCells(connection, root.division);
    if (!cells.length) {
      continue;
    }
    const reserved = new Set(cells);
    if (wallsCrossCells(plan, reserved)) {
      throw new Error('地下の階段・梯子の出口内には壁を置けません。');
    }
    for (const item of plan.objects) {
      for (const at of objectCells(item, plan.division)) {
        if (reserved.has(at)) {
          throw new Error('地下の階段・梯子の出口には設置物を置けません。');
        }
      }
    }
    for (const pillar of plan.pillars ?? []) {
      for (const at of pillarCells(pillar, plan.division)) {
        if (reserved.has(at)) {
          throw new Error('地下の階段・梯子の出口には柱を置けません。');
        }
      }
    }
  }
}
/**
 * 線が占有範囲の内部を横切るかを調べる。境界の取り付け壁は許可する。
 * @param plan 間取り
 * @param occupied 占有セル
 * @returns 衝突するか
 */
export function wallsCrossCells(plan: Floorplan, occupied: Set<CellKey>): boolean {
  for (const wall of plan.walls) {
    const a = position(wall.start, plan.division);
    const b = position(wall.end, plan.division);
    if (a.y === b.y) {
      for (let x = Math.min(a.x, b.x); x < Math.max(a.x, b.x); x++) {
        if (occupied.has(key(x, a.y)) && occupied.has(key(x, a.y - 1))) {
          return true;
        }
      }
    } else {
      for (let y = Math.min(a.y, b.y); y < Math.max(a.y, b.y); y++) {
        if (occupied.has(key(a.x, y)) && occupied.has(key(a.x - 1, y))) {
          return true;
        }
      }
    }
  }
  return false;
}
/**
 * 接続の配置条件を判定する。
 * @param root 1階
 * @param connection 配置候補
 * @returns 設置可能か
 */
export function canPlaceConnection(root: Floorplan, connection: LevelConnection): boolean {
  return canInstallLayout(root, connection);
}
/**
 * 接続を確定し必要な接続先構造を作る。
 * @param root 1階
 * @param connection 配置候補
 * @returns なし
 */
export function installConnection(root: Floorplan, connection: LevelConnection): void {
  installLayout(root, connection);
}
/**
 * 接続を撤去して退避した床を復元する。
 * @param root 1階
 * @param id 接続ID
 * @returns なし
 */
export function removeConnection(root: Floorplan, id: string): void {
  for (const connection of [...(root.connections ?? [])]) {
    if (connection.id === id) {
      removeLayout(root, connection);
    }
  }
}
/**
 * 指定した上層だけを削除する。上に階が残る場合は拒否する。
 * @param root 1階
 * @param level 削除階
 * @returns なし
 * @throws 上層が残る
 */
export function deleteUpperFloor(root: Floorplan, level: number): void {
  if (level <= 1 || !floorAt(root, level)) {
    throw new Error('削除する上層がありません。');
  }
  for (const plan of root.upperFloors ?? []) {
    if (floorNumber(plan) > level) {
      throw new Error('先に上の階を削除してください。');
    }
  }
  for (const connection of [...(root.connections ?? [])]) {
    if (connectionLevels(connection).includes(level)) {
      removeConnection(root, connection.id);
    }
  }
  const remaining: Floorplan[] = [];
  for (const plan of root.upperFloors ?? []) {
    if (floorNumber(plan) !== level) {
      remaining.push(plan);
    }
  }
  root.upperFloors = remaining;
}
/**
 * 全階の寸法・配置・接続の整合性を検証する。
 * @param root 1階
 * @returns なし
 */
export function validateLevels(root: Floorplan): void {
  const numbers = new Set<number>();
  const site = new Set(root.site);
  const ids = new Set<string>();
  for (const plan of allFloors(root)) {
    validateObjects(plan);
    validatePillars(plan);
    const level = floorNumber(plan);
    if (
      !Number.isInteger(level) ||
      level < 0 ||
      level > MAX_FLOOR ||
      numbers.has(level) ||
      plan.cols !== root.cols ||
      plan.rows !== root.rows ||
      plan.division !== root.division ||
      (plan !== root && (plan.basement || plan.upperFloors || plan.connections?.length))
    ) {
      throw new Error('階層・寸法が不正です。');
    }
    numbers.add(level);
    if (level !== 1) {
      for (const at of plan.site) {
        if (!site.has(at)) {
          throw new Error('地下または上層が1階の敷地外です。');
        }
      }
      if (
        Object.keys(plan.paint).length ||
        Object.keys(plan.tracks).length ||
        plan.trackLines?.length ||
        plan.stations.length ||
        plan.entrances.length
      ) {
        throw new Error('地下・上層では地形・線路・駅・出入り口を使用できません。');
      }
      const ownSite = new Set(plan.site);
      for (const wall of plan.walls) {
        if (wall.kind !== 'wall' || !lineInsideSite(wall, plan.division, ownSite)) {
          throw new Error('地下・上層の壁が敷地外です。');
        }
      }
      for (const fixture of plan.fixtures) {
        if (level === 0 && fixture.kind !== 'door') {
          throw new Error('地下・上層の建具が不正です。');
        }
      }
      for (const at of Object.keys(plan.floors)) {
        if (!ownSite.has(at as CellKey)) {
          throw new Error('地下・上層の床が敷地外です。');
        }
      }
      for (const room of plan.rooms) {
        for (const at of room.cells) {
          if (!ownSite.has(at)) {
            throw new Error('地下・上層の部屋が敷地外です。');
          }
        }
      }
    }
  }
  for (const connection of root.connections ?? []) {
    if (ids.has(connection.id)) {
      throw new Error('階層接続IDが重複しています。');
    }
    ids.add(connection.id);
  }
  validateLayouts(root);
  validateBasementExits(root);
}
/**
 * 接続を移動し、元データを保護して移動後の配置を検証する。
 * @param root 1階
 * @param id 接続ID
 * @param origin 移動先の原点m
 * @returns 移動後の1階
 */
export function moveConnection(root: Floorplan, id: string, origin: Cell): Floorplan {
  const next = cloneDrawing(root);
  const index = (next.connections ?? []).findIndex(matches);
  if (index < 0) {
    throw new Error('移動する階段・梯子が見つかりません。');
  }
  const connection = structuredClone(next.connections![index]);
  removeLayout(next, connection);
  connection.origin = { ...origin };
  installLayout(next, connection);
  const installed = next.connections!.pop()!;
  next.connections!.splice(index, 0, installed);
  validateLevels(next);
  return next;
  /**
   * 移動対象の接続か判定する。
   * @param item 接続
   * @returns 対象か
   */
  function matches(item: LevelConnection): boolean {
    return item.id === id;
  }
}
