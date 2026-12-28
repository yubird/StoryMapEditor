/**
 * @file 設置物の寸法と名称位置を保って独立した複製を作る。
 * @see [設置物](../../../docs/specs/L5/editor.placements.md)
 */
import { cloneDrawing } from '../../models/tile-layer.ts';
import { objectBounds, objectLabelPosition, setObjectSize } from './objects.ts';
import type { Cell, CellKey, Division, Facility } from '../../models/map.ts';
import type { PlanObject } from './objects.ts';
import { cell, point, position } from '../../utils/grid.ts';
import { resample } from '../map/document.ts';
import { allFloors } from '../floorplan/floors.ts';

/**
 * 家具・景観の名称座標を扱う設置物か判定する。
 * @param item 複製対象
 * @returns 家具または景観か
 */
function isPlanObject(item: Facility | PlanObject): item is PlanObject {
  return item.kind === 'furniture' || item.kind === 'landscape';
}

/**
 * 施設の間取りを独立したID群へ複製する。壁と建具の所属関係は維持する。
 * @param item 複製済み施設
 * @returns なし
 */
function renewPlanIds(item: Facility): void {
  if (!item.floorplan) {
    return;
  }
  const ids = new Map<string, string>();
  /**
   * 元IDごとに独立したIDを割り当てる。
   * @param id 元ID
   * @returns 複製先ID
   */
  function renew(id: string): string {
    let value = ids.get(id);
    if (!value) {
      value = crypto.randomUUID();
      ids.set(id, value);
    }
    return value;
  }
  for (const plan of allFloors(item.floorplan)) {
    plan.id = renew(plan.id);
    for (const line of plan.trackLines ?? []) {
      line.id = renew(line.id);
      for (const field of ['startConnection', 'endConnection'] as const) {
        const c = line[field];
        if (c) {
          if ('trackId' in c) {
            c.trackId = renew(c.trackId);
          } else if ('stationId' in c) {
            c.stationId = renew(c.stationId);
          } else {
            c.facilityId = renew(c.facilityId);
          }
        }
      }
    }
    for (const tunnel of plan.tunnels ?? []) {
      tunnel.id = renew(tunnel.id);
    }
    for (const wall of plan.walls) {
      wall.id = renew(wall.id);
    }
    for (const fixture of plan.fixtures) {
      fixture.id = renew(fixture.id);
      fixture.parentId = renew(fixture.parentId);
    }
    for (const collection of [
      plan.rooms,
      plan.entrances,
      plan.stations,
      plan.objects,
      plan.labels ?? [],
      plan.connections ?? [],
      plan.pillars ?? [],
    ]) {
      for (const value of collection) {
        value.id = renew(value.id);
      }
    }
  }
  for (const c of item.floorplan.connections ?? []) {
    if (c.parentWallId) {
      c.parentWallId = renew(c.parentWallId);
    }
    if (c.generatedWallId) {
      c.generatedWallId = renew(c.generatedWallId);
    }
  }
  for (const building of item.floorplan.buildings ?? []) {
    building.id = renew(building.id);
    if (building.anchorWallId) {
      building.anchorWallId = renew(building.anchorWallId);
    }
    building.selection.connections = building.selection.connections.map(renew);
    for (const part of Object.values(building.selection.levels)) {
      for (const kind of ['walls', 'pillars', 'objects', 'rooms', 'labels'] as const) {
        part[kind] = part[kind].map(renew);
      }
    }
  }
}
/**
 * 設置物・施設の形状と名称位置を保ち、新しい原点へ独立したコピーを作る。
 * @param source コピー元
 * @param oldDivision コピー時の分割数
 * @param division 貼付先の分割数
 * @param origin 貼付先の原点（サブガイド）
 * @returns コピー
 * @throws 粗い刻みへ変換できない形状
 */
export function duplicatePlaced<T extends Facility | PlanObject>(
  source: T,
  oldDivision: Division,
  division: Division,
  origin: Cell,
): T {
  const item = cloneDrawing(source);
  const original = position(source.origin, oldDivision);
  const label = position(source.label, oldDivision);
  if (isPlanObject(item) && item.rectTrim) {
    const box = objectBounds(item, oldDivision);
    setObjectSize(item, (box.width * division) / oldDivision, (box.height * division) / oldDivision);
  } else {
    const shape: Partial<Record<CellKey, string>> = {};
    for (const at of source.cells) {
      shape[at] = 'occupied';
    }
    item.cells = Object.keys(resample(shape, oldDivision, division)) as CellKey[];
  }
  item.id = crypto.randomUUID();
  if (!isPlanObject(item)) {
    for (const entrance of item.entrances) {
      delete entrance.id;
    }
  }
  item.origin = point(origin.x, origin.y, division);
  if ('floorplanId' in item) {
    delete item.floorplanId;
  }
  if ('floorplanFurnitureNames' in item) {
    delete item.floorplanFurnitureNames;
  }
  item.label = isPlanObject(item)
    ? point((label.x * division) / oldDivision, (label.y * division) / oldDivision, division)
    : point(
        origin.x + ((label.x - original.x) * division) / oldDivision,
        origin.y + ((label.y - original.y) * division) / oldDivision,
        division,
      );
  if ('floorplan' in item) {
    renewPlanIds(item);
  }
  return item;
}
/**
 * コピー候補の原点・占有範囲・名称位置が描画領域内か調べる。
 * @param item 候補
 * @param view 貼付先
 * @returns 範囲内か
 */
export function duplicateInside(
  item: Facility | PlanObject,
  view: { cols: number; rows: number; division: Division },
): boolean {
  const origin = position(item.origin, view.division);
  const label = isPlanObject(item) ? objectLabelPosition(item, view.division) : position(item.label, view.division);
  for (const at of [origin, label]) {
    if (at.x < 0 || at.y < 0 || at.x >= view.cols * view.division || at.y >= view.rows * view.division) {
      return false;
    }
  }
  for (const value of item.cells) {
    const at = cell(value);
    if (
      at.x + origin.x < 0 ||
      at.y + origin.y < 0 ||
      at.x + origin.x >= view.cols * view.division ||
      at.y + origin.y >= view.rows * view.division
    ) {
      return false;
    }
  }
  return true;
}
