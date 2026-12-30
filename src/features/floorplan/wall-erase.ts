/**
 * @file 消去範囲に合わせて壁・塀を切り分ける。
 * @see [間取りの編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { cloneDrawing } from '../../models/tile-layer.ts';
import { point, position } from '../../utils/grid.ts';
import { fixtureOffsets, wallLength } from './document.ts';
import type { Floorplan, PlanWall } from './model.ts';

/**
 * 壁・塀の1区間を削った候補を作り、残る建具の絶対位置を保つ。
 * @param source 元の間取り
 * @param wallId 対象壁ID
 * @param offset 親始点からのクリック距離（サブガイド単位）
 * @returns 編集候補と削除される建具数
 */
export function eraseWallSegment(
  source: Floorplan,
  wallId: string,
  offset: number,
): { plan: Floorplan; removedFixtures: number } {
  const wall = source.walls.find(matchesWall);
  /**
   * 対象の壁を照合する。
   * @param item 壁・塀
   * @returns 対象か
   */
  function matchesWall(item: PlanWall): boolean {
    return item.id === wallId;
  }
  if (!wall || !Number.isFinite(offset)) {
    throw new Error('削除する壁・塀を選択してください。');
  }
  const length = wallLength(wall, source.division);
  const index = Math.max(0, Math.min(length - 1, Math.floor(offset)));
  return partitionWall(source, wall, [
    [0, index],
    [index + 1, length],
  ]);
}
/**
 * 壁・塀を交点で2本に分ける。建具の途中はカットできない。
 * @param source 元の間取り
 * @param wallId 対象ID
 * @param offset 始点からのカット距離
 * @returns 編集候補
 */
export function cutWall(source: Floorplan, wallId: string, offset: number): Floorplan {
  let wall: PlanWall | undefined;
  for (const item of source.walls) {
    if (item.id === wallId) {
      wall = item;
    }
  }
  if (!wall || !Number.isInteger(offset) || offset <= 0 || offset >= wallLength(wall, source.division)) {
    throw new Error('壁・塀の端点以外の交点を選んでください。');
  }
  for (const fixture of source.fixtures) {
    if (fixture.parentId === wallId) {
      const range = fixtureOffsets(fixture, source.division);
      if (range.start < offset && offset < range.end) {
        throw new Error('建具の途中ではカットできません。建具の端か、建具のない位置を選んでください。');
      }
    }
  }
  return partitionWall(source, wall, [
    [0, offset],
    [offset, wallLength(wall, source.division)],
  ]).plan;
}
/**
 * 残す区間ごとに親壁と建具の相対座標を再構成する。
 * @param source 元の間取り
 * @param wall 元の壁
 * @param ranges 残す始点・終点の距離
 * @returns 編集候補と削除建具数
 */
function partitionWall(
  source: Floorplan,
  wall: PlanWall,
  ranges: number[][],
): { plan: Floorplan; removedFixtures: number } {
  const plan = cloneDrawing(source);
  const n = source.division;
  const origin = position(wall.start, n);
  const end = position(wall.end, n);
  const dx = Math.sign(end.x - origin.x);
  const dy = Math.sign(end.y - origin.y);
  const pieces: { wall: PlanWall; start: number; end: number }[] = [];
  for (const [start, stop] of ranges) {
    if (start >= stop) {
      continue;
    }
    pieces.push({
      start,
      end: stop,
      wall: {
        ...wall,
        id: pieces.length ? crypto.randomUUID() : wall.id,
        start: point(origin.x + dx * start, origin.y + dy * start, n),
        end: point(origin.x + dx * stop, origin.y + dy * stop, n),
      },
    });
  }
  plan.walls = [];
  for (const item of source.walls) {
    if (item.id === wall.id) {
      for (const piece of pieces) {
        plan.walls.push(piece.wall);
      }
    } else {
      plan.walls.push(cloneDrawing(item));
    }
  }
  plan.fixtures = [];
  let removedFixtures = 0;
  for (const fixture of source.fixtures) {
    if (fixture.parentId !== wall.id) {
      plan.fixtures.push(structuredClone(fixture));
      continue;
    }
    const range = fixtureOffsets(fixture, n);
    let container: (typeof pieces)[number] | undefined;
    for (const piece of pieces) {
      if (range.start >= piece.start && range.end <= piece.end) {
        container = piece;
        break;
      }
    }
    if (!container) {
      removedFixtures++;
      continue;
    }
    plan.fixtures.push({
      ...structuredClone(fixture),
      parentId: container.wall.id,
      start: point(dx * (range.start - container.start), dy * (range.start - container.start), n),
      end: point(dx * (range.end - container.start), dy * (range.end - container.start), n),
    });
  }
  return { plan, removedFixtures };
}

/**
 * ブラシ範囲に接する壁区間を消し、建具の絶対位置を保つ。
 * @param source 元の間取り
 * @param cells 消去セル
 * @returns 消去後の候補
 */
export function eraseWallsInCells(source: Floorplan, cells: Set<import('../../models/map.ts').CellKey>): Floorplan {
  let plan = source;
  for (const wall of source.walls) {
    const a = position(wall.start, source.division);
    const b = position(wall.end, source.division);
    const dx = Math.sign(b.x - a.x);
    const dy = Math.sign(b.y - a.y);
    const ranges: number[][] = [];
    let start = 0;
    let erased = false;
    for (let i = 0; i < wallLength(wall, source.division); i++) {
      const x = Math.floor(a.x + dx * (i + 0.5));
      const y = Math.floor(a.y + dy * (i + 0.5));
      if (cells.has(`${x},${y}`) || cells.has(`${x - (dy ? 1 : 0)},${y - (dx ? 1 : 0)}`)) {
        if (start < i) {
          ranges.push([start, i]);
        }
        start = i + 1;
        erased = true;
      }
    }
    if (!erased) {
      continue;
    }
    if (start < wallLength(wall, source.division)) {
      ranges.push([start, wallLength(wall, source.division)]);
    }
    plan = partitionWall(plan, wall, ranges).plan;
  }
  return plan;
}
