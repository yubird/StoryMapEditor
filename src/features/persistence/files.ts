/**
 * @file 地域モデルの復元と、作品・PNGのファイル出力を扱う。
 * @see [保存・読み込み](../../../docs/specs/L1/io.package-file.md)
 */
import { cloneDrawing, tileLayer } from '../../models/tile-layer.ts';
import { PRESET_LIMIT } from '../../models/presets.ts';
import { readRoutes } from '../routing/persistence.ts';
import { walking, type TravelMode } from '../routing/network.ts';
import { integer, object, text, readPoint, readCells } from './map-values.ts';
import { parseTunnels } from '../tunnel/persistence.ts';
import { readRailRoutes } from '../routing/rail-persistence.ts';
import { supportsRailRoutes, type PackageFormat } from './package-format.ts';
import { parseTrackLines, validateTrackLines } from '../track/persistence.ts';
import { readMapViewport } from './viewport.ts';
import { readDirectionAppearance } from '../directions/appearance.ts';
import { preparePalette } from '../palette/palette.ts';
import { readRangeAppearance } from '../labels/appearance.ts';
import { readWriting } from '../labels/writing.ts';
import { MAP_CELL_METERS, MAP_MIN_SIZE, MAP_MAX_SIZE } from '../map/limits.ts';
import { parsePlacedAsset } from '../placed-assets/persistence.ts';
import { parseFloorplan } from '../floorplan/persistence.ts';
import { PAINTS, type Edge, type MapDocument, type NameRange } from '../../models/map.ts';
import { supportsStairs } from '../brush/stairs.ts';
import { refreshDirectionWarnings } from '../directions/markers.ts';
import { stationOccupancyError } from '../brush/tracks.ts';

/**
 * パッケージから復元した編集用モデルを検証する。
 * @param source JSON文字列
 * @param paletteMaximum 標準色を含む上限
 * @returns 検証済み地図
 */
export function parseMapModel(source: string, paletteMaximum: 20 | typeof PRESET_LIMIT = PRESET_LIMIT): MapDocument {
  return parseMapModelValue(JSON.parse(source), paletteMaximum);
}

/**
 * 展開済みの保存値を検証して地図を復元する。パレット参照先の表示色は入力へ補う。
 * @param source 展開済みの保存値
 * @param paletteMaximum 標準色を含む上限
 * @param travelModes 作品から読むときに使う移動手段
 * @param format 元の作品形式
 * @returns 検証済み地図
 */
export function parseMapModelValue(
  source: unknown,
  paletteMaximum: 20 | typeof PRESET_LIMIT = PRESET_LIMIT,
  travelModes?: readonly TravelMode[],
  format?: PackageFormat,
): MapDocument {
  const raw = object(source);
  if ('version' in raw) {
    throw new Error('対応していない保存形式です。');
  }
  const palettes = preparePalette(raw, paletteMaximum);
  const cols = integer(raw.cols, MAP_MIN_SIZE, MAP_MAX_SIZE);
  const rows = integer(raw.rows, MAP_MIN_SIZE, MAP_MAX_SIZE);
  if (
    typeof raw.cellMeters !== 'number' ||
    typeof raw.division !== 'number' ||
    raw.cellMeters !== MAP_CELL_METERS ||
    ![1, 2, 4].includes(raw.division)
  ) {
    throw new Error('縮尺・分割数が不正です。');
  }
  const north = raw.north;
  if (typeof north !== 'string' || !['top', 'right', 'bottom', 'left'].includes(north)) {
    throw new Error('北の向きが不正です。');
  }
  const doc: MapDocument = {
    palettes,
    name: text(raw.name),
    cols,
    rows,
    cellMeters: raw.cellMeters as MapDocument['cellMeters'],
    division: raw.division as MapDocument['division'],
    north: north as Edge,
    paint: {},
    stairs: {},
    tracks: {},
    facilities: [],
    labels: [],
    directions: [],
    objectNames: { furniture: [], landscape: [] },
    objectColors: [],
  };
  doc.trackLines = parseTrackLines(raw.trackLines, doc);
  const names = object(raw.objectNames);
  for (const kind of ['furniture', 'landscape'] as const) {
    if (!Array.isArray(names[kind]) || names[kind].length > 100000) {
      throw new Error('設置物の名称履歴が不正です。');
    }
    for (const value of names[kind]) {
      const name = text(value).trim();
      if (!name || doc.objectNames[kind].includes(name)) {
        throw new Error('設置物の名称履歴が不正です。');
      }
      doc.objectNames[kind].push(name);
    }
  }
  const paint = object(raw.paint);
  const pixels = tileLayer(paint);
  if (pixels) {
    pixels.visit(
      /**
       * 座標系と素材を編集モデルの制約でも確認する。
       * @param x 列
       * @param y 行
       * @param id 素材
       * @returns なし
       */
      (x, y, id) => {
        if (
          x < 0 ||
          y < 0 ||
          x >= doc.cols * doc.division ||
          y >= doc.rows * doc.division ||
          !Object.hasOwn(PAINTS, id)
        ) {
          throw new Error('塗りの種類が不正です。');
        }
      },
    );
    doc.paint = cloneDrawing(paint) as typeof doc.paint;
  } else {
    for (const [value, material] of Object.entries(paint)) {
      const at = readCells([value], doc)[0];
      if (typeof material !== 'string' || !Object.hasOwn(PAINTS, material)) {
        throw new Error('塗りの種類が不正です。');
      }
      doc.paint[at] = material as keyof typeof PAINTS;
    }
  }
  for (const [value, state] of Object.entries(object(raw.tracks ?? {}))) {
    const at = readCells([value], doc)[0];
    const track = object(state);
    if (track.kind !== 'single' && track.kind !== 'double') {
      throw new Error('線路の設定が不正です。');
    }
    if (track.point !== undefined && typeof track.point !== 'boolean') {
      throw new Error('線路ポイントの設定が不正です。');
    }
    doc.tracks[at] = { kind: track.kind, ...(track.point === undefined ? {} : { point: track.point }) };
  }
  for (const [value, direction] of Object.entries(object(raw.stairs))) {
    const at = readCells([value], doc)[0];
    if ((direction !== 'horizontal' && direction !== 'vertical') || !supportsStairs(doc.paint[at])) {
      throw new Error('段差の向き・下地が不正です。');
    }
    doc.stairs[at] = direction;
  }
  if (!Array.isArray(raw.facilities) || !Array.isArray(raw.labels)) {
    throw new Error('アセット一覧が不正です。');
  }
  const ids = new Set<string>();
  for (const item of raw.facilities) {
    const f = object(item);
    const facility = parsePlacedAsset(f, doc, 'map', !!format && supportsRailRoutes(format));
    if (f.floorplan !== undefined) {
      facility.floorplan = parseFloorplan(f.floorplan);
    }
    if (ids.has(facility.id)) {
      throw new Error('IDが重複しています。');
    }
    ids.add(facility.id);
    doc.facilities.push(facility);
  }
  for (const item of raw.labels) {
    const l = object(item);
    const label: NameRange = {
      ...readRangeAppearance(l),
      ...readWriting(l.writing),
      id: text(l.id),
      name: text(l.name),
      cells: readCells(l.cells, doc),
      label: readPoint(l.label, doc, true),
      fontSize: integer(l.fontSize, 8, 72),
    };
    if (ids.has(label.id)) {
      throw new Error('IDが重複しています。');
    }
    ids.add(label.id);
    doc.labels.push(label);
  }
  if (raw.directions !== undefined) {
    if (!Array.isArray(raw.directions) || raw.directions.length > 100000) {
      throw new Error('行き先一覧が不正です。');
    }
    for (const item of raw.directions) {
      const m = object(item);
      const id = text(m.id);
      const name = text(m.name).trim();
      if (!id || !name || typeof m.warning !== 'boolean' || ids.has(id)) {
        throw new Error('行き先の名前・警告・IDが不正です。');
      }
      ids.add(id);
      doc.directions.push({
        ...readDirectionAppearance(m),
        id,
        name,
        position: readPoint(m.position, doc, true),
        warning: m.warning,
      });
    }
  }
  const viewport = readMapViewport(raw.viewport);
  if (viewport) {
    doc.viewport = viewport;
  }
  doc.tunnels = parseTunnels(raw.tunnels, doc);
  if (doc.tunnels === undefined) {
    delete doc.tunnels;
  }
  refreshDirectionWarnings(doc);
  validateTrackLines(doc);
  if (travelModes || raw.routes !== undefined) {
    doc.routes = readRoutes(
      raw.routes,
      doc,
      travelModes ?? [walking],
      undefined,
      !!format && supportsRailRoutes(format),
    );
  }
  if (raw.railRoutes !== undefined) {
    if (!format || !supportsRailRoutes(format)) {
      throw new Error('この保存形式では軌道ルートを使用できません。');
    }
    doc.railRoutes = readRailRoutes(raw.railRoutes, doc, travelModes ?? []);
  }
  const stationIssue = stationOccupancyError(doc);
  if (stationIssue) {
    throw new Error(stationIssue);
  }
  if (raw.lights !== undefined) {
    doc.lights = structuredClone(raw.lights as MapDocument['lights']);
  }
  return doc;
}
/**
 * 編集対象の地域と全階が4分割か検証する。
 * @param doc 読み込んだ文書
 * @returns なし
 */
export function validateFixedDivision(doc: MapDocument): void {
  if (doc.division !== 4) {
    throw new Error('地域マップの分割数は4である必要があります。');
  }
  for (const facility of doc.facilities) {
    const plan = facility.floorplan;
    if (!plan) {
      continue;
    }
    for (const floor of [plan, ...(plan.basement ? [plan.basement] : []), ...(plan.upperFloors ?? [])]) {
      if (floor.division !== 4) {
        throw new Error('間取りの全階の分割数は4である必要があります。');
      }
    }
  }
}
/** 作品の保存操作ごとに選択結果を保持し、建具修正後の再開にも引き継ぐ。 */
export class ProjectSave {
  token?: string;
  readonly filename: string;
  readonly mode: 'save' | 'save-as';

  /**
   * 作品の保存要求を作る。
   * @param name 作品名
   * @param mode 保存方法
   * @returns なし
   */
  constructor(name: string, mode: 'save' | 'save-as') {
    this.mode = mode;
    this.filename = `${name}.smepkg`;
  }

  /**
   * 必要な場合にだけOSの保存先選択を行う。
   * @param なし
   * @returns 保存を続けられるか
   */
  async choose(): Promise<boolean> {
    if (this.token || !window.desktop?.chooseProjectTarget) {
      return true;
    }
    const token = await window.desktop.chooseProjectTarget(this.filename, this.mode);
    if (!token) {
      return false;
    }
    this.token = token;
    return true;
  }
}

/**
 * Blobをファイルとして書き出す。
 * @param blob ファイル内容
 * @param target 作品の保存要求または画像名
 * @returns 保存完了、キャンセルならfalse
 */
export async function download(blob: Blob, target: ProjectSave | string): Promise<boolean> {
  const filename = typeof target === 'string' ? target : target.filename;
  const project = typeof target === 'string' ? undefined : target;
  if (window.desktop) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return window.desktop.saveFile(
      bytes,
      filename,
      blob.type === 'application/x-smepkg' ? 'smepkg' : blob.type === 'image/png' ? 'png' : unsupportedFormat(),
      project?.mode,
      project?.token,
    );
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  /**
   * 一時URLを解放する。
   * @param なし
   * @returns なし
   */
  function release(): void {
    URL.revokeObjectURL(url);
  }
  setTimeout(release, 1000);
  return true;
}

/**
 * 未対応の出力形式を拒否する。
 * @param なし
 * @returns 常に例外
 */
function unsupportedFormat(): never {
  throw new Error('未対応の保存形式です。');
}
