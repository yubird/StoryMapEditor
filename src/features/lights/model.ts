import { cellCeiling } from '../floorplan/buildings.ts';
import type { Cell, Edge, MapDocument } from '../../models/map.ts';
import { key, position } from '../../utils/grid.ts';
import { facilityCells } from '../map/document.ts';
import { objectCells } from '../placed-assets/objects.ts';
import { layoutLevelCells } from '../floorplan/connection-layout.ts';
import { floorAt, floorConnections, floorNumber } from '../floorplan/floors.ts';
import { enclosedByWalls, roomAt } from '../floorplan/rooms.ts';
import type { Floorplan, PlanFixture, PlanWall } from '../floorplan/model.ts';
import { hasTrackCell } from '../track/geometry.ts';

import { planWallGeometry } from '../floorplan/render-cache.ts';
import { wallMetrics } from '../canvas/metrics.ts';

export const surfaces = ['地面・床', '壁・塀', '天井'] as const;
export const watts = [2, 5, 20, 60, 150, 400];
/**
 * LEDランプを基準にした明るさの目安を表示する。
 * @param equivalentLedWatts 同程度の明るさを持つLEDランプの消費電力（W）
 * @returns 明るさの表示名
 */
export function ledBrightnessLabel(equivalentLedWatts: number): string {
  return `${equivalentLedWatts} WのLEDランプ相当`;
}
export type Surface = (typeof surfaces)[number];
export interface Setting {
  name: string;
  surface: Surface;
  height?: number;
  watts: number;
}
export interface Preset extends Setting {
  id: string;
}
export type FaceInsets = Partial<Record<Edge, number>>;
export interface Mount {
  cell: Cell;
  edges: Edge[];
  insets: FaceInsets;
  capCenter?: Cell;
}
export interface Light extends Setting, Mount {
  id: string;
}
export const standard: Preset = { id: 'standard', name: '標準的な光源', surface: '地面・床', height: 140, watts: 20 };
export interface Candidate extends Mount {
  ceilingHeightCm?: number;
  indoor: boolean;
  ceilingIssue: string;
  occupied: boolean;
  wallInCell: boolean;
  fixtureWall: boolean;
  issue: string;
}

/**
 * 建具の実区間と、壁灯が接するセルの辺または壁端を照合する。
 * @param mount 壁面光源の位置
 * @param fixture 建具
 * @param wall 親壁
 * @param division 分割数
 * @returns 重なるか
 */
export function fixtureOverlapsMount(mount: Mount, fixture: PlanFixture, wall: PlanWall, division: number): boolean {
  const origin = position(wall.start, division);
  const a = position(fixture.start, division);
  const b = position(fixture.end, division);
  const vertical = a.x === b.x;
  const along = vertical ? 'y' : 'x';
  const across = vertical ? 'x' : 'y';
  const low = origin[along] + Math.min(a[along], b[along]);
  const high = origin[along] + Math.max(a[along], b[along]);
  const cell = mount.cell;
  const axis = origin[across];
  if (
    mount.capCenter &&
    mount.capCenter[along] >= low &&
    mount.capCenter[along] <= high &&
    Math.abs(mount.capCenter[across] - axis) <= wallMetrics(1, division).halfCells
  ) {
    return true;
  }
  if (cell[along] >= high || cell[along] + 1 <= low) {
    return false;
  }
  return (
    (axis === cell[across] && mount.edges.includes(vertical ? 'left' : 'top')) ||
    (axis === cell[across] + 1 && mount.edges.includes(vertical ? 'right' : 'bottom'))
  );
}

/**
 * 設置セルとカーソルに近い壁面を判定する。
 * @param view 図面
 * @param at 小数分割座標
 * @param root 編集施設の1階（全階の参照元）
 * @returns 設置候補
 */
export function candidate(view: MapDocument | Floorplan, at: Cell, root?: Floorplan): Candidate {
  const x = Math.floor(at.x);
  const y = Math.floor(at.y);
  const cell = { x, y };
  const value = key(x, y);
  const plan = 'walls' in view ? view : undefined;
  const edges: Edge[] = [];
  const basement = plan?.level === '地下1階';
  const building = root ?? plan;
  const level = plan && floorNumber(plan);
  const above = building && level !== undefined ? floorAt(building, level + 1) : undefined;
  const connections = building && level !== undefined ? floorConnections(building, level) : [];
  const material = plan?.floors[value];
  const underRoof =
    !!plan && (basement || (!!material && material !== 'hole') || !!roomAt(plan, cell) || enclosedByWalls(plan, cell));
  const indoor = !!plan && (plan.level !== '1階' || underRoof);
  const overhead = above?.floors[value];
  let ceilingIssue = '';
  if (!basement) {
    if (overhead === 'hole' || (above && !overhead && (roomAt(above, cell) || enclosedByWalls(above, cell)))) {
      ceilingIssue = '直上階の同じ位置に床材がないため、天井に設置できません。';
    } else if (!(overhead ? indoor : underRoof)) {
      ceilingIssue = '屋外には天井がありません。';
    }
  }
  const insets: FaceInsets = {};
  let capCenter: Cell | undefined;
  let wallInCell = false;
  let fixtureWall = false;
  if (plan) {
    const caps: Partial<Record<Edge, Cell>> = {};
    const half = wallMetrics(1, plan.division).halfCells;
    for (const wall of planWallGeometry(plan.walls, plan.division).values()) {
      const a = wall.start;
      const b = wall.end;
      const vertical = a.x === b.x;
      const startPad = wall.junctionStart ? half : 0;
      const endPad = wall.junctionEnd ? half : 0;
      const alongA = vertical ? a.y : a.x;
      const alongB = vertical ? b.y : b.x;
      const low = Math.min(alongA, alongB) - (alongA <= alongB ? startPad : endPad);
      const high = Math.max(alongA, alongB) + (alongA <= alongB ? endPad : startPad);
      const along = vertical ? y : x;
      const across = vertical ? x : y;
      const axis = vertical ? a.x : a.y;
      if (along < high && along + 1 > low && across < axis + half && across + 1 > axis - half) {
        wallInCell = true;
      }
      if (a.x === b.x && y >= Math.min(a.y, b.y) && y < Math.max(a.y, b.y)) {
        if (a.x === x) {
          insets.left = half;
        }
        if (a.x === x + 1) {
          insets.right = half;
        }
      }
      if (a.y === b.y && x >= Math.min(a.x, b.x) && x < Math.max(a.x, b.x)) {
        if (a.y === y) {
          insets.top = half;
        }
        if (a.y === y + 1) {
          insets.bottom = half;
        }
      }
      if (!wall.connectedStart) {
        cap(a, b);
      }
      if (!wall.connectedEnd) {
        cap(b, a);
      }
    }
    /**
     * 壁の自由端とセルが接する幅の中央を求める。
     * @param end 自由端
     * @param other 反対の端
     * @returns なし
     */
    function cap(end: Cell, other: Cell): void {
      let side: Edge;
      let center: Cell;
      if (end.x === other.x && Math.abs(at.x - end.x) <= half) {
        if (end.y < other.y && end.y === y + 1) {
          side = 'bottom';
        } else if (end.y > other.y && end.y === y) {
          side = 'top';
        } else {
          return;
        }
        center = { x: (Math.max(x, end.x - half) + Math.min(x + 1, end.x + half)) / 2, y: end.y };
      } else if (end.y === other.y && Math.abs(at.y - end.y) <= half) {
        if (end.x < other.x && end.x === x + 1) {
          side = 'right';
        } else if (end.x > other.x && end.x === x) {
          side = 'left';
        } else {
          return;
        }
        center = { x: end.x, y: (Math.max(y, end.y - half) + Math.min(y + 1, end.y + half)) / 2 };
      } else {
        return;
      }
      insets[side] ??= 0;
      caps[side] = center;
    }
    if (basement && plan.site.includes(value)) {
      if (!plan.site.includes(key(x - 1, y))) {
        insets.left ??= 0;
      }
      if (!plan.site.includes(key(x + 1, y))) {
        insets.right ??= 0;
      }
      if (!plan.site.includes(key(x, y - 1))) {
        insets.top ??= 0;
      }
      if (!plan.site.includes(key(x, y + 1))) {
        insets.bottom ??= 0;
      }
    }
    // 壁厚を除いた床面の中央で四分割し、壁と接する側からのみ吸着する。
    const midX = x + (1 + (insets.left ?? 0) - (insets.right ?? 0)) / 2;
    const midY = y + (1 + (insets.top ?? 0) - (insets.bottom ?? 0)) / 2;
    const sideX = at.x < midX ? 'left' : 'right';
    const sideY = at.y < midY ? 'top' : 'bottom';
    if (insets[sideX] !== undefined) {
      edges.push(sideX);
    }
    if (insets[sideY] !== undefined) {
      edges.push(sideY);
    }
    if (edges.length === 1 && insets[edges[0]] === 0) {
      capCenter = caps[edges[0]];
    }
    if (edges.length) {
      for (const fixture of plan.fixtures) {
        const parent = plan.walls.find(
          /**
           * 建具の親壁を特定する。
           * @param w 壁
           * @returns 一致するか
           */
          w => w.id === fixture.parentId,
        );
        if (parent && fixtureOverlapsMount({ cell, edges, insets, capCenter }, fixture, parent, plan.division)) {
          fixtureWall = true;
          break;
        }
      }
    }
  }
  const occupied = !!plan?.objects.some(
    /**
     * 家具・景観との重なりを調べる。
     * @param item 配置物
     * @returns 重なるか
     */
    item => objectCells(item, plan.division).includes(value),
  );
  const facilities = 'facilities' in view ? view.facilities : view.stations;
  let issue = '';
  if (x < 0 || y < 0 || x >= view.cols * view.division || y >= view.rows * view.division) {
    issue = '図面の範囲外です。';
  } else if (basement && !plan!.site.includes(value)) {
    issue = '未掘削の位置には設置できません。';
  } else if (
    view.stairs?.[value] ||
    (plan &&
      connections.some(
        /**
         * 編集階の占有セルを確認する。
         * @param c 階層接続
         * @returns 光源に重なるか
         */
        c => layoutLevelCells(c, floorNumber(plan), plan.division).includes(value),
      ))
  ) {
    issue = '階段・梯子に重なる位置には光源を設置できません。';
  } else if (view.paint[value] === 'water') {
    issue = '水域には設置できません。';
  } else if (
    facilities.some(
      /**
       * 敷地との重なりを調べる。
       * @param item 施設・駅
       * @returns 重なるか
       */
      item => facilityCells(item, view.division).includes(value),
    ) ||
    hasTrackCell(view, value)
  ) {
    issue = '施設・駅・線路には設置できません。';
  }
  return {
    cell,
    edges,
    insets,
    capCenter,
    ceilingHeightCm: building && level !== undefined ? cellCeiling(building, level, cell) : undefined,
    indoor,
    ceilingIssue,
    occupied,
    wallInCell,
    fixtureWall,
    issue,
  };
}

/**
 * プリセットと候補位置の適合を確認する。
 * @param setting 光源設定
 * @param target 設置候補
 * @returns エラーまたは空文字
 */
export function placementIssue(setting: Setting, target: Candidate): string {
  if (target.issue) {
    return target.issue;
  }
  if (setting.surface === '壁・塀' && !target.edges.length) {
    return '壁・塀に沿う位置を選択してください。';
  }
  if (setting.surface === '壁・塀' && target.fixtureWall) {
    return '戸・窓などの建具と重なる位置には壁面光源を設置できません。';
  }
  if (setting.surface === '地面・床' && target.wallInCell) {
    return '壁・塀がかかるセルには地面・床の光源を設置できません。';
  }
  if (setting.surface === '天井' && target.ceilingIssue) {
    return target.ceilingIssue;
  }
  if (setting.surface === '地面・床' && target.occupied) {
    return '家具・景観の真上には地面設置できません。';
  }
  if (setting.surface !== '天井' && target.indoor && (setting.height ?? 0) > 180) {
    return '屋内の設置高は180 cmまでです。';
  }
  return '';
}

/**
 * 配置済みの壁灯を設置側から指す座標を返す。
 * @param light 配置光源
 * @returns 辺を選べる分割セル座標
 */
export function lightPointer(light: Light): Cell {
  const { cell, edges, capCenter } = light;
  return {
    x: edges.includes('left') ? cell.x + 0.1 : edges.includes('right') ? cell.x + 0.9 : (capCenter?.x ?? cell.x + 0.5),
    y: edges.includes('top') ? cell.y + 0.1 : edges.includes('bottom') ? cell.y + 0.9 : (capCenter?.y ?? cell.y + 0.5),
  };
}

/**
 * 確定前の部屋図面で同伴光源の取り付け条件を検証する。
 * @param plan 配置先
 * @param moving 同伴光源
 * @param root 全階の参照元
 * @returns なし
 */
export function placeRoomLights(plan: Floorplan, moving: Light[] | undefined, root: Floorplan = plan): void {
  if (!moving?.length) {
    return;
  }
  for (const light of moving) {
    const target = candidate(plan, lightPointer(light), root);
    const issue = placementIssue(light, target);
    if (issue) {
      throw new Error(issue);
    }
    if (light.surface === '天井') {
      light.height = target.ceilingHeightCm;
    }
    if (light.surface === '壁・塀') {
      for (const edge of light.edges) {
        if (target.insets[edge] !== light.insets[edge]) {
          throw new Error('配置先に壁灯の取付面がありません。');
        }
      }
      if (
        light.capCenter &&
        (!target.capCenter || target.capCenter.x !== light.capCenter.x || target.capCenter.y !== light.capCenter.y)
      ) {
        throw new Error('配置先の壁端に光源を取り付けられません。');
      }
    }
  }
  plan.lights = [...(plan.lights ?? []), ...moving];
}
