import { parseTunnels } from '../tunnel/persistence.ts';
import { parseTrackLines, validateTrackLines } from '../track/persistence.ts';
import { readMapViewport } from './viewport.ts';
import { readDirectionAppearance } from '../directions/appearance.ts';
import { preparePalette } from '../palette/palette.ts';
import { readRangeAppearance } from '../labels/appearance.ts';
import { readWriting } from '../labels/writing.ts';
import { MAP_CELL_METERS, MAP_MIN_SIZE, MAP_MAX_SIZE } from '../map/limits.ts';
import { parsePlacedAsset } from '../placed-assets/persistence.ts';
import { parseFloorplan } from '../floorplan/persistence.ts';
import { PAINTS, type CellKey, type Edge, type GridPoint, type MapDocument, type NameRange } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';
import { supportsStairs } from '../brush/stairs.ts';
import { refreshDirectionWarnings } from '../directions/markers.ts';
import { stationOccupancyError } from '../brush/tracks.ts';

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
/** パッケージから復元した編集用モデルを検証する。@param source JSON文字列 @param paletteMaximum 標準色を含む上限 @returns 検証済み地図 */
export function parseMapModel(source: string, paletteMaximum: 20 | 40 = 20): MapDocument {
  return parseMapModelValue(JSON.parse(source), paletteMaximum);
}

/** 展開済みの保存値を検証して地図を復元する。パレット参照先の表示色は入力へ補う。@param source 展開済みの保存値 @param paletteMaximum 標準色を含む上限 @returns 検証済み地図 */
export function parseMapModelValue(source: unknown, paletteMaximum: 20 | 40 = 20): MapDocument {
  const raw = object(source); if ('version' in raw) throw new Error('対応していない保存形式です。');
  const palettes = preparePalette(raw, paletteMaximum);
  const cols = integer(raw.cols, MAP_MIN_SIZE, MAP_MAX_SIZE), rows = integer(raw.rows, MAP_MIN_SIZE, MAP_MAX_SIZE);
  if (typeof raw.cellMeters !== 'number' || typeof raw.division !== 'number' || raw.cellMeters !== MAP_CELL_METERS || ![1, 2, 4].includes(raw.division)) throw new Error('縮尺・分割数が不正です。');
  const north = raw.north;
  if (typeof north !== 'string' || !['top', 'right', 'bottom', 'left'].includes(north)) throw new Error('北の向きが不正です。');
  const doc: MapDocument = { palettes, name: text(raw.name), cols, rows, cellMeters: raw.cellMeters as MapDocument['cellMeters'], division: raw.division as MapDocument['division'], north: north as Edge, paint: {}, stairs: {}, tracks: {}, facilities: [], labels: [], directions: [], objectNames: { furniture: [], landscape: [] }, objectColors: [] };
  doc.trackLines = parseTrackLines(raw.trackLines, doc);
  const names = object(raw.objectNames);
  for (const kind of ['furniture', 'landscape'] as const) {
    if (!Array.isArray(names[kind]) || names[kind].length > 100000) throw new Error('設置物の名称履歴が不正です。');
    for (const value of names[kind]) { const name = text(value).trim(); if (!name || doc.objectNames[kind].includes(name)) throw new Error('設置物の名称履歴が不正です。'); doc.objectNames[kind].push(name); }
  }
  const paint = object(raw.paint);
  for (const [value, material] of Object.entries(paint)) {
    const at = readCells([value], doc)[0]; if (typeof material !== 'string' || !Object.hasOwn(PAINTS, material)) throw new Error('塗りの種類が不正です。'); doc.paint[at] = material as keyof typeof PAINTS;
  }
  for (const [value, state] of Object.entries(object(raw.tracks ?? {}))) {
    const at = readCells([value], doc)[0], track = object(state);
    if ((track.kind !== 'single' && track.kind !== 'double')) throw new Error('軌道の設定が不正です。');
    if (track.point !== undefined && typeof track.point !== 'boolean') throw new Error('軌道ポイントの設定が不正です。');
    doc.tracks[at] = { kind: track.kind, ...(track.point === undefined ? {} : { point: track.point }) };
  }
  for (const [value, direction] of Object.entries(object(raw.stairs))) {
    const at = readCells([value], doc)[0];
    if ((direction !== 'horizontal' && direction !== 'vertical') || !supportsStairs(doc.paint[at])) throw new Error('段差の向き・下地が不正です。');
    doc.stairs[at] = direction;
  }
  if (!Array.isArray(raw.facilities) || !Array.isArray(raw.labels)) throw new Error('アセット一覧が不正です。');
  const ids = new Set<string>();
  for (const item of raw.facilities) {
    const f = object(item), facility = parsePlacedAsset(f, doc);
    if (f.floorplan !== undefined) facility.floorplan = parseFloorplan(f.floorplan);
    if (ids.has(facility.id)) throw new Error('IDが重複しています。'); ids.add(facility.id); doc.facilities.push(facility);
  }
  for (const item of raw.labels) {
    const l = object(item), label: NameRange = { ...readRangeAppearance(l), ...readWriting(l.writing), id: text(l.id), name: text(l.name), cells: readCells(l.cells, doc), label: readPoint(l.label, doc, true), fontSize: integer(l.fontSize, 8, 72) };
    if (ids.has(label.id)) throw new Error('IDが重複しています。'); ids.add(label.id); doc.labels.push(label);
  }
  if (raw.directions !== undefined) {
    if (!Array.isArray(raw.directions) || raw.directions.length > 100000) throw new Error('行き先一覧が不正です。');
    for (const item of raw.directions) {
      const m = object(item), id = text(m.id), name = text(m.name).trim();
      if (!id || !name || typeof m.warning !== 'boolean' || ids.has(id)) throw new Error('行き先の名前・警告・IDが不正です。');
      ids.add(id); doc.directions.push({ ...readDirectionAppearance(m), id, name, position: readPoint(m.position, doc, true), warning: m.warning });
    }
  }
  const viewport = readMapViewport(raw.viewport); if (viewport) doc.viewport = viewport;
  doc.tunnels = parseTunnels(raw.tunnels, doc); if (doc.tunnels === undefined) delete doc.tunnels;
  refreshDirectionWarnings(doc);
  validateTrackLines(doc);
  const stationIssue = stationOccupancyError(doc); if (stationIssue) throw new Error(stationIssue);
  if (raw.lights !== undefined) doc.lights = structuredClone(raw.lights as MapDocument['lights']);
  return doc;
}
/** 編集対象の地域と全階が4分割か検証する。@param doc 読み込んだ文書 @returns なし */
export function validateFixedDivision(doc: MapDocument): void {
  if (doc.division !== 4) throw new Error('地域マップの分割数は4である必要があります。');
  for (const facility of doc.facilities) {
    const plan = facility.floorplan; if (!plan) continue;
    for (const floor of [plan, ...(plan.basement ? [plan.basement] : []), ...(plan.upperFloors ?? [])]) {
      if (floor.division !== 4) throw new Error('間取りの全階の分割数は4である必要があります。');
    }
  }
}
/** Blobをファイルとして書き出す。@param blob ファイル内容 @param filename 保存名 @param project 文書の保存方式 @returns 保存完了、キャンセルならfalse */
export async function download(blob: Blob, filename: string, project?: 'save' | 'save-as'): Promise<boolean> {
  if (window.desktop) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return window.desktop.saveFile(bytes, filename, blob.type === 'application/x-smepkg' ? 'smepkg' : blob.type === 'application/x-storymap-palette' ? 'smepalette' : blob.type === 'image/png' ? 'png' : unsupportedFormat(), project);
  }
  const url = URL.createObjectURL(blob), anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click();
  /** 一時URLを解放する。@param なし @returns なし */
  function release(): void { URL.revokeObjectURL(url); }
  setTimeout(release, 1000);
  return true;
}

/** 未対応の出力形式を拒否する。@param なし @returns 常に例外 */
function unsupportedFormat(): never { throw new Error('未対応の保存形式です。'); }
