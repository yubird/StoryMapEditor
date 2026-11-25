import { PAINTS } from '../../models/map.ts';
import { decodeTilePng, encodeTilePng } from './tile-png.ts';

const tileSize = 128;
const maskUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const floorColors = { wood: '#b8733b', tatami: '#d6dfa8', earth: '#e2c6a9', stone: '#d8d8d8', hole: '#22252b' };
const stairsColors = { horizontal: '#b3b3b3', vertical: '#595959' };

type Kind = 'world' | 'region' | 'floor';
type Document = Record<string, unknown>;
type Tile = { tileId: number; x: number; y: number; width: number; height: number };
type Layer = { tiles: Tile[]; palette?: (string | null)[] };
type Index = { origin: { x: number; y: number }; width: number; height: number; pixelsPerBaseCell: number; maxTileSize: number; layers: Record<string, Layer>; labelMasks: Record<string, Layer> };
type LayerDefinition = { path: string; field: string; colors?: Record<string, string> };
export type TileFiles = Map<string, Uint8Array<ArrayBuffer>>;
export type ReadTileFile = (path: string) => Promise<Uint8Array<ArrayBuffer>>;
export const TILED_WORK_FORMAT = { formatVersion: 8, subsetVersion: 0 } as const;

/** 目録・図面のJSONオブジェクトを取得する。@param value JSON値 @returns オブジェクト */
function object(value: unknown): Document {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('図面またはタイル目録が不正です。');
  return value as Document;
}

/** 図面ごとのレイヤー定義を返す。@param kind 図面の種類 @returns レイヤーと復元先 */
function definitions(kind: Kind): LayerDefinition[] {
  const terrain = kind === 'world' ? ['water', 'forest', 'earth', 'gravel'] : Object.keys(PAINTS);
  const colors: Record<string, string> = {};
  for (const id of terrain) colors[id] = PAINTS[id as keyof typeof PAINTS].color;
  const result: LayerDefinition[] = [{ path: 'terrain', field: 'paint', colors }];
  if (kind !== 'world') result.push({ path: 'stairs', field: 'stairs', colors: stairsColors });
  if (kind === 'floor') result.push({ path: 'floors', field: 'floors', colors: floorColors }, { path: 'site', field: 'site' }, { path: 'walkable', field: 'walkable' });
  return result;
}

/** 名称範囲を取り出す。@param drawing 図面 @returns 名称範囲 */
function labels(drawing: Document): Document[] {
  if (drawing.labels === undefined) return [];
  if (!Array.isArray(drawing.labels)) throw new Error('名称範囲一覧が不正です。');
  return drawing.labels.map(object);
}

/** 図面のピクセル寸法と原点を作る。@param dimensions 図面寸法 @param kind 図面の種類 @returns 目録の基礎 */
function drawingIndex(dimensions: Document, kind: Kind): Index {
  const pixelsPerBaseCell = kind === 'world' ? 1 : 4;
  const { cols, rows } = dimensions;
  if (typeof cols !== 'number' || typeof rows !== 'number' || !Number.isSafeInteger(cols * pixelsPerBaseCell) || !Number.isSafeInteger(rows * pixelsPerBaseCell) || cols < 1 || rows < 1) throw new Error('タイルの図面寸法が不正です。');
  return { origin: { x: 0, y: 0 }, width: cols * pixelsPerBaseCell, height: rows * pixelsPerBaseCell, pixelsPerBaseCell, maxTileSize: tileSize, layers: {}, labelMasks: {} };
}

/** 図面のJSONとタイル目録の対応を検証する。@param value 入力目録 @param expected 寸法の期待値 @returns 目録 */
function checkedIndex(value: unknown, expected: Index): Index {
  const index = object(value), origin = object(index.origin);
  if (origin.x !== 0 || origin.y !== 0 || index.width !== expected.width || index.height !== expected.height || index.pixelsPerBaseCell !== expected.pixelsPerBaseCell || index.maxTileSize !== tileSize) throw new Error('タイル目録の座標系が不正です。');
  object(index.layers); object(index.labelMasks);
  return value as Index;
}

/** タイル目録とパレットを検証する。@param value レイヤーの目録 @param index 図面の目録 @param colors 許可する素材と色、省略時はマスク @param path レイヤーの種類 @returns 検証済みレイヤー */
function checkedLayer(value: unknown, index: Index, colors: Record<string, string> | undefined, path: string): Layer {
  const layer = object(value), palette = layer.palette;
  if (!Array.isArray(layer.tiles)) throw new Error('タイル一覧が不正です。');
  if (colors) {
    if (!Array.isArray(palette) || !palette.length || palette.length > 256 || palette[0] !== null || new Set(palette).size !== palette.length ||
      palette.slice(1).some(/** 素材IDを調べる。@param id 素材ID @returns 未定義か */ id => typeof id !== 'string' || !Object.hasOwn(colors, id)) ||
      path === 'stairs' && (palette.length !== 3 || palette[1] !== 'horizontal' || palette[2] !== 'vertical')) throw new Error('タイルの素材パレットが不正です。');
  } else if (palette !== undefined) throw new Error('マスクに素材パレットがあります。');
  const ids = new Set<number>(), blocks = new Map<string, Tile[]>();
  for (const raw of layer.tiles) {
    const tile = object(raw) as Tile;
    const { tileId, x, y, width, height } = tile;
    if (![tileId, x, y, width, height].every(Number.isSafeInteger) || tileId < 1 || ids.has(tileId) || x < 0 || y < 0 ||
      width < 1 || width > tileSize || height < 1 || height > tileSize || width > index.width - x || height > index.height - y) throw new Error('タイルの位置・寸法・IDが不正です。');
    ids.add(tileId);
    for (let row = Math.floor(y / tileSize); row <= Math.floor((y + height - 1) / tileSize); row++) {
      for (let col = Math.floor(x / tileSize); col <= Math.floor((x + width - 1) / tileSize); col++) {
        const key = col + ',' + row, block = blocks.get(key) ?? [];
        if (block.some(/** 矩形の重なりを判定する。@param b 既存タイル @returns 重なるか */ b => x < b.x + b.width && b.x < x + width && y < b.y + b.height && b.y < y + height)) throw new Error('同じレイヤーのタイルが重なっています。');
        block.push(tile); blocks.set(key, block);
      }
    }
  }
  return value as Layer;
}

/** レイヤーを目録の座標に展開する。@param read タイル取得 @param prefix レイヤーパス @param layer タイル一覧 @param verified 検証済みの一式か @returns 編集用セル */
async function restoreLayer(read: ReadTileFile, prefix: string, layer: Layer, verified: boolean): Promise<Record<string, string> | string[]> {
  const entries: Record<string, string> = {}, cells: string[] = [], palette = layer.palette;
  for (const { tileId, x, y, width, height } of layer.tiles) {
    const pixels = await decodeTilePng(await read(prefix + '/' + tileId + '.png'), width, height, palette?.length ?? 0, verified);
    let occupied = false;
    for (let i = 0; i < pixels.length; i++) {
      const value = pixels[i];
      if (!value) continue;
      occupied = true;
      const key = (x + i % width) + ',' + (y + Math.floor(i / width));
      if (palette) entries[key] = palette[value]!;
      else cells.push(key);
    }
    if (!verified && !occupied) throw new Error('全画素が空のタイルがあります。');
  }
  return palette ? entries : cells;
}

/** 図面のタイルを編集用のセル表現に復元する。@param read ファイル取得 @param path 図面パス @param drawing 図面の編集項目 @param dimensions 図面寸法 @param kind 図面の種類 @param verified 検証済みの同一ファイルを読むか @returns 完了 */
export async function restoreDrawingTiles(read: ReadTileFile, path: string, drawing: Document, dimensions: Document, kind: Kind, verified = false): Promise<void> {
  const base = 'tiles/' + path + '/', raw = JSON.parse(decoder.decode(await read(base + 'index.json')));
  const index = verified ? raw as Index : checkedIndex(raw, drawingIndex(dimensions, kind)), layers = definitions(kind), ranges = labels(drawing);
  if (!verified && (Object.keys(index.layers).length !== layers.length || Object.keys(index.labelMasks).length !== ranges.length)) throw new Error('図面とタイル目録のレイヤーが一致しません。');
  for (const { path: layerPath, field, colors } of layers) {
    if (Object.hasOwn(drawing, field)) throw new Error('図面JSONにタイル対象のセルデータがあります。');
    const layer = verified ? index.layers[layerPath] : checkedLayer(index.layers[layerPath], index, colors, layerPath);
    drawing[field] = await restoreLayer(read, base + layerPath, layer, verified);
  }
  const maskIds = new Set<string>();
  for (const range of ranges) {
    const maskId = range.maskId;
    if (typeof maskId !== 'string' || !maskUuid.test(maskId) || maskIds.has(maskId) || Object.hasOwn(range, 'cells')) throw new Error('名称範囲のマスク参照が不正です。');
    maskIds.add(maskId);
    const layer = verified ? index.labelMasks[maskId] : checkedLayer(index.labelMasks[maskId], index, undefined, 'labels');
    range.cells = await restoreLayer(read, base + 'labels/' + maskId, layer, verified);
  }
}

/** 編集モデルのセルをレイヤーのタイルへ書き出す。@param files 出力ファイル @param path レイヤーパス @param index 図面目録 @param data セルデータ @param colors 素材色、省略時はマスク @returns レイヤー目録 */
async function saveLayer(files: TileFiles, path: string, index: Index, data: unknown, colors?: Record<string, string>): Promise<Layer> {
  const palette = colors ? [null, ...Object.keys(colors)] : undefined;
  const rgb = colors && ['#000000', ...Object.values(colors)];
  const cells = colors ? Object.entries(object(data)) : (data as string[]).map(/** マスクのセルを値に変換する。@param cell セル @returns セルと値 */ cell => [cell, 255] as const);
  const blocks = new Map<string, { tile: Tile; pixels: Uint8Array<ArrayBuffer> }>();
  for (const [key, material] of cells) {
    const [x, y] = key.split(',').map(Number);
    const value = palette ? palette.indexOf(material as string) : 255;
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0 || x >= index.width || y >= index.height || key !== x + ',' + y || value < 1) throw new Error('タイルへ保存するセルが不正です。');
    const left = x - x % tileSize, top = y - y % tileSize, block = left + ',' + top;
    let entry = blocks.get(block);
    if (!entry) {
      const width = Math.min(tileSize, index.width - left), height = Math.min(tileSize, index.height - top);
      entry = { tile: { tileId: blocks.size + 1, x: left, y: top, width, height }, pixels: new Uint8Array(width * height) };
      blocks.set(block, entry);
    }
    entry.pixels[(y - top) * entry.tile.width + x - left] = value;
  }
  const tiles: Tile[] = [];
  for (const { tile, pixels } of blocks.values()) {
    files.set(path + '/' + tile.tileId + '.png', await encodeTilePng(tile.width, tile.height, pixels, rgb));
    tiles.push(tile);
  }
  return palette ? { tiles, palette } : { tiles };
}

/** 図面のセルをメタデータからタイルへ分離する。@param files 出力ファイル @param path 図面パス @param drawing 編集用図面 @param dimensions 図面寸法 @param kind 図面の種類 @returns 完了 */
export async function saveDrawingTiles(files: TileFiles, path: string, drawing: Document, dimensions: Document, kind: Kind): Promise<void> {
  const base = 'tiles/' + path + '/', index = drawingIndex(dimensions, kind), maskIds = new Set<string>();
  for (const { path: layerPath, field, colors } of definitions(kind)) {
    index.layers[layerPath] = await saveLayer(files, base + layerPath, index, drawing[field] ?? (colors ? {} : []), colors);
    delete drawing[field];
  }
  for (const range of labels(drawing)) {
    const maskId = typeof range.maskId === 'string' && maskUuid.test(range.maskId) ? range.maskId : crypto.randomUUID();
    if (maskIds.has(maskId)) throw new Error('名称範囲のマスクIDが重複しています。');
    maskIds.add(maskId);
    index.labelMasks[maskId] = await saveLayer(files, base + 'labels/' + maskId, index, range.cells);
    range.maskId = maskId;
    delete range.cells;
  }
  files.set(base + 'index.json', encoder.encode(JSON.stringify(index)));
}

/** 保存された間取りの各階を取得する。@param plan 間取りJSON @returns 階番号と階データ */
export function floorDrawings(plan: unknown): Map<number, Document> {
  const root = object(object(plan).floorplan), floors = new Map<number, Document>([[1, root]]);
  if (root.basement !== undefined) floors.set(0, object(root.basement));
  if (!Array.isArray(root.upperFloors) && root.upperFloors !== undefined) throw new Error('上階一覧が不正です。');
  for (const value of (root.upperFloors as unknown[] ?? [])) {
    const floor = object(value), id = floor.floorId;
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 2 || floors.has(id)) throw new Error('間取りの階番号が不正です。');
    floors.set(id, floor);
  }
  for (const [id, floor] of floors) if (floor.floorId !== id) throw new Error('間取りの階番号が不正です。');
  return floors;
}

/** 保存元の名称範囲と同じマスクIDを編集後も引き継ぐ。@param drawing 保存する図面 @param original 元の目録に対応した図面 @returns なし */
export function retainMaskIds(drawing: Document, original: Document): void {
  const ids = new Map<unknown, unknown>();
  for (const range of labels(original)) ids.set(range.id, range.maskId);
  for (const range of labels(drawing)) {
    const id = ids.get(range.id);
    if (id !== undefined) range.maskId = id;
  }
}

/** 検証済み編集モデルからタイルで復元できるセルを外す。@param drawing 編集モデルの図面 @param original 目録に対応した図面 @param kind 図面の種類 @returns セルデータを除いた図面 */
export function compactDrawing(drawing: Document, original: Document, kind: Kind): Document {
  const result = { ...drawing };
  if (Array.isArray(drawing.labels)) {
    result.labels = labels(drawing).map(/** 名称範囲のセルを除く。@param range 名称範囲 @returns メタデータ */ ({ cells: _cells, ...range }) => range);
    retainMaskIds(result, original);
  }
  for (const { field } of definitions(kind)) delete result[field];
  return result;
}

/** 間取りの編集モデルにある各階と対応する階番号を返す。@param root 間取りの編集モデル @returns 階番号ごとの編集モデル */
export function modelFloors(root: Document): Map<number, Document> {
  const floors = new Map<number, Document>([[1, root]]);
  if (root.basement) floors.set(0, object(root.basement));
  for (const value of (root.upperFloors as unknown[] ?? [])) {
    const floor = object(value);
    floors.set(Number.parseInt(String(floor.level), 10), floor);
  }
  return floors;
}

/** 作品ZIPのタイルを図面単位で照合し、必要なファイルだけを展開する。 */
export class WorkTileArchive {
  private readonly entries = new Map<string, Set<string>>();
  private readonly read: ReadTileFile;

  /** ZIPのタイルパスを仕分けする。@param paths タイルのファイルパス @param plans 地域ごとの間取りID @param read ZIPの項目を読む処理 @returns なし */
  constructor(paths: string[], plans: ReadonlyMap<string, readonly string[]>, read: ReadTileFile) {
    this.read = read;
    const planIds = new Map<string, Set<string>>();
    for (const [id, values] of plans) planIds.set(id, new Set(values));
    for (const path of paths) {
      const match = /^tiles\/(world|regions\/([^/]+)(?:\/floorplans\/([^/]+)\/(0|[1-9]\d*))?)\/(.+)$/.exec(path);
      if (!match || match[2] && (!planIds.has(match[2]) || match[3] && !planIds.get(match[2])!.has(match[3]))) throw new Error('作品に目録外のタイルファイルがあります。');
      const group = this.entries.get(match[1]) ?? new Set<string>();
      group.add(path);
      this.entries.set(match[1], group);
    }
  }

  /** 図面を展開し、目録にあるファイルだけが使われたか確認する。@param path 図面パス @param drawing 図面 @param dimensions 寸法 @param kind 図面の種類 @param capture 検証したバイト列の再利用先 @returns 完了 */
  async restore(path: string, drawing: Document, dimensions: Document, kind: Kind, capture?: TileFiles): Promise<void> {
    const expected = new Set(this.entries.get(path));
    const read = this.read;
    await restoreDrawingTiles(load, path, drawing, dimensions, kind);
    if (expected.size) throw new Error('図面に目録外のタイルファイルがあります。');
    /** 目録で使ったファイルを取り除いてから読む。@param name ファイルパス @returns 展開済みバイト列 */
    async function load(name: string): Promise<Uint8Array<ArrayBuffer>> {
      if (!expected.delete(name)) throw new Error('図面目録が参照するファイルがありません。');
      const bytes = await read(name);
      capture?.set(name, bytes);
      return bytes;
    }
  }

  /** 間取りの全階を展開する。@param path 間取りの地域からのパス @param plan 間取りデータ @param capture 検証したバイト列の再利用先 @returns 完了 */
  async restorePlan(path: string, plan: unknown, capture?: TileFiles): Promise<void> {
    const floors = floorDrawings(plan), prefix = path + '/';
    for (const key of this.entries.keys()) if (key.startsWith(prefix) && !floors.has(Number(key.slice(prefix.length)))) throw new Error('間取りに目録外の階のタイルがあります。');
    for (const [id, floor] of floors) await this.restore(prefix + id, floor, floor, 'floor', capture);
  }

  /** 間取りや地域を未編集のまま引き継ぐ際のタイルを取得する。@param files 出力先 @param prefix 図面のパス、子階を含む @returns 完了 */
  async copy(files: TileFiles, prefix: string): Promise<void> {
    for (const [path, names] of this.entries) if (path === prefix || path.startsWith(prefix + '/')) {
      for (const name of names) files.set(name, await this.read(name));
    }
  }
}
