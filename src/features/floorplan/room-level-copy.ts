import { cloneDrawing } from '../../models/tile-layer.ts';
import { placeRoomLights } from '../lights/model.ts';
import type { CellKey } from '../../models/map.ts';
import type { Floorplan } from './model.ts';
import { floorAt, floorNumber } from './floors.ts';
import { roomGroupContents } from './room-group.ts';
import { roomMatches, validateRoomPlacement } from './rooms.ts';
import { layoutBlocked, layoutLevelCells } from './connection-layout.ts';
import { validateLevels } from './levels.ts';
import { objectCells } from '../placed-assets/objects.ts';
import { pillarCells } from './pillars.ts';
import { parseFloorplan } from './persistence.ts';

/**
 * 階段で直接つながる隣の地上階を列挙する。梯子のみ・地下・飛び越しは除く。
 * @param root 1階
 * @param sourceLevel 元階
 * @returns コピー先の階番号
 */
export function adjacentRoomCopyLevels(root: Floorplan, sourceLevel: number): number[] {
  const levels = new Set<number>();
  if (sourceLevel < 1) {
    return [];
  }
  for (const c of root.connections ?? []) {
    if (c.kind !== 'stairs') {
      continue;
    }
    const target = c.sourceLevel === sourceLevel ? c.target : c.target === sourceLevel ? c.sourceLevel : -1;
    if (target >= 1 && Math.abs(target - sourceLevel) === 1 && floorAt(root, target)) {
      levels.add(target);
    }
  }
  return [...levels].sort(
    /**
     * 階番号順にする。
     * @param a 前階
     * @param b 後階
     * @returns 差
     */
    (a, b) => a - b,
  );
}
/**
 * 部屋群を隣の接続地上階の同じ座標へコピーする。元の階は変更しない。
 * @param root 1階
 * @param sourceLevel 元階
 * @param targetLevel コピー先
 * @param ids 部屋ID群
 * @returns 更新した1階とコピーした部屋ID
 */
export function copyRoomsToLevel(
  root: Floorplan,
  sourceLevel: number,
  targetLevel: number,
  ids: string[],
): { root: Floorplan; ids: string[] } {
  if (!adjacentRoomCopyLevels(root, sourceLevel).includes(targetLevel)) {
    throw new Error('階段で直接つながる隣の地上階にのみコピーできます。');
  }
  const source = floorAt(root, sourceLevel);
  const destination = floorAt(root, targetLevel);
  if (!source || !destination || floorNumber(source) !== sourceLevel) {
    throw new Error('コピー元またはコピー先の階がありません。');
  }
  const { moving, cells } = roomGroupContents({ ...source, connections: [] }, ids, { x: 0, y: 0 }, null, true, true);
  const n = root.division;
  const occupied = new Set<CellKey>(cells);
  for (const value of Object.keys(moving.floors) as CellKey[]) {
    occupied.add(value);
  }
  for (const item of moving.objects) {
    for (const value of objectCells(item, n)) {
      occupied.add(value);
    }
  }
  for (const pillar of moving.pillars ?? []) {
    for (const value of pillarCells(pillar, n)) {
      occupied.add(value);
    }
  }
  moving.stations = [];
  for (const level of [sourceLevel, targetLevel]) {
    for (const c of root.connections ?? []) {
      if (c.sourceLevel !== level && c.target !== level) {
        continue;
      }
      const reserved = layoutLevelCells(c, level, n);
      for (const value of reserved) {
        if (occupied.has(value)) {
          throw new Error(`${level}階の階段・梯子の本体または出口と部屋が重なります。`);
        }
      }
      if (layoutBlocked(moving, reserved, c.kind === 'stairs')) {
        throw new Error(`${level}階の階段・梯子の通路を壁・建具・家具が塞ぎます。`);
      }
    }
  }
  for (const value of Object.keys(moving.floors) as CellKey[]) {
    if (destination.floors[value]) {
      throw new Error('コピー先に床材があります。');
    }
  }
  validateRoomPlacement(destination, { cells, portions: [] }, { x: 0, y: 0 }, destination, moving, false);
  for (const room of destination.rooms) {
    for (const value of room.cells) {
      if (occupied.has(value)) {
        throw new Error('コピー先が登録済みの部屋と重なります。');
      }
    }
  }
  const next = cloneDrawing(root);
  const target = floorAt(next, targetLevel)!;
  Object.assign(target.floors, moving.floors);
  target.walls.push(...moving.walls);
  target.fixtures.push(...moving.fixtures);
  target.objects.push(...moving.objects);
  target.rooms.push(...moving.rooms);
  if (moving.labels?.length) {
    target.labels = [...(target.labels ?? []), ...moving.labels];
  }
  if (moving.pillars?.length) {
    target.pillars = [...(target.pillars ?? []), ...moving.pillars];
  }
  for (const room of moving.rooms) {
    if (!roomMatches(target, room)) {
      throw new Error('コピー先で部屋の閉塞範囲を維持できません。');
    }
  }
  placeRoomLights(target, moving.lights, next);
  validateLevels(next);
  parseFloorplan(next);
  return {
    root: next,
    ids: moving.rooms.map(
      /**
       * コピーしたIDを取る。
       * @param room 部屋
       * @returns ID
       */
      room => room.id,
    ),
  };
}
