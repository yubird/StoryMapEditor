/**
 * @file 地域の初期状態、施設の作成と行列編集を扱う。
 * @see [関連仕様](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { facilityCells } from '../placed-assets/facility-cells.ts';
import { editDrawingGrid, extendDrawingGrid } from '../canvas/drawing-grid.ts';
import { shiftComments } from '../comments/grid.ts';
import { shiftRoutes, routeInRange } from '../routing/geometry.ts';
import { shiftTunnels, tunnelIntersectsRange } from '../tunnel/grid.ts';
import { trackOccupiesAxis } from '../track/geometry.ts';
import { shiftTrackLines } from '../track/connection-edit.ts';
import { DEFAULT_FONT_SIZE } from '../labels/defaults.ts';
import { defaultPalettes } from '../palette/palette.ts';
import { MAP_CELL_METERS, MAP_MIN_SIZE, MAP_MAX_SIZE, MAP_INITIAL_SIZE } from './limits.ts';
import type { Landscape } from '../brush/environment.ts';
import type { Cell, CellKey, Division, Edge, Facility, GridPoint, MapDocument } from '../../models/map.ts';
import { bounds, cell, center, columnName, key, point, position, rectangle } from '../../utils/grid.ts';
import { defaultEntrance, refreshEntrances } from '../placed-assets/entrances.ts';
import { createPlacementCheck } from '../placed-assets/facility-placement.ts';

/**
 * 空の地域マップを作成する。
 * @param cols 列数
 * @param rows 行数
 * @param division 分割数
 * @returns 地域マップ
 */
export function createDocument(cols = MAP_INITIAL_SIZE, rows = MAP_INITIAL_SIZE, division: Division = 4): MapDocument {
  if (
    !Number.isInteger(cols) ||
    !Number.isInteger(rows) ||
    cols < MAP_MIN_SIZE ||
    rows < MAP_MIN_SIZE ||
    cols > MAP_MAX_SIZE ||
    rows > MAP_MAX_SIZE
  ) {
    throw new Error(`列数・行数は${MAP_MIN_SIZE}〜${MAP_MAX_SIZE}の整数で入力してください。`);
  }
  return {
    palettes: defaultPalettes(),
    name: '新しい地域マップ',
    cols,
    rows,
    cellMeters: MAP_CELL_METERS,
    division,
    north: 'top',
    paint: {},
    stairs: {},
    tracks: {},
    trackLines: [],
    routes: [],
    facilities: [],
    labels: [],
    directions: [],
    objectNames: { furniture: [], landscape: [] },
    objectColors: [],
  };
}
export { facilityCells };

/**
 * 初期サイズの施設または駅を追加する。
 * @param doc マップ
 * @param x 基準列
 * @param y 基準行
 * @param kind 配置種類
 * @param mode 初期文字サイズのモード
 * @returns 新施設
 */
export function addFacility(
  doc: Landscape,
  x: number,
  y: number,
  kind: Facility['kind'] = 'facility',
  mode: keyof typeof DEFAULT_FONT_SIZE = 'map',
): Facility {
  const facility = initialFacility(doc.division, x, y, kind, mode);
  const error = createPlacementCheck(doc, facility)(facility);
  if (error) {
    throw new Error(error);
  }
  doc.facilities.push(facility);
  return facility;
}
/**
 * 文書を変更せず新規配置する施設や駅を組み立てる。
 * @param n 分割数
 * @param x 基準列
 * @param y 基準行
 * @param kind 置く種類
 * @param mode 文字サイズのモード
 * @param shape 初期形状の絶対分割セル
 * @returns 新規配置候補
 */
export function initialFacility(
  n: Division,
  x: number,
  y: number,
  kind: Facility['kind'],
  mode: keyof typeof DEFAULT_FONT_SIZE = 'map',
  shape?: CellKey[],
): Facility {
  const origin = shape ? bounds(shape) : { x: x * n, y: y * n };
  const cells = shape
    ? shape.map(
        /**
         * 原点相対に変換する。
         * @param value 絶対セル
         * @returns 相対セル
         */
        value => {
          const at = cell(value);
          return key(at.x - origin.x, at.y - origin.y);
        },
      )
    : rectangle({ x: 0, y: 0 }, { x: n - 1, y: n - 1 });
  const facility: Facility = {
    id: crypto.randomUUID(),
    kind,
    name: kind === 'station' ? '駅' : '施設',
    origin: point(origin.x, origin.y, n),
    cells,
    appeared: false,
    label: point(x * n + Math.floor(n / 2), y * n + Math.floor(n / 2), n),
    fontSize: DEFAULT_FONT_SIZE[mode],
    entrances: [],
  };
  if (kind !== 'station') {
    facility.entrances.push(defaultEntrance(facility, n));
  }
  recenterFacility(facility, n);
  return facility;
}
/**
 * 施設名称を現在の形状の中央へ戻す。
 * @param facility 施設
 * @param n 分割数
 * @returns なし
 */
export function recenterFacility(facility: Facility, n: number): void {
  facility.label = center(facilityCells(facility, n), n);
  refreshEntrances(facility, n);
}
/**
 * 全セル位置を移し、必要なら行列番号を詰める。
 * @param values セル集合
 * @param axis 対象軸
 * @param threshold 移動開始位置
 * @param delta 移動量
 * @returns 変換後の集合
 */
function shiftCells(values: CellKey[], axis: 'x' | 'y', threshold: number, delta: number): CellKey[] {
  const result: CellKey[] = [];
  for (const value of values) {
    const p = cell(value);
    if (p[axis] >= threshold) {
      p[axis] += delta;
    }
    result.push(key(p.x, p.y));
  }
  return result;
}
/**
 * 点の基準セル位置を移す。
 * @param p 点
 * @param axis 対象軸
 * @param threshold 移動開始基準位置
 * @param delta 基準セル移動量
 * @returns なし
 */
function shiftPoint(p: GridPoint, axis: 'x' | 'y', threshold: number, delta: number): void {
  const field = axis === 'x' ? 'X' : 'Y';
  if (p[field] >= threshold) {
    p[field] += delta;
  }
}
/**
 * 行列変更に合わせて占有範囲と表示位置を更新する。
 * @param doc マップ
 * @param axis 対象軸
 * @param threshold 開始基準位置
 * @param delta 基準セル移動量
 * @returns なし
 */
function shiftDocument(doc: MapDocument, axis: 'x' | 'y', threshold: number, delta: number): void {
  for (const light of doc.lights ?? []) {
    if (light.cell[axis] >= threshold * doc.division) {
      light.cell[axis] += delta * doc.division;
    }
  }
  shiftComments(doc, undefined, axis, threshold, delta);
  const next: MapDocument['paint'] = {};
  for (const [value, paint] of Object.entries(doc.paint)) {
    const p = cell(value as CellKey);
    if (p[axis] >= threshold * doc.division) {
      p[axis] += delta * doc.division;
    }
    next[key(p.x, p.y)] = paint;
  }
  shiftRegionRoutes(doc, axis, threshold * doc.division, delta * doc.division);
  doc.paint = next;
  shiftTrackLines(doc, axis, threshold, delta);
  shiftTunnels(doc, axis, threshold * doc.division, delta * doc.division);
  const tracks: MapDocument['tracks'] = {};
  for (const [value, state] of Object.entries(doc.tracks)) {
    const p = cell(value as CellKey);
    if (p[axis] >= threshold * doc.division) {
      p[axis] += delta * doc.division;
    }
    tracks[key(p.x, p.y)] = state;
  }
  doc.tracks = tracks;
  const stairs: MapDocument['stairs'] = {};
  for (const [value, direction] of Object.entries(doc.stairs)) {
    const p = cell(value as CellKey);
    if (p[axis] >= threshold * doc.division) {
      p[axis] += delta * doc.division;
    }
    stairs[key(p.x, p.y)] = direction;
  }
  doc.stairs = stairs;
  for (const facility of doc.facilities) {
    shiftPoint(facility.origin, axis, threshold, delta);
    shiftPoint(facility.label, axis, threshold, delta);
  }
  for (const marker of doc.directions) {
    shiftPoint(marker.position, axis, threshold, delta);
  }
  for (const label of doc.labels) {
    label.cells = shiftCells(label.cells, axis, threshold * doc.division, delta * doc.division);
    shiftPoint(label.label, axis, threshold, delta);
  }
}
/**
 * 端へ空白セルを追加する。
 * @param doc マップ
 * @param edge 追加側
 * @param count 追加数
 * @returns なし
 */
export function addEdge(doc: MapDocument, edge: Edge, count: number): void {
  const horizontal = edge === 'left' || edge === 'right';
  const field = horizontal ? 'cols' : 'rows';
  if (!Number.isInteger(count) || count < 1 || doc[field] + count > MAP_MAX_SIZE) {
    throw new Error(`追加数は1〜${MAP_MAX_SIZE - doc[field]}の整数で入力してください。`);
  }
  if (edge === 'left' || edge === 'top') {
    shiftDocument(doc, horizontal ? 'x' : 'y', 0, count);
  }
  extendDrawingGrid(doc, edge, count);
  doc[field] += count;
}
/**
 * 空白の行または列だけ削除する。
 * @param doc マップ
 * @param axis 対象軸
 * @param index 基準セル番号
 * @returns なし
 */
export function deleteLine(doc: MapDocument, axis: 'x' | 'y', index: number): void {
  const field = axis === 'x' ? 'cols' : 'rows';
  const n = doc.division;
  if (index < 0 || index >= doc[field]) {
    throw new Error('削除対象がありません。');
  }
  if (doc[field] <= 16) {
    throw new Error('列数・行数は16未満にできません。');
  }
  for (const line of doc.routes ?? []) {
    if (routeInRange(line, axis, index * n, (index + 1) * n)) {
      throw new Error('ルートがあるため削除できません。');
    }
  }
  if (
    doc.tunnels?.some(
      /**
       * トンネルが対象にかかるか調べる。
       * @param tunnel トンネル
       * @returns かかるか
       */
      tunnel => tunnelIntersectsRange(tunnel, axis, index * n, (index + 1) * n),
    )
  ) {
    throw new Error('トンネルがあるため削除できません。');
  }
  if (trackOccupiesAxis(doc, axis, index)) {
    throw new Error('線路があるため削除できません。');
  }
  const occupied = [...Object.keys(doc.paint), ...Object.keys(doc.tracks), ...Object.keys(doc.stairs)] as CellKey[];
  for (const light of doc.lights ?? []) {
    occupied.push(key(light.cell.x, light.cell.y));
  }
  for (const facility of doc.facilities) {
    occupied.push(...facilityCells(facility, n));
  }
  for (const label of doc.labels) {
    occupied.push(...label.cells);
  }
  for (const marker of doc.directions) {
    const at = position(marker.position, n);
    occupied.push(key(Math.floor(at.x), Math.floor(at.y)));
  }
  for (const value of occupied) {
    if (Math.floor(cell(value)[axis] / n) === index) {
      throw new Error('アセット・塗り・名称範囲があるため削除できません。対象を削除してから、もう一度試してください。');
    }
  }
  const pointAxis = axis === 'x' ? 'X' : 'Y';
  if (
    doc.workComments?.data.comments.some(
      /**
       * 削除行列のコメントを調べる。
       * @param item コメント
       * @returns 存在か
       */
      item =>
        item.commentTarget === 'region' &&
        item.regionId === doc.workComments!.regionId &&
        item.position[pointAxis] === index,
    )
  ) {
    throw new Error('コメントがあるため削除できません。');
  }
  shiftDocument(doc, axis, index + 1, -1);
  editDrawingGrid(doc, axis, index, 1);
  doc[field]--;
  for (const facility of doc.facilities) {
    facility.label.X = Math.min(facility.label.X, doc.cols - 1);
    facility.label.Y = Math.min(facility.label.Y, doc.rows - 1);
  }
  for (const label of doc.labels) {
    label.label.X = Math.min(label.label.X, doc.cols - 1);
    label.label.Y = Math.min(label.label.Y, doc.rows - 1);
  }
}
/**
 * 同種の塗りを上下左右の連結で選ぶ。
 * @param doc マップ
 * @param start 開始セル
 * @returns 接続セル集合
 */
export function connectedPaint(doc: Pick<MapDocument, 'paint'>, start: CellKey): CellKey[] {
  const paint = doc.paint[start];
  if (!paint) {
    return [];
  }
  const queue = [start];
  const seen = new Set<CellKey>([start]);
  for (let i = 0; i < queue.length; i++) {
    const p = cell(queue[i]);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const next = key(p.x + dx, p.y + dy);
      if (!seen.has(next) && doc.paint[next] === paint) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return queue;
}
/**
 * 複製時にセル状態を指定した刻みへ変換する。
 * @param values セル状態
 * @param oldN 旧分割
 * @param newN 新分割
 * @returns 変換後
 * @throws 混在状態
 */
export function resample(
  values: Partial<Record<CellKey, string>>,
  oldN: number,
  newN: number,
): Partial<Record<CellKey, string>> {
  const result: Partial<Record<CellKey, string>> = {};
  const ratio = newN / oldN;
  if (ratio >= 1) {
    for (const [value, state] of Object.entries(values)) {
      const p = cell(value as CellKey);
      for (let dy = 0; dy < ratio; dy++) {
        for (let dx = 0; dx < ratio; dx++) {
          result[key(p.x * ratio + dx, p.y * ratio + dy)] = state;
        }
      }
    }
  } else {
    const group = oldN / newN;
    const visited = new Set<CellKey>();
    for (const value of Object.keys(values) as CellKey[]) {
      const p = cell(value);
      const target = key(Math.floor(p.x / group), Math.floor(p.y / group));
      if (visited.has(target)) {
        continue;
      }
      visited.add(target);
      const b = cell(target);
      const state = values[value];
      for (let dy = 0; dy < group; dy++) {
        for (let dx = 0; dx < group; dx++) {
          if (values[key(b.x * group + dx, b.y * group + dy)] !== state) {
            throw new Error(
              `列${columnName(Math.floor(p.x / oldN))}、行${Math.floor(p.y / oldN) + 1}に再配置不可のアセットがあります。`,
            );
          }
        }
      }
      result[target] = state;
    }
  }
  return result;
}

/**
 * 通常ルートの頂点と軌道ルートの描画点を分割セル単位で移動する。
 * @param doc 地域
 * @param axis 移動軸
 * @param threshold 移動開始座標
 * @param delta 移動量
 * @returns なし
 */
export function shiftRegionRoutes(doc: MapDocument, axis: 'x' | 'y', threshold: number, delta: number): void {
  shiftRoutes(doc, axis, threshold, delta);
  if (!doc.railRoutes?.length) {
    return;
  }
  // 変更前の履歴と区間を共有する場合がある。隣の区間と共有する端点も移動は一度だけ。
  doc.railRoutes = structuredClone(doc.railRoutes);
  const moved = new Set<Cell>();
  for (const route of doc.railRoutes) {
    for (const leg of route.legs) {
      for (const section of leg) {
        for (const p of section.points) {
          if (p[axis] >= threshold && !moved.has(p)) {
            p[axis] += delta;
            moved.add(p);
          }
        }
      }
    }
  }
}
