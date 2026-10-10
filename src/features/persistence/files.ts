import { PAINTS, type CellKey, type Edge, type Facility, type FacilityEntrance, type GridPoint, type MapDocument, type NameRange } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';
import { defaultEntrance, entranceOnBoundary, nearestEntrance } from '../placed-assets/entrances.ts';
import { supportsStairs } from '../brush/stairs.ts';
import { stationsError } from '../brush/tracks.ts';

/** 値を整数範囲で検証する。@param value 値 @param min 下限 @param max 上限 @returns 整数 */
function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new Error('保存データの数値が不正です。'); return value;
}
/** データがオブジェクトか検証する。@param value 値 @returns オブジェクト */
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('保存データの形式が不正です。'); return value as Record<string, unknown>;
}
/** 安全な文字列を読む。@param value 値 @returns 文字列 */
function text(value: unknown): string { if (typeof value !== 'string' || value.length > 300) throw new Error('保存データの名前が不正です。'); return value; }
/** 表示位置のセル内オフセットを検証する。@param value 値 @param n 分割数 @returns オフセット */
function displayOffset(value: unknown, n: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= n) throw new Error('ラベル位置が不正です。'); return value;
}
/** 座標型を検証する。@param value 値 @param doc 文書 @param display 表示点の小数を許すか @returns 正規化点 */
function readPoint(value: unknown, doc: MapDocument, display = false): GridPoint {
  const p = object(value); return { X: integer(p.X, 0, doc.cols - 1), Y: integer(p.Y, 0, doc.rows - 1), SX: display ? displayOffset(p.SX, doc.division) : integer(p.SX, 0, doc.division - 1), SY: display ? displayOffset(p.SY, doc.division) : integer(p.SY, 0, doc.division - 1) };
}
/** 範囲セルを検証する。@param value 集合 @param doc 文書 @param relative 相対を許すか @returns 検証済み集合 */
function readCells(value: unknown, doc: MapDocument, relative = false): CellKey[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > doc.cols * doc.rows * doc.division ** 2) throw new Error('保存データの範囲が不正です。');
  const result = new Set<CellKey>();
  for (const item of value) {
    if (typeof item !== 'string' || !/^-?\d+,-?\d+$/.test(item)) throw new Error('保存データのセルが不正です。');
    const p = cell(item as CellKey); integer(p.x, relative ? -doc.cols * doc.division : 0, doc.cols * doc.division - 1); integer(p.y, relative ? -doc.rows * doc.division : 0, doc.rows * doc.division - 1); result.add(item as CellKey);
  }
  return [...result];
}
/** 出入り口を検証し、旧形式には標準の1つを補う。@param value 保存値 @param facility 施設 @param n 分割数 @returns 出入り口一覧 */
function readEntrances(value: unknown, facility: Facility, n: number): FacilityEntrance[] {
  if (value === undefined) return [defaultEntrance(facility, n)];
  if (!Array.isArray(value) || value.length < 1 || value.length > 4) throw new Error('施設の出入り口数が不正です。');
  const result: FacilityEntrance[] = [];
  for (const item of value) {
    const entry = object(item);
    if (typeof entry.side !== 'string' || !['left', 'right', 'top', 'bottom'].includes(entry.side) || typeof entry.automatic !== 'boolean' ||
      typeof entry.x !== 'number' || !Number.isFinite(entry.x) || typeof entry.y !== 'number' || !Number.isFinite(entry.y) || (result.length > 0 && entry.automatic)) throw new Error('施設の出入り口が不正です。');
    const entrance: FacilityEntrance = { side: entry.side as Edge, x: entry.x, y: entry.y, automatic: entry.automatic };
    if (!entranceOnBoundary(facility, n, entrance)) throw new Error('施設の出入り口が境界上にありません。');
    const snapped = nearestEntrance(facility, n, entrance, entrance.side); snapped.automatic = entrance.automatic; result.push(snapped);
  }
  return result;
}
/** JSONを検証して読み込む。@param source JSON文字列 @returns 検証済み地図 */
export function parseDocument(source: string): MapDocument {
  const raw = object(JSON.parse(source)); if (raw.version !== 1) throw new Error('対応していない保存形式です。');
  const cols = integer(raw.cols, 16, 256), rows = integer(raw.rows, 16, 256);
  if (typeof raw.cellMeters !== 'number' || typeof raw.division !== 'number' || ![5, 10, 20].includes(raw.cellMeters) || ![1, 2, 4].includes(raw.division)) throw new Error('縮尺・分割数が不正です。');
  const north = raw.north === undefined ? 'top' : raw.north;
  if (typeof north !== 'string' || !['top', 'right', 'bottom', 'left'].includes(north)) throw new Error('北の向きが不正です。');
  const doc: MapDocument = { version: 1, name: text(raw.name), cols, rows, cellMeters: raw.cellMeters as MapDocument['cellMeters'], division: raw.division as MapDocument['division'], north: north as Edge, paint: {}, stairs: {}, tracks: {}, facilities: [], labels: [] };
  const paint = object(raw.paint);
  for (const [value, material] of Object.entries(paint)) {
    const at = readCells([value], doc)[0]; if (typeof material !== 'string' || !Object.hasOwn(PAINTS, material)) throw new Error('塗りの種類が不正です。'); doc.paint[at] = material as keyof typeof PAINTS;
  }
  for (const [value, state] of Object.entries(raw.tracks === undefined ? {} : object(raw.tracks))) {
    const at = readCells([value], doc)[0], track = object(state);
    if ((track.kind !== 'single' && track.kind !== 'double') || typeof track.blocksRoad !== 'boolean') throw new Error('軌道の設定が不正です。');
    doc.tracks[at] = { kind: track.kind, blocksRoad: track.blocksRoad };
  }
  for (const [value, direction] of Object.entries(raw.stairs === undefined ? {} : object(raw.stairs))) {
    const at = readCells([value], doc)[0];
    if ((direction !== 'horizontal' && direction !== 'vertical') || !supportsStairs(doc.paint[at])) throw new Error('階段の向き・下地が不正です。');
    doc.stairs[at] = direction;
  }
  if (!Array.isArray(raw.facilities) || !Array.isArray(raw.labels)) throw new Error('アセット一覧が不正です。');
  const ids = new Set<string>();
  for (const item of raw.facilities) {
    const f = object(item), origin = readPoint(f.origin, doc), cells = readCells(f.cells, doc, true);
    if (typeof f.brushed !== 'boolean' || typeof f.appeared !== 'boolean') throw new Error('施設の状態が不正です。');
    if (f.kind !== undefined && f.kind !== 'facility' && f.kind !== 'station') throw new Error('施設の種類が不正です。');
    for (const value of cells) { const p = cell(value); integer(origin.X * doc.division + origin.SX + p.x, 0, cols * doc.division - 1); integer(origin.Y * doc.division + origin.SY + p.y, 0, rows * doc.division - 1); }
    const facility: Facility = { id: text(f.id), kind: f.kind ?? 'facility', name: text(f.name), origin, cells, brushed: f.brushed, appeared: f.appeared, label: readPoint(f.label, doc, true), fontSize: integer(f.fontSize, 8, 72), entrances: [] };
    facility.entrances = readEntrances(f.entrances, facility, doc.division);
    if (ids.has(facility.id)) throw new Error('IDが重複しています。'); ids.add(facility.id); doc.facilities.push(facility);
  }
  for (const item of raw.labels) {
    const l = object(item), label: NameRange = { id: text(l.id), name: text(l.name), cells: readCells(l.cells, doc), label: readPoint(l.label, doc, true), fontSize: integer(l.fontSize, 8, 72) };
    if (ids.has(label.id)) throw new Error('IDが重複しています。'); ids.add(label.id); doc.labels.push(label);
  }
  const stationIssue = stationsError(doc); if (stationIssue) throw new Error(stationIssue);
  return doc;
}
/** Blobをファイルとして書き出す。@param blob ファイル内容 @param filename 保存名 @returns 保存完了、キャンセルならfalse */
export async function download(blob: Blob, filename: string): Promise<boolean> {
  if (window.desktop) {
    if (blob.type === 'application/json') return window.desktop.saveFile(await blob.text(), filename, 'json');
    const bytes = new Uint8Array(await blob.arrayBuffer()); let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return window.desktop.saveFile(btoa(binary), filename, 'png');
  }
  const url = URL.createObjectURL(blob), anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click();
  /** 一時URLを解放する。@param なし @returns なし */
  function release(): void { URL.revokeObjectURL(url); }
  setTimeout(release, 1000);
  return true;
}
