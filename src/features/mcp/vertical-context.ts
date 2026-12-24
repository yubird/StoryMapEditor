import type { Cell, CellKey } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';
import { allFloors, floorNumber } from '../floorplan/floors.ts';
import type { Floorplan, FloorMaterial, PlanWall } from '../floorplan/model.ts';
import { enclosedByWalls } from '../floorplan/rooms.ts';
import { shapeMembership } from '../canvas/shape-index.ts';
import { buildingRef } from './floorplan-overview.ts';

export const CEILING_RULE =
  '同じ平面位置で、直上階の通常の床材は直下階の天井として扱います。屋内で直上に上階の構造がない位置は屋根下、地下の掘削範囲は天井ありとして扱います。壁内や登録部屋内で床材の登録がない範囲は吹き抜けの候補です。天井高は登録棟の設定値、未登録の屋内は220cmです。見通しや上下階への光の到達は図面だけでは確定できません。';

type WallGroup = ReturnType<typeof buildingRef> & { walls: PlanWall[] };
interface Level extends Pick<Floorplan, 'division' | 'walls' | 'floors'> {
  number: number;
  rooms: CellKey[][];
  excavation?: CellKey[];
  buildings: WallGroup[];
}

/**
 * 同じ平面座標を各階で照合するため、必要な図形だけを取り出す。
 * @param root 間取りの1階
 * @returns 下層から並べた階データ
 */
export function verticalLevels(root: Floorplan): Level[] {
  const levels: Level[] = [];
  for (const plan of allFloors(root)) {
    const number = floorNumber(plan);
    const byId = new Map(
      plan.walls.map(
        /**
         * 登録壁をIDで引けるようにする。
         * @param wall 壁
         * @returns 索引の項目
         */
        wall => [wall.id, wall],
      ),
    );
    const buildings: WallGroup[] = [];
    for (const building of root.buildings ?? []) {
      const walls: PlanWall[] = [];
      for (const id of building.selection.levels[number]?.walls ?? []) {
        const wall = byId.get(id);
        if (wall?.kind === 'wall') {
          walls.push(wall);
        }
      }
      if (walls.length) {
        buildings.push({ ...buildingRef(building), walls });
      }
    }
    levels.push({
      number,
      division: plan.division,
      walls: plan.walls,
      floors: plan.floors,
      buildings,
      excavation: number === 0 ? plan.site : undefined,
      rooms: plan.rooms.map(
        /**
         * 登録部屋の実セルを読む。
         * @param room 部屋
         * @returns 絶対分割セル集合
         */
        room => room.cells,
      ),
    });
  }
  return levels.sort(
    /**
     * 階を下から並べる。
     * @param a 一方の階
     * @param b 他方の階
     * @returns 階番号の差
     */
    (a, b) => a.number - b.number,
  );
}
interface Observation {
  floorNumber: number;
  floorMaterial: FloorMaterial | 'hole' | null;
  enclosedByWalls: boolean;
  inRegisteredRoom: boolean;
  enclosingBuilding: ReturnType<typeof buildingRef> | null;
  excavated?: boolean;
}

/**
 * 一点で確認できる床・囲み・登録建物の壁を照合する。
 * @param level 対象階
 * @param at 分割セル位置
 * @param value 同じセルのキー
 * @returns 図面上の根拠
 */
function observe(level: Level, at: Cell, value: CellKey): Observation {
  const enclosed = enclosedByWalls(level, at);
  let enclosingBuilding = null;
  if (enclosed) {
    for (const group of level.buildings) {
      if (!enclosedByWalls({ division: level.division, walls: group.walls }, at)) {
        continue;
      }
      if (enclosingBuilding) {
        enclosingBuilding = null;
        break;
      }
      enclosingBuilding = { id: group.id, name: group.name, needsReview: group.needsReview };
    }
  }
  return {
    floorNumber: level.number,
    floorMaterial: level.floors[value] ?? null,
    enclosedByWalls: enclosed,
    enclosingBuilding,
    inRegisteredRoom: level.rooms.some(
      /**
       * セルが部屋に属するか調べる。
       * @param cells 部屋範囲
       * @returns 属するか
       */
      cells => shapeMembership(cells).has(value),
    ),
    ...(level.excavation && { excavated: shapeMembership(level.excavation).has(value) }),
  };
}
/**
 * 直上階との関係を設置判定で用いる天井規則に沿って説明する。
 * @param here 対象階の同一点
 * @param above 直上階の同一点
 * @returns 天井を判断する根拠
 */
function ceiling(here: Observation, above?: Observation): string {
  if (here.floorNumber === 0) {
    return here.excavated ? '地下の天井' : '地下の掘削範囲外';
  }
  if (above?.floorMaterial === 'hole') {
    return '直上階に穴';
  }
  if (above?.floorMaterial) {
    return '直上階の床が天井';
  }
  if (above?.enclosedByWalls || above?.inRegisteredRoom) {
    return '直上階の屋内に床材の登録なし（吹き抜けの可能性）';
  }
  if (here.enclosedByWalls || here.inRegisteredRoom || (here.floorMaterial && here.floorMaterial !== 'hole')) {
    return '屋根下の天井';
  }
  return '天井の根拠なし';
}
/**
 * 同じセルで全階の床と直上の天井を読む。
 * @param levels 対象施設の階
 * @param value 絶対分割セル
 * @returns 各階の根拠
 */
function column(levels: Level[], value: CellKey) {
  const at = cell(value);
  const observations = levels.map(
    /**
     * 階ごとに同一点を調べる。
     * @param level 階
     * @returns 図面上の根拠
     */
    level => observe(level, at, value),
  );
  return observations.map(
    /**
     * 一つ上の床だけを天井に対応付ける。
     * @param here 対象階
     * @param i 下からの順番
     * @returns 当該階の観測と天井
     */
    (here, i) => {
      const next = observations[i + 1];
      const above = next?.floorNumber === here.floorNumber + 1 ? next : undefined;
      return { ...here, ceiling: ceiling(here, above) };
    },
  );
}
/**
 * 光源・凡例の一点から上下階を照合する。
 * @param levels 対象施設の階
 * @param at 絶対分割セル
 * @returns 読み方と階ごとの位置関係
 */
export function pointVerticalContext(levels: Level[], at: Cell) {
  return { rule: CEILING_RULE, levels: column(levels, key(at.x, at.y)) };
}
/**
 * 部屋の全実セルを各階に重ね、同じ状態の分布を集計する。
 * @param levels 施設の階
 * @param cells 照会する部屋のセル
 * @param division 分割数
 * @returns 階別の件数・外接範囲・実在するサンプル地点
 */
export function roomVerticalContext(levels: Level[], cells: CellKey[], division: number) {
  type Group = ReturnType<typeof column>[number] & {
    subcells: number;
    samplePoint: Cell;
    bounds: { x: number; y: number; width: number; height: number };
  };
  const layers = levels.map(
    /**
     * 階ごとの集計を準備する。
     * @param level 階
     * @returns 集計先
     */
    level => ({ floorNumber: level.number, groups: new Map<string, Group>() }),
  );
  const step = 1 / division;
  for (const value of cells) {
    const at = cell(value);
    const x = at.x * step;
    const y = at.y * step;
    const entries = column(levels, value);
    for (const [i, entry] of entries.entries()) {
      const groups = layers[i].groups;
      const id = JSON.stringify(entry);
      const found = groups.get(id);
      if (!found) {
        groups.set(id, {
          ...entry,
          subcells: 1,
          samplePoint: { x: x + step / 2, y: y + step / 2 },
          bounds: { x, y, width: step, height: step },
        });
        continue;
      }
      found.subcells++;
      const b = found.bounds;
      const right = Math.max(b.x + b.width, x + step);
      const bottom = Math.max(b.y + b.height, y + step);
      b.x = Math.min(b.x, x);
      b.y = Math.min(b.y, y);
      b.width = right - b.x;
      b.height = bottom - b.y;
    }
  }
  return {
    rule: CEILING_RULE,
    subcells: cells.length,
    levels: layers.map(
      /**
       * 応答用に分布を配列へ戻す。
       * @param layer 階別集計
       * @returns 各範囲の根拠
       */
      layer => ({ floorNumber: layer.floorNumber, groups: [...layer.groups.values()] }),
    ),
  };
}
