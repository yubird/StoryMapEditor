/**
 * @file 建物の登録範囲と編集による所属の変化を判定する。
 * @see [建物の登録と構造選択](../../../docs/specs/L5/editor.structure-selection.md)
 */
import { enclosedByWalls, roomAt } from './rooms.ts';
import { ceilingHeight, MAX_CEILING_CM, MIN_CEILING_CM, scaleConfiguration } from '../fixture-presets/model.ts';
import type { Cell, CellKey } from '../../models/map.ts';
import type { StructureSelection } from './structure-selection.ts';
import type { Floorplan, PlanFixture } from './model.ts';
import { selectStructure } from './structure-selection.ts';
import type { MapDocument } from '../../models/map.ts';
import { allFloors, floorAt, floorNumber } from './floors.ts';
import { cell, center, key, position } from '../../utils/grid.ts';
import { objectCells } from '../placed-assets/objects.ts';
import { pillarCells } from './pillars.ts';

/** 1階を基準に登録した建物。範囲は最後に確認した時点のもの。 */
export interface PlanBuilding {
  id: string;
  name: string;
  subtitle: string;
  ceilingHeightCm?: number;
  anchor: Cell;
  anchorWallId?: string;
  selection: StructureSelection;
  needsReview: boolean;
  fontSize: number;
  label: Cell;
}

/**
 * 壁の所属棟に設定された天井高を返す。
 * @param root 1階
 * @param level 階番号
 * @param wallId 親壁
 * @returns 天井高cm
 */
export function wallCeiling(root: Floorplan, level: number, wallId: string): number {
  for (const building of root.buildings ?? []) {
    if (building.selection.levels[level]?.walls.includes(wallId)) {
      return ceilingHeight(building.ceilingHeightCm);
    }
  }
  return ceilingHeight();
}

/**
 * 隣接床や棟の登録にかかわらず、親が塀の戸を識別する。
 * @param plan 対象階
 * @param fixture 建具
 * @returns 塀の戸か
 */
export function isFenceDoor(plan: Floorplan, fixture: PlanFixture): boolean {
  return (
    fixture.kind === 'door' &&
    plan.walls.some(
      /**
       * 親の種類を照合する。
       * @param wall 壁または塀
       * @returns 親の塀か
       */
      wall => wall.id === fixture.parentId && wall.kind === 'fence',
    )
  );
}

/**
 * 建具位置の天井を調べる。屋外は実寸で扱う。
 * @param root 1階
 * @param plan 編集階
 * @param fixture 建具
 * @returns 天井高、屋外ならnull
 */
export function fixtureCeilingAt(root: Floorplan, plan: Floorplan, fixture: PlanFixture): number | null {
  if (isFenceDoor(plan, fixture)) {
    return null;
  }
  const level = floorNumber(plan);
  for (const building of root.buildings ?? []) {
    if (building.selection.levels[level]?.walls.includes(fixture.parentId)) {
      return ceilingHeight(building.ceilingHeightCm);
    }
  }
  if (level !== 1) {
    return ceilingHeight();
  }
  const wall = plan.walls.find(
    /**
     * 親壁を取得する。
     * @param item 壁
     * @returns 親か
     */
    item => item.id === fixture.parentId,
  );
  if (!wall) {
    return null;
  }
  const origin = position(wall.start, plan.division);
  const a = position(fixture.start, plan.division);
  const b = position(fixture.end, plan.division);
  const x = Math.floor(origin.x + (a.x + b.x) / 2);
  const y = Math.floor(origin.y + (a.y + b.y) / 2);
  for (const at of [{ x, y }, a.x === b.x ? { x: x - 1, y } : { x, y: y - 1 }]) {
    const floor = plan.floors[key(at.x, at.y)];
    if ((floor && floor !== 'hole') || roomAt(plan, at) || enclosedByWalls(plan, at)) {
      return ceilingHeight();
    }
  }
  return null;
}

export interface FixtureHeightIssue {
  level: number;
  fixtureId: string;
  kind: PlanFixture['kind'];
  topCm: number;
  ceilingCm: number;
}

/**
 * 実際の所属と屋内外から、指定階で上端が収まらない建具を集める。
 * @param root 建物登録を持つ1階
 * @param floor 対象階
 * @returns 超過した建具とその実寸
 */
export function fixtureHeightIssues(root: Floorplan, floor: Floorplan): FixtureHeightIssue[] {
  const issues: FixtureHeightIssue[] = [];
  for (const fixture of floor.fixtures) {
    const config = fixture.configuration;
    if (!config) {
      continue;
    }
    const topCm = config.sillHeightCm + config.openingHeightCm;
    if (topCm <= MIN_CEILING_CM) {
      continue;
    }
    const ceilingCm = fixtureCeilingAt(root, floor, fixture) ?? MAX_CEILING_CM;
    if (topCm > ceilingCm) {
      issues.push({ level: floorNumber(floor), fixtureId: fixture.id, kind: fixture.kind, topCm, ceilingCm });
    }
  }
  return issues;
}

/**
 * セルの所属棟に設定された天井高を返す。
 * @param root 1階
 * @param level 階番号
 * @param at 分割セル
 * @returns 天井高cm
 */
export function cellCeiling(root: Floorplan, level: number, at: Cell): number {
  const direct = buildingAt(root, level, at);
  if (direct) {
    return ceilingHeight(direct.ceilingHeightCm);
  }
  const room = floorAt(root, level)?.rooms.find(
    /**
     * セルを含む部屋を探す。
     * @param item 部屋
     * @returns セルを含むか
     */
    item => item.cells.includes(key(at.x, at.y)),
  );
  if (room) {
    for (const building of root.buildings ?? []) {
      if (building.selection.levels[level]?.rooms.includes(room.id)) {
        return ceilingHeight(building.ceilingHeightCm);
      }
    }
  }
  const plan = floorAt(root, level);
  if (root.buildings?.length && plan && enclosedByWalls(plan, at)) {
    for (const building of root.buildings ?? []) {
      const registered = new Set(building.selection.levels[level]?.walls);
      const walls = plan.walls.filter(
        /**
         * 所属棟の壁をたどる。
         * @param wall 壁
         * @returns 登録壁か
         */
        wall => registered.has(wall.id),
      );
      if (walls.length && enclosedByWalls({ division: plan.division, walls }, at)) {
        return ceilingHeight(building.ceilingHeightCm);
      }
    }
  }
  return ceilingHeight();
}

/**
 * 登録・範囲更新・天井高編集に伴う配置寸法を下書きに反映する。
 * @param before 更新前
 * @param after 建物更新後の下書き
 * @param selection 確定する範囲
 * @param operation 変更の種類
 * @returns 実寸指定の建具が確認対象か
 */
export function reconcileBuildingHeights(
  before: Floorplan,
  after: Floorplan,
  selection: StructureSelection,
  operation: 'register' | 'range' | 'height' = 'range',
): boolean {
  let confirm = false;
  for (const plan of allFloors(after)) {
    const level = floorNumber(plan);
    for (const fixture of plan.fixtures) {
      const config = fixture.configuration;
      if (!config || isFenceDoor(plan, fixture)) {
        continue;
      }
      const old = wallCeiling(before, level, fixture.parentId);
      const next = wallCeiling(after, level, fixture.parentId);
      const included = selection.levels[level]?.walls.includes(fixture.parentId);
      const top = config.sillHeightCm + config.openingHeightCm;
      const fixed = config.fitToCeiling === false;
      if (operation === 'height' && (!included || (fixed && top <= next))) {
        continue;
      }
      if (operation === 'height' && fixed && included) {
        confirm = true;
      }
      if (operation === 'range' && fixed) {
        if (included && top > next) {
          confirm = true;
        }
        continue;
      }
      if (old === next && (!included || top <= next)) {
        continue;
      }
      if ((included || (operation === 'range' && old !== next)) && (operation === 'height' || !fixed)) {
        fixture.configuration = scaleConfiguration(fixture.kind, config, next, Math.max(old, top));
      } else if (top > (fixtureCeilingAt(after, plan, fixture) ?? 300)) {
        throw new Error('建具の実寸が変更後の天井高を超えます。先に建具の寸法を変更してください。');
      }
    }
    for (const light of plan.lights ?? []) {
      if (light.surface !== '天井') {
        continue;
      }
      const height = cellCeiling(after, level, light.cell);
      if (operation !== 'height' || height !== cellCeiling(before, level, light.cell)) {
        light.height = height;
      }
    }
  }
  return confirm;
}

/**
 * 1階の通常床を優先し、穴を避けた範囲内の中央に名称を置く。
 * @param root 1階
 * @param selection 登録範囲
 * @returns 名称の分割座標
 */
export function buildingLabelCenter(root: Floorplan, selection: StructureSelection): Cell {
  const part = selection.levels[1];
  const cells = new Set<CellKey>();
  for (const at of part?.floors ?? []) {
    if (root.floors[at] && root.floors[at] !== 'hole') {
      cells.add(at);
    }
  }
  if (!cells.size) {
    for (const room of root.rooms) {
      if (part?.rooms.includes(room.id)) {
        for (const at of room.cells) {
          cells.add(at);
        }
      }
    }
  }
  if (!cells.size) {
    for (const at of buildingCells(root, selection, 1)) {
      cells.add(at);
    }
  }
  return position(center([...cells], root.division), root.division);
}

/**
 * 確認済み範囲だけを操作対象として返す。
 * @param building 建物
 * @returns 登録範囲
 */
export function confirmedBuildingSelection(building: PlanBuilding): StructureSelection {
  if (building.needsReview) {
    throw new Error('建物の範囲を確認・更新してください。');
  }
  return structuredClone(building.selection);
}

interface BuildingSeed {
  at: Cell;
  wallId?: string;
  pillarId?: string;
}

/**
 * 現在も残る登録要素から、範囲更新の出発点を決める。
 * @param root 敷地の1階
 * @param building 前回確定した建物
 * @returns 探索する位置と構造要素
 */
export function buildingSeed(
  root: Floorplan,
  building: Pick<PlanBuilding, 'anchor' | 'anchorWallId' | 'selection'>,
): BuildingSeed {
  const part = building.selection.levels[1];
  const origin = building.anchor;
  const originalFloor = key(Math.floor(origin.x), Math.floor(origin.y));
  if (!building.anchorWallId && root.floors[originalFloor] && part?.floors.includes(originalFloor)) {
    return { at: origin };
  }

  let nearest: BuildingSeed | undefined;
  let distance = Infinity;
  /**
   * 等距離なら図面の上、次に左の位置を優先する。
   * @param seed 登録範囲に残った候補
   * @returns なし
   */
  function consider(seed: BuildingSeed): void {
    const { x, y } = seed.at;
    const d = (x - origin.x) ** 2 + (y - origin.y) ** 2;
    if (d < distance || (d === distance && nearest && (y < nearest.at.y || (y === nearest.at.y && x < nearest.at.x)))) {
      nearest = seed;
      distance = d;
    }
  }
  for (const value of part?.floors ?? []) {
    if (root.floors[value]) {
      consider({ at: cell(value) });
    }
  }
  const walls = new Set(part?.walls);
  for (const wall of root.walls) {
    if (wall.kind === 'fence' || !walls.has(wall.id)) {
      continue;
    }
    const a = position(wall.start, root.division);
    const b = position(wall.end, root.division);
    const at = {
      x: Math.max(Math.min(a.x, b.x), Math.min(origin.x, Math.max(a.x, b.x))),
      y: Math.max(Math.min(a.y, b.y), Math.min(origin.y, Math.max(a.y, b.y))),
    };
    if (wall.id === building.anchorWallId) {
      return { at: origin, wallId: wall.id };
    }
    consider({ at, wallId: wall.id });
  }
  const pillars = new Set(part?.pillars);
  for (const pillar of root.pillars ?? []) {
    if (pillars.has(pillar.id)) {
      consider({ at: position(pillar.origin, root.division), pillarId: pillar.id });
    }
  }
  if (!nearest) {
    throw new Error('前回登録した1階の床・壁・柱が残っていないため、建物の範囲を更新できません。');
  }
  return nearest;
}

/**
 * 登録範囲に残った1階の構造から建物の候補を取得する。
 * @param root 敷地の1階
 * @param building 建物
 * @returns 検出範囲
 */
export function detectBuilding(root: Floorplan, building: PlanBuilding): StructureSelection {
  const seed = buildingSeed(root, building);
  return selectStructure(root, 1, seed.at, seed.wallId, seed.pillarId)!;
}

/**
 * 別の建物との構造要素の共有を調べる。
 * @param selection 再検出範囲
 * @param building 比較先
 * @returns 接続しているか
 */
export function connectsBuilding(selection: StructureSelection, building: PlanBuilding): boolean {
  for (const [level, selected] of Object.entries(selection.levels)) {
    const registered = building.selection.levels[Number(level)];
    if (!registered) {
      continue;
    }
    for (const kind of ['floors', 'walls', 'pillars'] as const) {
      const ids = new Set(registered[kind]);
      for (const id of selected[kind]) {
        if (ids.has(id)) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * 範囲の更新を確定し、明示的に指定された建物だけを併合する。
 * @param root 1階
 * @param id 更新する建物
 * @param mergeIds 併合を承認した建物ID
 * @param candidate 確認済みの候補、省略時は再探索
 * @returns なし
 */
export function updateBuilding(
  root: Floorplan,
  id: string,
  mergeIds: readonly string[] = [],
  candidate?: StructureSelection,
): void {
  const building = root.buildings?.find(
    /**
     * 対象IDを照合する。
     * @param item 建物
     * @returns 一致か
     */
    item => item.id === id,
  );
  if (!building) {
    throw new Error('建物が見つかりません。');
  }
  const seed = buildingSeed(root, building);
  const selection = candidate ?? selectStructure(root, 1, seed.at, seed.wallId, seed.pillarId)!;
  const merged = new Set(mergeIds);
  for (const other of root.buildings ?? []) {
    if (other.id !== id && connectsBuilding(selection, other) && !merged.has(other.id)) {
      throw new Error(`建物「${other.name}」に接続しています。接続の解消または併合が必要です。`);
    }
  }
  for (const mergeId of merged) {
    const other = root.buildings?.find(
      /**
       * 併合相手を照合する。
       * @param item 建物
       * @returns 一致か
       */
      item => item.id === mergeId,
    );
    if (!other || other.id === id || !connectsBuilding(selection, other)) {
      throw new Error('併合対象が現在の構造と一致しません。');
    }
  }
  validateBuildingOverlap(root, selection, new Set([id, ...mergeIds]));
  let height = ceilingHeight(building.ceilingHeightCm);
  for (const other of root.buildings ?? []) {
    if (merged.has(other.id)) {
      height = Math.max(height, ceilingHeight(other.ceilingHeightCm));
    }
  }
  if (mergeIds.length) {
    building.ceilingHeightCm = height;
  }
  building.anchor = { ...seed.at };
  if (seed.wallId) {
    building.anchorWallId = seed.wallId;
  } else {
    delete building.anchorWallId;
  }
  building.selection = selection;
  building.needsReview = false;
  root.buildings = root.buildings!.filter(
    /**
     * 併合した登録を除く。
     * @param item 建物
     * @returns 残すか
     */
    item => !merged.has(item.id),
  );
}

/**
 * 登録範囲のセルと壁沿いのセルを得る。
 * @param root 1階
 * @param selection 構造範囲
 * @param level 対象階
 * @returns 占有セル
 */
export function buildingCells(root: Floorplan, selection: StructureSelection, level: number): Set<CellKey> {
  const selected = selection.levels[level];
  const plan = floorAt(root, level);
  const result = new Set<CellKey>([...(selected?.floors ?? []), ...(selected?.site ?? [])]);
  if (!selected || !plan) {
    return result;
  }
  for (const pillar of plan.pillars ?? []) {
    if (selected.pillars.includes(pillar.id)) {
      for (const at of pillarCells(pillar, root.division)) {
        result.add(at);
      }
    }
  }
  for (const wall of plan.walls) {
    if (selected.walls.includes(wall.id)) {
      const a = position(wall.start, root.division);
      const b = position(wall.end, root.division);
      const dx = Math.sign(b.x - a.x);
      const dy = Math.sign(b.y - a.y);
      const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      for (let i = 0; i < length; i++) {
        const x = a.x + i * dx;
        const y = a.y + i * dy;
        const sides = dx
          ? [key(Math.min(x, x + dx), y - 1), key(Math.min(x, x + dx), y)]
          : [key(x - 1, Math.min(y, y + dy)), key(x, Math.min(y, y + dy))];
        if (
          !sides.some(
            /**
             * 既存の選択床側を探す。
             * @param at セル
             * @returns 床側か
             */
            at => result.has(at),
          )
        ) {
          for (const at of sides) {
            const p = cell(at);
            if (p.x >= 0 && p.y >= 0 && p.x < root.cols * root.division && p.y < root.rows * root.division) {
              result.add(at);
            }
          }
        }
      }
    }
  }
  return result;
}
/**
 * 全階を平面に投影し他建物との重なりを検査する。
 * @param root 1階
 * @param selection 候補範囲
 * @param excluded 比較対象から除く建物ID
 * @returns なし
 */
export function validateBuildingOverlap(
  root: Floorplan,
  selection: StructureSelection,
  excluded: ReadonlySet<string> = new Set(),
): void {
  const cells = new Set<CellKey>();
  for (const level of Object.keys(selection.levels)) {
    for (const at of buildingCells(root, selection, Number(level))) {
      cells.add(at);
    }
  }
  for (const other of root.buildings ?? []) {
    if (excluded.has(other.id)) {
      continue;
    }
    for (const level of Object.keys(other.selection.levels)) {
      for (const at of buildingCells(root, other.selection, Number(level))) {
        if (cells.has(at)) {
          throw new Error(`建物「${other.name}」の範囲と平面上で重なっています。`);
        }
      }
    }
  }
}
/**
 * 選択地点が前回の登録範囲に属する建物を得る。
 * @param root 1階
 * @param level 選択階
 * @param at 地点
 * @param wallId 壁ID
 * @returns 建物またはundefined
 */
export function buildingAt(root: Floorplan, level: number, at: Cell, wallId?: string): PlanBuilding | undefined {
  const value = key(Math.floor(at.x), Math.floor(at.y));
  for (const building of root.buildings ?? []) {
    const part = building.selection.levels[level];
    if (part && (part.floors.includes(value) || part.site.includes(value) || (wallId && part.walls.includes(wallId)))) {
      return building;
    }
  }
  return undefined;
}
// 戸と窓の所属は親壁で決まる。建具だけの編集では接続範囲を変えない。
const membershipGroups = ['walls', 'pillars', 'objects', 'rooms', 'labels'] as const;
type MembershipItem = NonNullable<Floorplan[(typeof membershipGroups)[number]]>[number];

/**
 * 表示設定を除き、IDごとに建物への所属に関わる部分を比較する。
 * @param item 階の構成要素
 * @returns 比較対象
 */
function membershipShape(item: MembershipItem): string {
  if ('cells' in item) {
    return JSON.stringify('origin' in item ? [item.origin, item.cells, item.rectTrim] : item.cells);
  }
  return JSON.stringify(item);
}

/**
 * 編集で変わった要素のセルを収集する。
 * @param old 編集前階
 * @param next 編集後階
 * @returns 変更セル
 */
function changedCells(old: Floorplan | undefined, next: Floorplan | undefined): Set<CellKey> {
  const result = new Set<CellKey>();
  if (!old && !next) {
    return result;
  }
  if (old?.level === '地下1階' || next?.level === '地下1階') {
    const previous = new Set(old?.site ?? []);
    const current = new Set(next?.site ?? []);
    for (const at of previous) {
      if (!current.has(at)) {
        result.add(at);
      }
    }
    for (const at of current) {
      if (!previous.has(at)) {
        result.add(at);
      }
    }
  }
  for (const kind of ['floors'] as const) {
    for (const at of new Set([...Object.keys(old?.[kind] ?? {}), ...Object.keys(next?.[kind] ?? {})])) {
      if (old?.[kind][at as CellKey] !== next?.[kind][at as CellKey]) {
        result.add(at as CellKey);
      }
    }
  }
  for (const kind of membershipGroups) {
    const previous = new Map<string, string>();
    for (const item of old?.[kind] ?? []) {
      previous.set(item.id, membershipShape(item));
    }
    const current = new Map<string, string>();
    for (const item of next?.[kind] ?? []) {
      current.set(item.id, membershipShape(item));
    }
    for (const id of new Set([...previous.keys(), ...current.keys()])) {
      if (previous.get(id) !== current.get(id)) {
        for (const plan of [old, next]) {
          if (!plan) {
            continue;
          }
          if (kind === 'walls') {
            const wall = plan.walls.find(
              /**
               * 壁を照合する。
               * @param item 壁
               * @returns 一致か
               */
              item => item.id === id,
            );
            if (!wall || wall.kind === 'fence') {
              continue;
            }
            const a = position(wall.start, plan.division);
            const b = position(wall.end, plan.division);
            const dx = Math.sign(b.x - a.x);
            const dy = Math.sign(b.y - a.y);
            const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
            for (let i = 0; i <= length; i++) {
              const x = a.x + dx * i;
              const y = a.y + dy * i;
              for (const value of [key(x, y), key(x - 1, y), key(x, y - 1), key(x - 1, y - 1)]) {
                result.add(value);
              }
            }
          } else if (kind === 'pillars') {
            for (const item of plan.pillars ?? []) {
              if (item.id === id) {
                for (const value of pillarCells(item, plan.division)) {
                  result.add(value);
                }
              }
            }
          } else if (kind === 'objects') {
            for (const item of plan.objects) {
              if (item.id === id) {
                for (const value of objectCells(item, plan.division)) {
                  result.add(value);
                }
              }
            }
          } else {
            for (const item of plan[kind] ?? []) {
              if (item.id === id) {
                for (const value of item.cells) {
                  result.add(value);
                }
              }
            }
          }
        }
      }
    }
  }
  return result;
}
/**
 * 局所的な編集箇所と登録範囲を比較し再探索せず確認待ちにする。
 * @param before 編集前
 * @param after 編集後
 * @param affectedIds 再判定する棟IDの収集先
 * @param pending 未算出の棟
 * @returns 新たな確認待ちがあるか
 */
export function reviewEditedBuildings(
  before: MapDocument,
  after: MapDocument,
  affectedIds?: Set<string>,
  pending?: ReadonlyMap<string, unknown>,
): boolean {
  let changed = false;
  for (const facility of after.facilities) {
    const root = facility.floorplan;
    const old = before.facilities.find(
      /**
       * 元施設を探す。
       * @param item 施設
       * @returns 一致か
       */
      item => item.id === facility.id,
    )?.floorplan;
    if (!root?.buildings?.length || !old || old === root) {
      continue;
    }
    // 描画域の行列変更は全階の空白に限定され、登録範囲も座標補正済みなので確認状態を維持する。
    if (root.division === old.division && (root.cols !== old.cols || root.rows !== old.rows)) {
      continue;
    }
    const changes = new Map<number, Set<CellKey>>();
    for (const floor of [...allFloors(old), ...allFloors(root)]) {
      const level = floorNumber(floor);
      if (!changes.has(level)) {
        changes.set(level, changedCells(floorAt(old, level), floorAt(root, level)));
      }
    }
    const previousConnections = new Map<string, string>();
    const currentConnections = new Map<string, string>();
    for (const connection of old.connections ?? []) {
      previousConnections.set(connection.id, JSON.stringify(connection));
    }
    for (const connection of root.connections ?? []) {
      currentConnections.set(connection.id, JSON.stringify(connection));
    }
    for (const plan of [old, root]) {
      for (const connection of plan.connections ?? []) {
        if (previousConnections.get(connection.id) === currentConnections.get(connection.id)) {
          continue;
        }
        for (const level of [connection.sourceLevel, connection.target]) {
          const set = changes.get(level) ?? new Set<CellKey>();
          const x = Math.floor(connection.origin.x * root.division);
          const y = Math.floor(connection.origin.y * root.division);
          set.add(key(x, y));
          changes.set(level, set);
        }
      }
    }

    // 未算出の増築部分は前回の登録範囲外まで延びるため、構造が変わったら結果を再利用しない。
    let structuralEdit = false;
    for (const values of changes.values()) {
      if (values.size) {
        structuralEdit = true;
      }
    }
    for (const building of root.buildings) {
      const previous = old.buildings?.find(
        /**
         * 元登録を探す。
         * @param item 建物
         * @returns 一致か
         */
        item => item.id === building.id,
      );
      if (!previous || JSON.stringify(previous) !== JSON.stringify(building)) {
        continue;
      }
      let affected = root.division !== old.division || (structuralEdit && !!pending?.has(building.id));
      for (const [level, values] of changes) {
        if (!values.size) {
          continue;
        }
        const cells = buildingCells(old, previous.selection, level);
        for (const value of values) {
          const at = cell(value);
          for (const near of [
            value,
            key(at.x - 1, at.y),
            key(at.x + 1, at.y),
            key(at.x, at.y - 1),
            key(at.x, at.y + 1),
          ]) {
            if (cells.has(near)) {
              affected = true;
            }
          }
        }
      }
      if (affected) {
        affectedIds?.add(building.id);
        if (!building.needsReview) {
          building.needsReview = true;
          changed = true;
        }
      }
    }
  }
  return changed;
}

/**
 * 元の登録範囲から接続が失われた要素を階ごとに得る。
 * @param before 元範囲
 * @param after 再検出範囲
 * @returns 切り離された範囲
 */
export function disconnectedSelection(before: StructureSelection, after: StructureSelection): StructureSelection {
  const result: StructureSelection = { levels: {}, connections: [], count: 0 };
  for (const [level, part] of Object.entries(before.levels)) {
    const next = after.levels[Number(level)];
    const lost: StructureSelection['levels'][number] = {
      floors: [],
      walls: [],
      objects: [],
      pillars: [],
      rooms: [],
      labels: [],
      site: [],
    };
    for (const kind of ['floors', 'walls', 'objects', 'pillars', 'rooms', 'labels', 'site'] as const) {
      const kept = new Set(next?.[kind] ?? []);
      for (const id of part[kind]) {
        if (!kept.has(id)) {
          (lost[kind] as string[]).push(id);
          result.count++;
        }
      }
    }
    result.levels[Number(level)] = lost;
  }
  const kept = new Set(after.connections);
  for (const id of before.connections) {
    if (!kept.has(id)) {
      result.connections.push(id);
    }
  }
  return result;
}
