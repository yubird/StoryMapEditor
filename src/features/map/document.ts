import { DEFAULT_FONT_SIZE } from '../labels/defaults.ts';
import { defaultPalettes } from '../palette/palette.ts';
import { MAP_CELL_METERS, MAP_MIN_SIZE, MAP_MAX_SIZE, MAP_INITIAL_SIZE } from './limits.ts';
import { DOCUMENT_VERSION } from '../../models/map.ts';
import type { Landscape } from '../brush/environment.ts';
import type { CellKey, Division, Edge, Facility, GridPoint, MapDocument, Paint, StairDirection, Track } from '../../models/map.ts';
import { cell, center, columnName, key, point, position, rectangle } from '../../utils/grid.ts';
import { defaultEntrance, refreshEntrances } from '../placed-assets/entrances.ts';
import { placementError } from '../brush/tracks.ts';

/** 空の地域マップを作成する。@param cols 列数 @param rows 行数 @param division 分割数 @returns 地域マップ */
export function createDocument(cols = MAP_INITIAL_SIZE, rows = MAP_INITIAL_SIZE, division: Division = 4): MapDocument {
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < MAP_MIN_SIZE || rows < MAP_MIN_SIZE || cols > MAP_MAX_SIZE || rows > MAP_MAX_SIZE) throw new Error(`列数・行数は${MAP_MIN_SIZE}〜${MAP_MAX_SIZE}の整数で入力してください。`);
  return { palettes: defaultPalettes(), version: DOCUMENT_VERSION, name: '新しい地域マップ', cols, rows, cellMeters: MAP_CELL_METERS, division, north: 'top', paint: {}, stairs: {}, tracks: {}, facilities: [], labels: [], directions: [], objectNames: { furniture: [], landscape: [] }, objectColors: [] };
}
/** 施設の占有セルをキャンバス座標へ変換する。@param facility 施設 @param n 分割数 @returns 占有セル */
export function facilityCells(facility: Facility, n: number): CellKey[] {
  const origin = position(facility.origin, n), result: CellKey[] = [];
  for (const value of facility.cells) { const p = cell(value); result.push(key(origin.x + p.x, origin.y + p.y)); }
  return result;
}
/** 初期サイズの施設または駅を追加する。@param doc マップ @param x 基準列 @param y 基準行 @param kind 配置種類 @param mode 初期文字サイズのモード @returns 新施設 */
export function addFacility(doc: Landscape, x: number, y: number, kind: Facility['kind'] = 'facility', mode: keyof typeof DEFAULT_FONT_SIZE = 'map'): Facility {
  const n = doc.division;
  const facility: Facility = { id: crypto.randomUUID(), kind, name: kind === 'station' ? '駅' : '施設', origin: point(x * n, y * n, n),
    cells: rectangle({ x: 0, y: 0 }, { x: n - 1, y: n - 1 }), appeared: false,
    label: point(x * n + Math.floor(n / 2), y * n + Math.floor(n / 2), n), fontSize: DEFAULT_FONT_SIZE[mode], entrances: [] };
  if(mode!=='floorplan'||kind!=='station')facility.entrances.push(defaultEntrance(facility, n));
  const error = placementError(doc, facility); if (error) throw new Error(error);
  doc.facilities.push(facility); recenterFacility(facility, n); return facility;
}
/** 施設名称を現在の形状の中央へ戻す。@param facility 施設 @param n 分割数 @returns なし */
export function recenterFacility(facility: Facility, n: number): void { facility.label = center(facilityCells(facility, n), n); refreshEntrances(facility, n); }
/** 全セル位置を移し、必要なら行列番号を詰める。@param values セル集合 @param axis 対象軸 @param threshold 移動開始位置 @param delta 移動量 @returns 変換後の集合 */
function shiftCells(values: CellKey[], axis: 'x' | 'y', threshold: number, delta: number): CellKey[] {
  const result: CellKey[] = [];
  for (const value of values) { const p = cell(value); if (p[axis] >= threshold) p[axis] += delta; result.push(key(p.x, p.y)); }
  return result;
}
/** 点の基準セル位置を移す。@param p 点 @param axis 対象軸 @param threshold 移動開始基準位置 @param delta 基準セル移動量 @returns なし */
function shiftPoint(p: GridPoint, axis: 'x' | 'y', threshold: number, delta: number): void {
  const field = axis === 'x' ? 'X' : 'Y'; if (p[field] >= threshold) p[field] += delta;
}
/** 行列変更に合わせて占有範囲と表示位置を更新する。@param doc マップ @param axis 対象軸 @param threshold 開始基準位置 @param delta 基準セル移動量 @returns なし */
function shiftDocument(doc: MapDocument, axis: 'x' | 'y', threshold: number, delta: number): void {
  const next: MapDocument['paint'] = {};
  for (const [value, paint] of Object.entries(doc.paint)) {
    const p = cell(value as CellKey); if (p[axis] >= threshold * doc.division) p[axis] += delta * doc.division;
    next[key(p.x, p.y)] = paint;
  }
  doc.paint = next;
  const tracks: MapDocument['tracks'] = {};
  for (const [value, state] of Object.entries(doc.tracks)) { const p = cell(value as CellKey); if (p[axis] >= threshold * doc.division) p[axis] += delta * doc.division; tracks[key(p.x, p.y)] = state; }
  doc.tracks = tracks;
  const stairs: MapDocument['stairs'] = {};
  for (const [value, direction] of Object.entries(doc.stairs)) { const p = cell(value as CellKey); if (p[axis] >= threshold * doc.division) p[axis] += delta * doc.division; stairs[key(p.x, p.y)] = direction; }
  doc.stairs = stairs;
  for (const facility of doc.facilities) { shiftPoint(facility.origin, axis, threshold, delta); shiftPoint(facility.label, axis, threshold, delta); }
  for (const marker of doc.directions) shiftPoint(marker.position, axis, threshold, delta);
  for (const label of doc.labels) {
    label.cells = shiftCells(label.cells, axis, threshold * doc.division, delta * doc.division);
    shiftPoint(label.label, axis, threshold, delta);
  }
}
/** 端へ空白セルを追加する。@param doc マップ @param edge 追加側 @param count 追加数 @returns なし */
export function addEdge(doc: MapDocument, edge: Edge, count: number): void {
  const horizontal = edge === 'left' || edge === 'right', field = horizontal ? 'cols' : 'rows';
  if (!Number.isInteger(count) || count < 1 || doc[field] + count > MAP_MAX_SIZE) throw new Error(`追加数は1〜${MAP_MAX_SIZE - doc[field]}の整数で入力してください。`);
  if (edge === 'left' || edge === 'top') shiftDocument(doc, horizontal ? 'x' : 'y', 0, count);
  doc[field] += count;
}
/** 空白の行または列だけ削除する。@param doc マップ @param axis 対象軸 @param index 基準セル番号 @returns なし */
export function deleteLine(doc: MapDocument, axis: 'x' | 'y', index: number): void {
  const field = axis === 'x' ? 'cols' : 'rows', n = doc.division;
  if (index < 0 || index >= doc[field]) throw new Error('削除対象がありません。');
  if (doc[field] <= 16) throw new Error('列数・行数は16未満にできません。');
  const occupied = [...Object.keys(doc.paint), ...Object.keys(doc.tracks), ...Object.keys(doc.stairs)] as CellKey[];
  for (const facility of doc.facilities) occupied.push(...facilityCells(facility, n));
  for (const label of doc.labels) occupied.push(...label.cells);
  for (const marker of doc.directions) { const at = position(marker.position, n); occupied.push(key(Math.floor(at.x), Math.floor(at.y))); }
  for (const value of occupied) {
    if (Math.floor(cell(value)[axis] / n) === index) throw new Error('アセット・塗り・名称範囲があるため削除できません。対象を削除してから、もう一度試してください。');
  }
  shiftDocument(doc, axis, index + 1, -1); doc[field]--;
  for (const facility of doc.facilities) { facility.label.X = Math.min(facility.label.X, doc.cols - 1); facility.label.Y = Math.min(facility.label.Y, doc.rows - 1); }
  for (const label of doc.labels) { label.label.X = Math.min(label.label.X, doc.cols - 1); label.label.Y = Math.min(label.label.Y, doc.rows - 1); }
}
/** 同種の塗りを上下左右の連結で選ぶ。@param doc マップ @param start 開始セル @returns 接続セル集合 */
export function connectedPaint(doc: Pick<MapDocument, 'paint'>, start: CellKey): CellKey[] {
  const paint = doc.paint[start]; if (!paint) return [];
  const queue = [start], seen = new Set<CellKey>([start]);
  for (let i = 0; i < queue.length; i++) {
    const p = cell(queue[i]);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = key(p.x + dx, p.y + dy);
      if (!seen.has(next) && doc.paint[next] === paint) { seen.add(next); queue.push(next); }
    }
  }
  return queue;
}
/** 分割変更でセル状態を損失なく変換する。@param values セル状態 @param oldN 旧分割 @param newN 新分割 @returns 変換後 @throws 混在状態 */
export function resample(values: Partial<Record<CellKey, string>>, oldN: number, newN: number): Partial<Record<CellKey, string>> {
  const result: Partial<Record<CellKey, string>> = {}, ratio = newN / oldN;
  if (ratio >= 1) {
    for (const [value, state] of Object.entries(values)) {
      const p = cell(value as CellKey);
      for (let dy = 0; dy < ratio; dy++) for (let dx = 0; dx < ratio; dx++) result[key(p.x * ratio + dx, p.y * ratio + dy)] = state;
    }
  } else {
    const group = oldN / newN, visited = new Set<CellKey>();
    for (const value of Object.keys(values) as CellKey[]) {
      const p = cell(value), target = key(Math.floor(p.x / group), Math.floor(p.y / group)); if (visited.has(target)) continue;
      visited.add(target); const b = cell(target), state = values[value];
      for (let dy = 0; dy < group; dy++) for (let dx = 0; dx < group; dx++) {
        if (values[key(b.x * group + dx, b.y * group + dy)] !== state) throw new Error(`列${columnName(Math.floor(p.x / oldN))}、行${Math.floor(p.y / oldN) + 1}に再配置不可のアセットがあります。`);
      }
      result[target] = state;
    }
  }
  return result;
}
/** セル集合を状態辞書へ変換する。@param cells セル集合 @returns 状態辞書 */
function occupancy(cells: CellKey[]): Partial<Record<CellKey, string>> {
  const result: Partial<Record<CellKey, string>> = {}; for (const value of cells) result[value] = 'occupied'; return result;
}
/** グリッド位置を分割変更する。@param p 位置 @param oldN 旧分割 @param newN 新分割 @param strict 適合を要求するか @returns 換算位置 */
export function convertPoint(p: GridPoint, oldN: number, newN: number, strict: boolean): GridPoint {
  const at = position(p, oldN), x = at.x * newN / oldN, y = at.y * newN / oldN;
  if (strict && (!Number.isInteger(x) || !Number.isInteger(y))) throw new Error(`列${columnName(p.X)}、行${p.Y + 1}に再配置不可のアセットがあります。`);
  return point(x, y, newN);
}
/** 分割を変更し、不適合時は元の文書を保つ。@param doc 元文書 @param division 新分割 @returns 新文書 */
export function changeDivision(doc: MapDocument, division: Division): MapDocument {
  const next = structuredClone(doc), oldN = doc.division;
  next.stairs = resample(doc.stairs, oldN, division) as Partial<Record<CellKey, StairDirection>>;
  next.paint = resample(doc.paint, oldN, division) as Partial<Record<CellKey, Paint>>;
  const states: Partial<Record<CellKey, string>> = {}; for (const [value, track] of Object.entries(doc.tracks)) states[value as CellKey] = JSON.stringify(track);
  next.tracks = {}; for (const [value, state] of Object.entries(resample(states, oldN, division))) next.tracks[value as CellKey] = JSON.parse(state!) as Track;
  for (const facility of next.facilities) {
    const absolute = Object.keys(resample(occupancy(facilityCells(facility, oldN)), oldN, division)) as CellKey[];
    facility.origin = convertPoint(facility.origin, oldN, division, true);
    const p = position(facility.origin, division); facility.cells = [];
    for (const value of absolute) { const a = cell(value); facility.cells.push(key(a.x - p.x, a.y - p.y)); }
    facility.label = convertPoint(facility.label, oldN, division, false);
    refreshEntrances(facility, division);
  }
  for (const label of next.labels) {
    label.cells = Object.keys(resample(occupancy(label.cells), oldN, division)) as CellKey[];
    label.label = convertPoint(label.label, oldN, division, false);
  }
  if (division < oldN) next.directions = [];
  else for (const marker of next.directions) marker.position = convertPoint(marker.position, oldN, division, false);
  next.division = division; return next;
}
