import type { Bounds, CellKey } from '../../models/map.ts';
import { bounds, cell } from '../../utils/grid.ts';
import { buildingCells, type PlanBuilding } from '../floorplan/buildings.ts';
import { allFloors, floorNumber } from '../floorplan/floors.ts';
import type { Floorplan, PlanRoom } from '../floorplan/model.ts';
import type { Diagram } from './places.ts';

/**
 * 登録建物の参照と範囲の確認状態を返す。
 * @param building 登録建物
 * @returns 所属の照会にも使う識別情報
 */
export function buildingRef(building: PlanBuilding) {
  return {
    id: building.id,
    name: building.name,
    needsReview: building.needsReview,
    ...(building.ceilingHeightCm === undefined ? {} : { ceilingHeightCm: building.ceilingHeightCm }),
  };
}
/**
 * 部屋の名称と識別情報を読む。
 * @param room 登録部屋
 * @returns 部屋への参照
 */
function roomRef(room: PlanRoom) {
  return { id: room.id, name: room.name, subtitle: room.subtitle };
}

/**
 * 指定階の部屋IDを最後に登録された建物へ対応付ける。
 * @param root 1階
 * @param level 階番号
 * @returns 所属索引
 */
export function roomBuildings(root: Floorplan, level: number) {
  const owners = new Map<string, ReturnType<typeof buildingRef>>();
  for (const building of root.buildings ?? []) {
    const ref = buildingRef(building);
    for (const id of building.selection.levels[level]?.rooms ?? []) {
      owners.set(id, ref);
    }
  }
  return owners;
}
/**
 * 建物登録に含まれる各階と部屋を返す。
 * @param root 1階
 * @param building 建物
 * @param diagram 間取り参照
 * @returns 登録時の所属と各階の参照先
 */
export function buildingDetail(root: Floorplan, building: PlanBuilding, diagram: Diagram) {
  const floors = [];
  for (const plan of allFloors(root)) {
    const number = floorNumber(plan);
    const part = building.selection.levels[number];
    if (
      !part ||
      !Object.values(part).some(
        /**
         * 登録のある階を選ぶ。
         * @param items 登録要素
         * @returns 登録があるか
         */
        items => items.length > 0,
      )
    ) {
      continue;
    }
    const current = new Map(
      plan.rooms.map(
        /**
         * 名前をIDで参照する。
         * @param room 部屋
         * @returns 索引項目
         */
        room => [room.id, room],
      ),
    );
    const rooms = part.rooms.map(
      /**
       * 登録後に消えた部屋も識別する。
       * @param id 登録時のID
       * @returns 部屋の参照
       */
      id => {
        const room = current.get(id);
        return room ? roomRef(room) : { id, name: null };
      },
    );
    floors.push({ number, name: plan.level, diagram: { ...diagram, floorNumber: number }, rooms });
  }
  return { ...buildingRef(building), kind: 'building', subtitle: building.subtitle, floors };
}
/**
 * 対象階で建物が占める分割セルを求める。
 * @param root 1階
 * @param plan 対象階
 * @param building 建物
 * @returns 登録された構造・部屋の範囲
 */
export function footprint(root: Floorplan, plan: Floorplan, building: PlanBuilding): CellKey[] {
  const level = floorNumber(plan);
  const part = building.selection.levels[level];
  if (!part) {
    return [];
  }
  const cells = buildingCells(root, building.selection, level);
  if (building.needsReview) {
    return [...cells];
  }
  const rooms = new Set(part.rooms);
  for (const room of plan.rooms) {
    if (rooms.has(room.id)) {
      for (const at of room.cells) {
        cells.add(at);
      }
    }
  }
  return [...cells];
}
/**
 * レンダーと凡例で共有する当該階の建物範囲を作る。
 * @param root 1階
 * @param plan 対象階
 * @returns 敷地と建物の表示情報
 */
export function floorRegistration(root: Floorplan, plan: Floorplan) {
  const buildings = [];
  for (const item of root.buildings ?? []) {
    const cells = footprint(root, plan, item);
    if (cells.length) {
      buildings.push({
        ...buildingRef(item),
        cells,
        subtitle: item.subtitle,
        label: item.label,
        fontSize: item.fontSize,
      });
    }
  }
  return { site: root.site, buildings };
}
/**
 * 不連続な敷地を水平の連続区間にまとめる。
 * @param cells 敷地分割セル
 * @param n 分割数
 * @returns 基準セル座標の矩形列
 */
function siteShape(cells: CellKey[], n: number): Bounds[] {
  const sorted = cells.map(cell).sort(
    /**
     * 行ごとに左から整列する。
     * @param a 一方の位置
     * @param b 他方の位置
     * @returns 整列順
     */
    (a, b) => a.y - b.y || a.x - b.x,
  );
  const rows: Bounds[] = [];
  for (const { x, y } of sorted) {
    const last = rows.at(-1);
    if (last && last.y === y / n && last.x + last.width === x / n) {
      last.width += 1 / n;
    } else {
      rows.push({ x: x / n, y: y / n, width: 1 / n, height: 1 / n });
    }
  }
  return rows;
}
/**
 * 施設の敷地、建物別の部屋と未所属部屋を全階から返す。
 * @param root 1階
 * @param diagram 間取り参照
 * @param includeSiteShape 敷地の実形状を含めるか
 * @returns 読み取り用の構成一覧
 */
export function floorplanOverview(root: Floorplan, diagram: Diagram, includeSiteShape = false) {
  const n = root.division;
  const b = bounds(root.site);
  const site = {
    bounds: { x: b.x / n, y: b.y / n, width: b.width / n, height: b.height / n },
    areaSquareMeters: root.site.length * (root.cellMeters / n) ** 2,
    ...(includeSiteShape && { shape: siteShape(root.site, n) }),
  };
  const buildings = (root.buildings ?? []).map(
    /**
     * 建物を階別に展開する。
     * @param item 建物
     * @returns 建物詳細
     */
    item => buildingDetail(root, item, diagram),
  );
  const floors = allFloors(root).map(
    /**
     * 各階の未所属部屋を取得する。
     * @param plan 階
     * @returns 図面と部屋参照
     */
    plan => {
      const number = floorNumber(plan);
      const owners = roomBuildings(root, number);
      return {
        number,
        name: plan.level,
        diagram: { ...diagram, floorNumber: number },
        unassignedRooms: plan.rooms
          .filter(
            /**
             * 建物に未登録の部屋を選ぶ。
             * @param room 部屋
             * @returns 未所属か
             */
            room => !owners.has(room.id),
          )
          .map(roomRef),
      };
    },
  );
  return { site, buildings, floors };
}
