/**
 * @file 間取りを復元し、各階の構造と高さを検証する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import { cloneDrawing, tileLayer } from '../../models/tile-layer.ts';
import { cellCeiling, fixtureHeightIssues } from './buildings.ts';
import { candidate, lightPointer } from '../lights/model.ts';
import { ceilingHeight } from '../fixture-presets/model.ts';
import { parseTunnels } from '../tunnel/persistence.ts';
import { parseTrackLines, validateTrackLines } from '../track/persistence.ts';
import { supportsStairs } from '../brush/terrain-brush.ts';
import { MIN_FONT_SIZE } from '../labels/defaults.ts';
import { validatePillars } from './pillars.ts';
import { normalizeObject } from '../placed-assets/objects.ts';
import { readSubtitle } from '../labels/subtitle.ts';
import { validateFixtureSettings } from './fixture-materials.ts';
import { readRangeAppearance } from '../labels/appearance.ts';
import { readWriting } from '../labels/writing.ts';
import { PLAN_MIN_SIZE, PLAN_MAX_SIZE } from './limits.ts';
import { validObjectColor, type PlanObject } from '../placed-assets/objects.ts';
import { allFloors, floorNumber, MAX_FLOOR } from './floors.ts';
import { validateLevels } from './levels.ts';
import type { LevelConnection } from './model.ts';
import { validatePlanEntrances } from './entrances.ts';
import { parsePlacedAsset } from '../placed-assets/persistence.ts';
import { stationOccupancyError } from '../placed-assets/facility-placement.ts';
import { landscape } from './environment.ts';
import { PAINTS } from '../../models/map.ts';
import { FIXTURE_MATERIALS, type FixtureMaterialId } from './fixture-materials.ts';
import type { CellKey, Division, Edge, GridPoint, MapDocument } from '../../models/map.ts';
import { bounds, cell, key, position } from '../../utils/grid.ts';
import { fixtureOffsets, wallLength } from './document.ts';
import { FLOOR_MATERIALS, type FloorMaterial, type Floorplan, type PlanFixture, type PlanWall } from './model.ts';
import { parseFixtureSettings } from '../fixture-presets/fixture.ts';
import { parseFloorFixtures } from '../fixture-presets/floorplan.ts';

/**
 * 保存オブジェクトを検証する。
 * @param value 値
 * @returns オブジェクト
 */
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('間取りデータが不正です。');
  }
  return value as Record<string, unknown>;
}
/**
 * 有限数値と範囲を検証する。
 * @param value 値
 * @param min 最小
 * @param max 最大
 * @returns 数値
 */
function number(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error('間取りの数値が不正です。');
  }
  return value;
}
/**
 * 整数を検証する。
 * @param value 値
 * @param min 最小
 * @param max 最大
 * @returns 整数
 */
function integer(value: unknown, min: number, max: number): number {
  const result = number(value, min, max);
  if (!Number.isInteger(result)) {
    throw new Error('間取りの整数が不正です。');
  }
  return result;
}
/**
 * 短い文字列を検証する。
 * @param value 値
 * @returns 文字列
 */
function text(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 300) {
    throw new Error('間取りの文字列が不正です。');
  }
  return value;
}
/**
 * 配列を検証する。
 * @param value 値
 * @param max 要素上限
 * @returns 配列
 */
function array(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) {
    throw new Error('間取りの要素数が不正です。');
  }
  return value;
}
/**
 * セルキーを検証する。
 * @param value 値
 * @param plan 間取り
 * @returns セルキー
 */
function readCell(value: unknown, plan: Floorplan): CellKey {
  if (typeof value !== 'string' || !/^\d+,\d+$/.test(value)) {
    throw new Error('間取りのセルが不正です。');
  }
  const p = cell(value as CellKey);
  integer(p.x, 0, plan.cols * plan.division - 1);
  integer(p.y, 0, plan.rows * plan.division - 1);
  return value as CellKey;
}
/**
 * 境界または相対のグリッド座標を検証する。
 * @param value 値
 * @param plan 間取り
 * @param relative 相対座標
 * @param floating ラベルの小数位置を許すか
 * @returns 点
 */
function readPoint(value: unknown, plan: Floorplan, relative = false, floating = false): GridPoint {
  const p = object(value);
  const n = plan.division;
  const result = {
    X: integer(p.X, relative ? -plan.cols : 0, plan.cols),
    Y: integer(p.Y, relative ? -plan.rows : 0, plan.rows),
    SX: floating ? number(p.SX, 0, n - Number.EPSILON) : integer(p.SX, 0, n - 1),
    SY: floating ? number(p.SY, 0, n - Number.EPSILON) : integer(p.SY, 0, n - 1),
  };
  const at = position(result, n);
  if (floating && (result.SX >= n || result.SY >= n || at.x >= plan.cols * n || at.y >= plan.rows * n)) {
    throw new Error('名称の表示位置が範囲外です。');
  }
  if (at.x > plan.cols * n || at.y > plan.rows * n) {
    throw new Error('間取りの点が範囲外です。');
  }
  return result;
}
/**
 * 保存データの構造と配置の整合性を検証する。
 * @param value 保存値
 * @param underground 地下または上層の階番号
 * @returns 検証済み間取り
 */
export function parseFloorplan(value: unknown, underground: boolean | number = false): Floorplan {
  return buildFloorplan(value, underground, true);
}

/**
 * 検証済みの保存データから編集モデルを構築する。配置の全体検証は繰り返さない。
 * @param value 検証済み保存値
 * @returns 編集モデル
 */
export function restoreFloorplan(value: unknown): Floorplan {
  return buildFloorplan(value, false, false);
}

/**
 * 保存データを階ごとにモデル化する。
 * @param value 保存値
 * @param underground 地下を読む真偽値、または上層の階番号
 * @param validate 配置の全体検証を行うか
 * @returns 間取り
 */
function buildFloorplan(value: unknown, underground: boolean | number, validate: boolean): Floorplan {
  const raw = object(value);
  const expected = typeof underground === 'number' ? `${underground}階` : underground ? '地下1階' : '1階';
  if (
    typeof underground === 'number' &&
    (!Number.isInteger(underground) || underground < 2 || underground > MAX_FLOOR)
  ) {
    throw new Error('階数上限を超えています。');
  }
  if (
    raw.level !== expected ||
    raw.cellMeters !== 1 ||
    ![1, 2, 4].includes(raw.division as number) ||
    typeof raw.inherited !== 'boolean'
  ) {
    throw new Error('間取りの階層・縮尺・分割が不正です。');
  }
  const plan: Floorplan = {
    id: text(raw.id),
    level: expected as Floorplan['level'],
    cellMeters: 1,
    cols: integer(raw.cols, PLAN_MIN_SIZE, PLAN_MAX_SIZE),
    rows: integer(raw.rows, PLAN_MIN_SIZE, PLAN_MAX_SIZE),
    division: raw.division as Division,
    site: [],
    paint: {},
    tracks: {},
    stations: [],
    objects: [],
    floors: {},
    rooms: [],
    walls: [],
    fixtures: [],
    entrances: [],
    inherited: raw.inherited,
  };
  plan.trackLines = parseTrackLines(raw.trackLines, plan);
  const max = plan.cols * plan.rows * plan.division ** 2;
  for (const item of array(raw.site, max)) {
    plan.site.push(readCell(item, plan));
  }
  if (new Set(plan.site).size !== plan.site.length) {
    throw new Error('敷地セルが重複しています。');
  }
  if ('walkable' in raw) {
    throw new Error('間取りには通行可能域を保存できません。');
  }
  const floors = tileLayer(raw.floors);
  if (floors) {
    floors.visit(
      /**
       * 編集モデルの範囲と床材を検証する。
       * @param x 列
       * @param y 行
       * @param id 床材
       * @returns なし
       */
      (x, y, id) => {
        if (
          x < 0 ||
          y < 0 ||
          x >= plan.cols * plan.division ||
          y >= plan.rows * plan.division ||
          (id !== 'hole' && !Object.hasOwn(FLOOR_MATERIALS, id))
        ) {
          throw new Error('床素材が不正です。');
        }
      },
    );
    plan.floors = cloneDrawing(raw.floors) as typeof plan.floors;
  } else {
    for (const [value, state] of Object.entries(object(raw.floors))) {
      const at = readCell(value, plan);
      if (typeof state !== 'string' || (state !== 'hole' && !Object.hasOwn(FLOOR_MATERIALS, state))) {
        throw new Error('床素材が不正です。');
      }
      plan.floors[at] = state as FloorMaterial;
    }
  }
  const terrain = tileLayer(raw.paint);
  if (terrain) {
    terrain.visit(
      /**
       * 編集可能な地形を検証する。
       * @param x 列
       * @param y 行
       * @param id 地形
       * @returns なし
       */
      (x, y, id) => {
        if (
          x < 0 ||
          y < 0 ||
          x >= plan.cols * plan.division ||
          y >= plan.rows * plan.division ||
          id === 'mountain' ||
          !Object.hasOwn(PAINTS, id)
        ) {
          throw new Error('地形が不正です。');
        }
      },
    );
    plan.paint = cloneDrawing(raw.paint) as typeof plan.paint;
  } else {
    for (const [value, paint] of Object.entries(object(raw.paint))) {
      if (typeof paint !== 'string' || paint === 'mountain' || !Object.hasOwn(PAINTS, paint)) {
        throw new Error('地形が不正です。');
      }
      plan.paint[readCell(value, plan)] = paint as keyof typeof PAINTS;
    }
  }
  if (raw.stairs !== undefined) {
    plan.stairs = {};
  }
  for (const [value, direction] of Object.entries(object(raw.stairs ?? {}))) {
    const at = readCell(value, plan);
    if (
      (direction !== 'horizontal' && direction !== 'vertical') ||
      !supportsStairs(plan.paint[at]) ||
      plan.level !== '1階'
    ) {
      throw new Error('段差の向き・下地が不正です。');
    }
    plan.stairs![at] = direction;
  }
  for (const [value, state] of Object.entries(object(raw.tracks ?? {}))) {
    const track = object(state);
    if (track.kind !== 'single' && track.kind !== 'double') {
      throw new Error('線路の設定が不正です。');
    }
    if (track.point !== undefined && typeof track.point !== 'boolean') {
      throw new Error('線路ポイントの設定が不正です。');
    }
    plan.tracks[readCell(value, plan)] = {
      kind: track.kind,
      ...(track.point === undefined ? {} : { point: track.point }),
    };
  }
  const ids = new Set<string>();
  for (const item of array(raw.walls, 100000)) {
    const w = object(item);
    if (w.kind !== 'wall' && w.kind !== 'fence') {
      throw new Error('壁の種類が不正です。');
    }
    const wall: PlanWall = {
      id: text(w.id),
      kind: w.kind,
      start: readPoint(w.start, plan),
      end: readPoint(w.end, plan),
    };
    const a = position(wall.start, plan.division);
    const b = position(wall.end, plan.division);
    if ((a.x !== b.x && a.y !== b.y) || !wallLength(wall, plan.division) || ids.has(wall.id)) {
      throw new Error('壁の方向・長さ・IDが不正です。');
    }
    ids.add(wall.id);
    plan.walls.push(wall);
  }
  const occupied = new Map<string, Array<{ start: number; end: number }>>();
  if (
    Array.isArray(raw.fixtures) &&
    raw.fixtures.some(
      /**
       * 設定を持つ建具を検出する。
       * @param value 建具
       * @returns 設定を持つか
       */
      value => !!value && typeof value === 'object' && 'configuration' in value,
    ) &&
    !raw.fixtures.every(
      /**
       * 編集モデルの表示属性を確認する。
       * @param value 建具
       * @returns 表示属性を持つか
       */
      value => !!value && typeof value === 'object' && 'materialId' in value,
    )
  ) {
    parseFloorFixtures(raw.fixtures, plan);
  }
  for (const item of array(raw.fixtures, 100000)) {
    const f = object(item);
    if (f.kind !== 'door' && f.kind !== 'window') {
      throw new Error('建具の種類が不正です。');
    }
    const settings = f.configuration === undefined ? undefined : parseFixtureSettings(f);
    const fixture: PlanFixture = {
      id: text(f.id),
      parentId: text(f.parentId),
      kind: f.kind,
      start: readPoint(f.start, plan, true),
      end: readPoint(f.end, plan, true),
      materialId: settings
        ? f.kind === 'door'
          ? 'wood-door'
          : 'lattice-window'
        : (text(f.materialId) as FixtureMaterialId),
      material: settings ? (f.kind === 'door' ? '木戸' : '格子') : text(f.material),
      transparency: settings ? (f.kind === 'door' ? 0 : 0.5) : number(f.transparency, 0, 1),
      ...(f.waistHeightCm === undefined ? {} : { waistHeightCm: number(f.waistHeightCm, 0, 220) }),
      ...(settings && f.kind === 'window'
        ? { sillHeightCm: 80, openingHeightCm: 60 }
        : {
            ...(f.sillHeightCm === undefined ? {} : { sillHeightCm: number(f.sillHeightCm, 0, 220) }),
            ...(f.openingHeightCm === undefined ? {} : { openingHeightCm: number(f.openingHeightCm, 0, 220) }),
          }),
      ...(f.shutters === undefined ? {} : { shutters: f.shutters as boolean }),
      ...settings,
    };
    if ('fixtureVersion' in f) {
      throw new Error('5.0ではfixtureVersionを含めることはできません。');
    }
    validateFixtureSettings(fixture);
    {
      if (!Object.hasOwn(FIXTURE_MATERIALS, fixture.materialId)) {
        throw new Error('建具の素材IDが不正です。');
      }
      const id = fixture.materialId;
      if (FIXTURE_MATERIALS[id].kind !== fixture.kind || FIXTURE_MATERIALS[id].name !== fixture.material) {
        throw new Error('建具種類と素材が一致しません。');
      }
      fixture.materialId = id;
    }
    const wall = plan.walls.find(matchesParent);
    /**
     * 親壁を探す。
     * @param item 壁
     * @returns 一致
     */
    function matchesParent(item: PlanWall): boolean {
      return item.id === fixture.parentId;
    }
    if (!wall || ids.has(fixture.id) || (fixture.kind === 'window' && wall.kind !== 'wall')) {
      throw new Error('建具の親・IDが不正です。');
    }
    const a = position(wall.start, plan.division);
    const b = position(wall.end, plan.division);
    const start = position(fixture.start, plan.division);
    const end = position(fixture.end, plan.division);
    const dx = Math.sign(b.x - a.x);
    const dy = Math.sign(b.y - a.y);
    const offsets = fixtureOffsets(fixture, plan.division);
    if (
      start.x !== dx * offsets.start ||
      start.y !== dy * offsets.start ||
      end.x !== dx * offsets.end ||
      end.y !== dy * offsets.end ||
      offsets.start >= offsets.end ||
      offsets.end > wallLength(wall, plan.division)
    ) {
      throw new Error('建具が親壁の範囲外です。');
    }
    const intervals = occupied.get(wall.id) ?? [];
    for (const interval of intervals) {
      if (offsets.start < interval.end && offsets.end > interval.start) {
        throw new Error('建具が重複しています。');
      }
    }
    intervals.push(offsets);
    occupied.set(wall.id, intervals);
    ids.add(fixture.id);
    plan.fixtures.push(fixture);
  }
  if (raw.pillars !== undefined) {
    plan.pillars = [];
    for (const value of array(raw.pillars, max)) {
      const p = object(value);
      const id = text(p.id);
      if (ids.has(id)) {
        throw new Error('柱IDが重複しています。');
      }
      ids.add(id);
      plan.pillars.push({
        id,
        origin: readPoint(p.origin, plan, false, true),
        width: number(p.width, 0.5, plan.cols * plan.division),
        height: number(p.height, 0.5, plan.rows * plan.division),
      });
    }
  }
  const roomCells = new Set<CellKey>();
  for (const item of array(raw.rooms, 100000)) {
    const r = object(item);
    const room = {
      ...(r.fontSize === undefined ? {} : { fontSize: integer(r.fontSize, MIN_FONT_SIZE.floorplan, 72) }),
      ...(r.label === undefined ? {} : { label: readPoint(r.label, plan, false, true) }),
      ...readSubtitle(r.subtitle),
      ...readWriting(r.writing),
      id: text(r.id),
      name: text(r.name),
      cells: [] as CellKey[],
    };
    if (ids.has(room.id)) {
      throw new Error('部屋IDが重複しています。');
    }
    ids.add(room.id);
    for (const value of array(r.cells, max)) {
      const at = readCell(value, plan);
      if (roomCells.has(at)) {
        throw new Error('部屋範囲が重複しています。');
      }
      roomCells.add(at);
      room.cells.push(at);
    }
    if (!room.cells.length) {
      throw new Error('部屋範囲が空です。');
    }
    plan.rooms.push(room);
  }
  for (const item of array(raw.stations, 100000)) {
    const rawStation = object(item);
    if (rawStation.kind !== 'station' || rawStation.floorplan !== undefined) {
      throw new Error('間取り内の駅データが不正です。');
    }
    const station = parsePlacedAsset(item, plan, 'floorplan');
    if (ids.has(station.id)) {
      throw new Error('駅IDが重複しています。');
    }
    ids.add(station.id);
    plan.stations.push(station);
  }
  for (const value of array(raw.objects, 100000)) {
    const item = object(value);
    if (
      (item.kind !== 'furniture' && item.kind !== 'landscape') ||
      (item.writing !== 'horizontal' && item.writing !== 'vertical') ||
      !validObjectColor(item.color)
    ) {
      throw new Error('設置物の設定が不正です。');
    }
    if ('labelSpace' in item) {
      throw new Error('設置物の座標形式が不正です。');
    }
    const origin = readPoint(item.origin, plan, false, true);
    const cells: CellKey[] = [];
    for (const value of array(item.cells, max)) {
      if (typeof value !== 'string' || !/^-?\d+,-?\d+$/.test(value)) {
        throw new Error('設置物のセルが不正です。');
      }
      const at = cell(value as CellKey);
      integer(at.x, -plan.cols * plan.division, plan.cols * plan.division);
      integer(at.y, -plan.rows * plan.division, plan.rows * plan.division);
      cells.push(value as CellKey);
    }
    const id = text(item.id);
    if (ids.has(id) || !cells.length || new Set(cells).size !== cells.length) {
      throw new Error('設置物のID・形状が不正です。');
    }
    ids.add(id);
    if (item.paletteId !== undefined && (typeof item.paletteId !== 'string' || !item.paletteId)) {
      throw new Error('家具のパレット参照が不正です。');
    }
    const result: PlanObject = {
      ...(typeof item.paletteId === 'string' ? { paletteId: item.paletteId } : {}),
      id,
      kind: item.kind,
      writing: item.writing,
      name: text(item.name),
      color: item.color,
      origin,
      cells,
      label: readObjectLabel(item.label, plan),
      fontSize: integer(item.fontSize, MIN_FONT_SIZE.floorplan, 72),
    };
    if ('rectTrim' in item) {
      const trim = object(item.rectTrim);
      const right = number(trim.right, 0, 1);
      const bottom = number(trim.bottom, 0, 1);
      const box = bounds(cells);
      const unique = new Set<CellKey>();
      for (const value of cells) {
        const at = cell(value);
        unique.add(key(at.x, at.y));
      }
      if (
        right >= 1 ||
        bottom >= 1 ||
        (!right && !bottom) ||
        unique.size !== cells.length ||
        box.width * box.height !== cells.length
      ) {
        throw new Error('家具・景観の矩形の寸法補正が不正です。');
      }
      result.rectTrim = { right, bottom };
    }
    normalizeObject(result, plan.division);
    plan.objects.push(result);
  }
  validateTrackLines(plan);
  if (validate) {
    const issue = stationOccupancyError(landscape(plan));
    if (issue) {
      throw new Error(issue);
    }
  }
  for (const item of array(raw.entrances, 4)) {
    const e = object(item);
    plan.entrances.push({
      id: text(e.id),
      number: integer(e.number, 1, 4) as 1 | 2 | 3 | 4,
      side: e.side as Edge,
      order: integer(e.order, 0, 3),
      x: e.x === null ? null : number(e.x, 0, plan.cols),
      y: e.y === null ? null : number(e.y, 0, plan.rows),
    });
  }
  validatePlanEntrances(plan);
  if (underground && (raw.basement !== undefined || raw.connections !== undefined || raw.upperFloors !== undefined)) {
    throw new Error('地下の階層が不正です。');
  }
  if (raw.labels !== undefined) {
    plan.labels = [];
    for (const value of array(raw.labels, 100000)) {
      const label = object(value);
      const cells: CellKey[] = [];
      for (const at of array(label.cells, max)) {
        cells.push(readCell(at, plan));
      }
      const id = text(label.id);
      if (!cells.length || new Set(cells).size !== cells.length || ids.has(id)) {
        throw new Error('名称範囲が不正です。');
      }
      ids.add(id);
      plan.labels.push({
        ...readRangeAppearance(label),
        ...readWriting(label.writing),
        id,
        name: text(label.name),
        cells,
        label: readPoint(label.label, plan, false, true),
        fontSize: integer(label.fontSize, MIN_FONT_SIZE.floorplan, 72),
      });
    }
  }
  if (raw.upperFloors !== undefined) {
    plan.upperFloors = [];
    for (const item of array(raw.upperFloors, MAX_FLOOR - 1)) {
      const floor = object(item);
      if (typeof floor.level !== 'string' || !/^[0-9]+階$/.test(floor.level)) {
        throw new Error('上層が不正です。');
      }
      plan.upperFloors.push(buildFloorplan(item, Number.parseInt(floor.level, 10), validate));
    }
  }
  if (raw.basement !== undefined) {
    plan.basement = buildFloorplan(raw.basement, true, validate);
  }
  if (raw.connections !== undefined) {
    plan.connections = [];
    for (const item of array(raw.connections, 100000)) {
      const c = object(item);
      const origin = object(c.origin);
      if (
        !['ladder', 'stairs'].includes(c.kind as string) ||
        !['standard', 'steep'].includes(c.stairKind as string) ||
        !['top', 'bottom', 'left', 'right'].includes(c.direction as string) ||
        typeof c.target !== 'number' ||
        !Number.isInteger(c.target) ||
        c.target < 0 ||
        c.target > MAX_FLOOR
      ) {
        throw new Error('階層接続が不正です。');
      }
      if ('layoutVersion' in c) {
        throw new Error('5.0ではlayoutVersionを含めることはできません。');
      }
      if (c.length !== undefined && c.kind !== 'stairs') {
        throw new Error('階段の長さが不正です。');
      }
      const connection: LevelConnection = {
        sourceLevel: integer(c.sourceLevel, 0, MAX_FLOOR),
        width: number(c.width, 1 / plan.division, 2),
        ...(c.length === undefined ? {} : { length: number(c.length, 2, 3) }),
        ...(c.parentWallId === undefined ? {} : { parentWallId: text(c.parentWallId) }),
        ...(c.generatedWallId === undefined ? {} : { generatedWallId: text(c.generatedWallId) }),
        id: text(c.id),
        kind: c.kind as LevelConnection['kind'],
        stairKind: c.stairKind as LevelConnection['stairKind'],
        direction: c.direction as Edge,
        target: c.target as LevelConnection['target'],
        origin: { x: number(origin.x, 0, plan.cols), y: number(origin.y, 0, plan.rows) },
        previousFloors: {},
      };
      for (const [at, floor] of Object.entries(object(c.previousFloors))) {
        if (typeof floor !== 'string' || !Object.hasOwn(FLOOR_MATERIALS, floor)) {
          throw new Error('退避した床素材が不正です。');
        }
        connection.previousFloors[readCell(at, plan)] = floor as FloorMaterial;
      }
      if (ids.has(connection.id)) {
        throw new Error('階層接続IDが重複しています。');
      }
      ids.add(connection.id);
      plan.connections.push(connection);
    }
  }
  if (validate && !underground) {
    validateLevels(plan);
  }
  if (!underground && raw.buildings !== undefined) {
    plan.buildings = [];
    const buildingIds = new Set<string>();
    for (const value of array(raw.buildings, 10000)) {
      const b = object(value);
      const anchor = object(b.anchor);
      const label = object(b.label);
      const selection = object(b.selection);
      const levels = object(selection.levels);
      const id = text(b.id);
      if (
        buildingIds.has(id) ||
        typeof b.needsReview !== 'boolean' ||
        typeof b.subtitle !== 'string' ||
        b.subtitle.length > 300
      ) {
        throw new Error('建物の登録情報が不正です。');
      }
      buildingIds.add(id);
      const parsed: import('./structure-selection.ts').StructureSelection = {
        levels: {},
        connections: [],
        count: integer(selection.count, 0, 100000000),
      };
      for (const [level, value] of Object.entries(levels)) {
        const floor = Number(level);
        const contents = object(value);
        if (!Number.isInteger(floor) || floor < 0 || floor > MAX_FLOOR) {
          throw new Error('建物の階が不正です。');
        }
        const part: import('./structure-selection.ts').StructureSelection['levels'][number] = {
          floors: [],
          walls: [],
          objects: [],
          pillars: [],
          rooms: [],
          labels: [],
          site: [],
        };
        for (const kind of ['floors', 'site'] as const) {
          for (const at of array(contents[kind], max)) {
            part[kind].push(readCell(at, plan));
          }
        }
        for (const kind of ['walls', 'objects', 'pillars', 'rooms', 'labels'] as const) {
          for (const element of array(contents[kind], 100000)) {
            part[kind].push(text(element));
          }
        }
        parsed.levels[floor] = part;
      }
      for (const connection of array(selection.connections, 100000)) {
        parsed.connections.push(text(connection));
      }
      plan.buildings.push({
        id,
        ...(b.ceilingHeightCm === undefined ? {} : { ceilingHeightCm: ceilingHeight(b.ceilingHeightCm) }),
        name: text(b.name),
        subtitle: b.subtitle,
        needsReview: b.needsReview,
        anchor: {
          x: number(anchor.x, 0, plan.cols * plan.division),
          y: number(anchor.y, 0, plan.rows * plan.division),
        },
        ...(b.anchorWallId === undefined ? {} : { anchorWallId: text(b.anchorWallId) }),
        label: { x: number(label.x, 0, plan.cols * plan.division), y: number(label.y, 0, plan.rows * plan.division) },
        fontSize: number(b.fontSize, 4, 72),
        selection: parsed,
      });
    }
  }
  if (raw.tunnels !== undefined && plan.level !== '1階') {
    throw new Error('トンネルは1階に限ります。');
  }
  plan.tunnels = parseTunnels(raw.tunnels, plan);
  if (plan.tunnels === undefined) {
    delete plan.tunnels;
  }
  if (validate) {
    validatePillars(plan);
  }
  if (raw.lights !== undefined) {
    plan.lights = structuredClone(raw.lights as Floorplan['lights']);
  }
  if (validate && !underground) {
    validateFloorplanHeights(plan);
  }
  return plan;
}

/**
 * 退避・保存する地域の展開済み間取りを検証する。未展開の間取りは元ファイルを引き継ぐ。
 * @param doc 対象地域
 * @returns なし
 */
export function validateRegionHeights(doc: MapDocument): void {
  for (const facility of doc.facilities) {
    if (facility.floorplan) {
      validateFloorplanHeights(facility.floorplan, facility.name);
    }
  }
}

/**
 * 読み込みと書き出しで全階の建具・光源に同じ高さ制約を適用する。
 * @param plan 建物の所属を反映した1階
 * @param facilityName 書き出し時に示す施設名
 * @returns なし
 */
function validateFloorplanHeights(plan: Floorplan, facilityName?: string): void {
  for (const floor of allFloors(plan)) {
    const level = floorNumber(floor);
    const [issue] = fixtureHeightIssues(plan, floor);
    if (issue) {
      const location =
        facilityName === undefined
          ? ''
          : `「${facilityName}」${floor.level}の${issue.kind === 'window' ? '窓' : '戸'}（上端${issue.topCm}cm／天井高${issue.ceilingCm}cm）`;
      throw new Error(location + '開口部の高さが設置先の天井を超えています。');
    }
    for (const light of floor.lights ?? []) {
      if (light.surface === '天井') {
        if (
          (light.height ?? 220) !== cellCeiling(plan, level, light.cell) ||
          candidate(floor, lightPointer(light), plan).ceilingIssue
        ) {
          throw new Error('天井光源の設置位置または高さが不正です。');
        }
      } else if ((light.height ?? 0) > 180 && candidate(floor, lightPointer(light), plan).indoor) {
        throw new Error('屋内の光源の設置高は180cmまでです。');
      }
    }
  }
}

/**
 * 名前位置を符号付き相対座標として検証する。
 * @param value 保存値
 * @param plan 間取り
 * @returns 検証済み位置
 */
function readObjectLabel(value: unknown, plan: Floorplan): GridPoint {
  const p = object(value);
  const n = plan.division;
  const SX = number(p.SX, 0, n);
  const SY = number(p.SY, 0, n);
  if (SX >= n || SY >= n) {
    throw new Error('設置物の相対座標が不正です。');
  }
  return { X: integer(p.X, -plan.cols, plan.cols), Y: integer(p.Y, -plan.rows, plan.rows), SX, SY };
}
