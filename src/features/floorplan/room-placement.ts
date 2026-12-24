import { cloneDrawing } from '../../models/tile-layer.ts';
import { placeRoomLights } from '../lights/model.ts';
import { validatePillars, pillarCells } from './pillars.ts';
import { validateObjects } from '../placed-assets/objects.ts';
import type { Cell, CellKey } from '../../models/map.ts';
import { cell, key, point, position } from '../../utils/grid.ts';
import type { Floorplan, PlanRoom } from './model.ts';
import { selectRoomCells, roomContents, roomMatches, validateRoomPlacement } from './rooms.ts';
import { mergeRoomWalls } from './room-merge.ts';

/**
 * 登録した部屋を移動・コピーし、壊れた隣室登録を解除する候補を作る。
 * @param source 元間取り
 * @param id 部屋ID
 * @param delta 移動量
 * @param copyWhole 部屋ごとコピー
 * @param copyShared 移動元の共有壁を残す
 * @param merge 設置先壁を統合
 * @returns 配置候補と解除部屋名、失敗時は例外
 */
export function placeRegisteredRoom(
  source: Floorplan,
  id: string,
  delta: Cell,
  copyWhole: boolean,
  copyShared: boolean,
  merge: boolean,
): { plan: Floorplan; released: string[] } {
  let room: PlanRoom | undefined;
  for (const item of source.rooms) {
    if (item.id === id) {
      room = item;
    }
  }
  if (!room || !roomMatches(source, room)) {
    throw new Error('部屋の境界が変更されています。「部屋を設定」で再設定してください。');
  }
  const found = selectRoomCells(source, room.cells)!;
  const contents = roomContents(source, found, delta, copyShared, copyWhole);
  validateRoomPlacement(source, found, delta, contents.stationary, contents.moving, merge);
  for (const pillar of contents.moving.pillars ?? []) {
    for (const at of pillarCells(pillar, source.division)) {
      if (contents.stationary.floors[at]) {
        throw new Error('柱の移動先に床があります。');
      }
    }
  }
  const candidate = contents.stationary;
  Object.assign(candidate.floors, contents.moving.floors);
  candidate.walls.push(...contents.moving.walls);
  candidate.fixtures.push(...contents.moving.fixtures);
  candidate.objects.push(...contents.moving.objects);
  if (source.pillars) {
    candidate.pillars = [...(candidate.pillars ?? []), ...(contents.moving.pillars ?? [])];
  }
  validateObjects(candidate);
  validatePillars(candidate);
  const ids = new Set<string>();
  for (const wall of contents.moving.walls) {
    ids.add(wall.id);
  }
  const plan = merge ? mergeRoomWalls(candidate, ids) : candidate;
  const retained: PlanRoom[] = [];
  const released: string[] = [];
  for (const item of source.rooms) {
    if (item.id === id && !copyWhole) {
      continue;
    }
    if (roomMatches(source, item) && !roomMatches(plan, item)) {
      released.push(item.name);
    } else {
      retained.push(cloneDrawing(item));
    }
  }
  const cells: CellKey[] = [];
  for (const value of room.cells) {
    const at = cell(value);
    cells.push(key(at.x + delta.x, at.y + delta.y));
  }
  const placed = { ...room, id: copyWhole ? crypto.randomUUID() : room.id, name: room.name, cells };
  if (room.label) {
    const at = position(room.label, source.division);
    const x = at.x + delta.x;
    const y = at.y + delta.y;
    if (x < 0 || y < 0 || x >= plan.cols * plan.division || y >= plan.rows * plan.division) {
      throw new Error('部屋の文字位置が描画領域外になります。');
    }
    placed.label = point(x, y, plan.division);
  }
  if (!roomMatches(plan, placed)) {
    throw new Error('移動先で部屋の閉塞範囲を維持できません。');
  }
  for (const item of retained) {
    const occupied = new Set(item.cells);
    for (const value of cells) {
      if (occupied.has(value)) {
        throw new Error('移動先が登録済み部屋と重なります。');
      }
    }
  }
  retained.push(placed);
  plan.rooms = retained;
  placeRoomLights(plan, contents.moving.lights);
  return { plan, released };
}
