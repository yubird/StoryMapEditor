import { difference, type Delta } from '../history/history.ts';
import {
  buildingCells,
  buildingSeed,
  connectsBuilding,
  reconcileBuildingHeights,
  updateBuilding,
  type PlanBuilding,
} from './buildings.ts';
import { allFloors, floorNumber } from './floors.ts';
import type { Floorplan } from './model.ts';
import { selectStructure, structureGraph, type StructureSelection } from './structure-selection.ts';

/** 参照可能な差分と、建具の修正後に限って確定できる追加差分。 */
export interface RangeResult {
  delta?: Delta;
  repair?: Delta;
}

interface StructureIds {
  floors: Set<string>;
  walls: Set<string>;
  pillars: Set<string>;
  site: Set<string>;
}
export type StructureInventory = Map<number, StructureIds>;
export interface RangeRequest {
  root: Floorplan;
  origins: Map<string, StructureInventory>;
}

/**
 * 加入・分離の判定に使う、編集前から存在する構造だけを記録する。
 * @param root 間取り
 * @returns 階別の構造
 */
export function structureInventory(root: Floorplan): StructureInventory {
  const result: StructureInventory = new Map();
  for (const plan of allFloors(root)) {
    const walls = new Set<string>();
    const pillars = new Set<string>();
    const level = floorNumber(plan);
    for (const wall of plan.walls) {
      if (wall.kind !== 'fence') {
        walls.add(wall.id);
      }
    }
    for (const pillar of plan.pillars ?? []) {
      pillars.add(pillar.id);
    }
    result.set(level, {
      floors: new Set(Object.keys(plan.floors)),
      walls,
      pillars,
      site: new Set(level === 0 ? plan.site : []),
    });
  }
  return result;
}

/**
 * 他の構造として残る部分だけを調べ、撤去済み要素と階段の付け替えを除外する。
 * @param from 比較元
 * @param to 比較先
 * @param existing 照合する時点の構造
 * @returns 残存する差分があるか
 */
function hasIndependentPart(from: StructureSelection, to: StructureSelection, existing: StructureInventory): boolean {
  for (const [level, part] of Object.entries(from.levels)) {
    const present = existing.get(Number(level));
    if (!present) {
      continue;
    }
    for (const kind of ['floors', 'walls', 'pillars', 'site'] as const) {
      const other = new Set<string>(to.levels[Number(level)]?.[kind]);
      for (const value of part[kind]) {
        if (!other.has(value) && present[kind].has(value)) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * 棟ごとに確定を取り消せるよう、範囲と高さを書き換える部分だけを複製する。
 * @param root 前の棟まで反映した図面
 * @param id 変更対象の棟
 * @returns 確定前の図面
 */
function rangeDraft(root: Floorplan, id: string): Floorplan {
  /**
   * 配置寸法の更新先を分け、床や壁などの読取専用データを共有する。
   * @param plan 対象階
   * @returns 複製した階
   */
  function copyFloor(plan: Floorplan): Floorplan {
    const draft = { ...plan, fixtures: structuredClone(plan.fixtures) };
    if (plan.lights) {
      draft.lights = structuredClone(plan.lights);
    }
    return draft;
  }
  const draft = copyFloor(root);
  draft.buildings = root.buildings!.map(
    /**
     * 対象の登録情報だけを複製する。
     * @param item 建物
     * @returns 下書きの登録情報
     */
    item => (item.id === id ? { ...item } : item),
  );
  if (root.basement) {
    draft.basement = copyFloor(root.basement);
  }
  if (root.upperFloors) {
    draft.upperFloors = root.upperFloors.map(copyFloor);
  }
  return draft;
}

/**
 * 一度組み立てた接続関係で全候補を調べ、判断不要な棟だけの変更を返す。
 * @param request 同じ時点の間取りと棟ごとの比較元
 * @returns 自動反映できる差分と要修正の差分
 */
export function calculateBuildingRanges({ root, origins }: RangeRequest): RangeResult {
  const graph = structureGraph(root);
  const present = structureInventory(root);
  const candidates = new Map<PlanBuilding, StructureSelection>();
  const conflicts = new Set<PlanBuilding>();
  const occupied = new Map<string, PlanBuilding>();
  for (const building of root.buildings ?? []) {
    const origin = origins.get(building.id);
    if (!origin || !building.needsReview) {
      continue;
    }
    try {
      const seed = buildingSeed(root, building);
      const candidate = selectStructure(root, 1, seed.at, seed.wallId, seed.pillarId, graph);
      if (!candidate) {
        continue;
      }
      for (const other of root.buildings ?? []) {
        if (building !== other && connectsBuilding(candidate, other)) {
          conflicts.add(building);
          conflicts.add(other);
        }
      }
      // 新しく広げた範囲同士の平面重複は、両方を保留する。
      for (const level of Object.keys(candidate.levels)) {
        for (const cell of buildingCells(root, candidate, Number(level))) {
          const other = occupied.get(cell);
          if (other && other !== building) {
            conflicts.add(other);
            conflicts.add(building);
          }
          occupied.set(cell, building);
        }
      }
      if (
        hasIndependentPart(building.selection, candidate, present) ||
        hasIndependentPart(candidate, building.selection, origin)
      ) {
        continue;
      }
      candidates.set(building, candidate);
    } catch {
      // 基準の消失や設置物の境界またぎは前回の登録を保ち、手動確認時に理由を示す。
    }
  }
  const repairs = new Map<string, StructureSelection>();
  let result = root;
  for (const [building, candidate] of candidates) {
    if (conflicts.has(building)) {
      continue;
    }
    const draft = rangeDraft(result, building.id);
    try {
      updateBuilding(draft, building.id, [], candidate);
      if (reconcileBuildingHeights(result, draft, candidate)) {
        repairs.set(building.id, candidate);
      } else {
        result = draft;
      }
    } catch {
      // 登録との重複は、寸法・範囲とも確定しない。
    }
  }
  let corrected = result;
  for (const [id, candidate] of repairs) {
    const draft = rangeDraft(corrected, id);
    updateBuilding(draft, id, [], candidate);
    reconcileBuildingHeights(corrected, draft, candidate);
    corrected = draft;
  }
  return { delta: difference(root, result), repair: difference(result, corrected) };
}
