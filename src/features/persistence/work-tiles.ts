import { pixelView, tileLayer, type PixelTile } from '../../models/tile-layer.ts';
import { convertLabelCoordinates } from './label-coordinates.ts';
import { unpackEntry } from './work-compression.ts';
import { supportsGrass, TILED_WORK_FORMAT, type PackageFormat } from './package-format.ts';
import { PAINTS } from '../../models/map.ts';
import { mapDrawingGrid, type DrawingGrid, type PixelMapping } from '../canvas/drawing-grid.ts';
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
type Index = {
  origin: { x: number; y: number };
  width: number;
  height: number;
  pixelsPerBaseCell: number;
  maxTileSize: number;
  layers: Record<string, Layer>;
  labelMasks: Record<string, Layer>;
};
type LayerDefinition = { path: string; field: string; colors?: Record<string, string> };
export type TileFiles = Map<string, Uint8Array<ArrayBuffer>>;
export type ReadTileFile = (path: string) => Promise<Uint8Array<ArrayBuffer>>;
export { TILED_WORK_FORMAT };
export const WORLD_TERRAIN: readonly string[] = ['water', 'forest', 'earth', 'gravel', 'mountain', 'grass'];

/**
 * 変換で元の形式番号が失われる前に、草を使えない作品への混入を検出する。
 * @param index 図面のタイル目録
 * @returns なし
 */
function checkTerrainFormat(index: unknown): void {
  const palette = object(object(object(index).layers).terrain).palette;
  if (Array.isArray(palette) && palette.includes('grass')) {
    throw new Error('この保存形式では地形の素材パレットに草を使用できません。');
  }
}

/**
 * 未展開の地域や間取りも形式更新前の素材制限で検査し、元の圧縮バイト列を維持する。
 * @param path ZIP内の項目名
 * @param bytes 保存用に取得した項目
 * @param format 読み込み元の作品形式
 * @returns 検査の完了
 */
export async function checkSourceTileFormat(
  path: string,
  bytes: Uint8Array<ArrayBuffer>,
  format: PackageFormat,
): Promise<void> {
  if (!supportsGrass(format) && path.startsWith('tiles/') && path.endsWith('/index.json')) {
    checkTerrainFormat(JSON.parse(decoder.decode(await unpackEntry(bytes))));
  }
}

/**
 * 目録・図面のJSONオブジェクトを取得する。
 * @param value JSON値
 * @returns オブジェクト
 */
function object(value: unknown): Document {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('図面またはタイル目録が不正です。');
  }
  return value as Document;
}

/**
 * 図面ごとのレイヤー定義を返す。
 * @param kind 図面の種類
 * @returns レイヤーと復元先
 */
function definitions(kind: Kind): LayerDefinition[] {
  const terrain = kind === 'world' ? WORLD_TERRAIN : Object.keys(PAINTS);
  const colors: Record<string, string> = {};
  for (const id of terrain) {
    if (id !== 'mountain') {
      colors[id] = PAINTS[id as keyof typeof PAINTS].color;
    }
  }
  if (kind !== 'floor') {
    colors.mountain = PAINTS.mountain.color;
  }
  const result: LayerDefinition[] = [{ path: 'terrain', field: 'paint', colors }];
  if (kind !== 'world') {
    result.push({ path: 'stairs', field: 'stairs', colors: stairsColors });
  }
  if (kind === 'floor') {
    result.push({ path: 'floors', field: 'floors', colors: floorColors }, { path: 'site', field: 'site' });
  }
  return result;
}

/**
 * 名称範囲を取り出す。
 * @param drawing 図面
 * @returns 名称範囲
 */
function labels(drawing: Document): Document[] {
  if (drawing.labels === undefined) {
    return [];
  }
  if (!Array.isArray(drawing.labels)) {
    throw new Error('名称範囲一覧が不正です。');
  }
  return drawing.labels.map(object);
}

/**
 * 図面のピクセル寸法と原点を作る。
 * @param dimensions 図面寸法
 * @param kind 図面の種類
 * @returns 目録の基礎
 */
function drawingIndex(dimensions: Document, kind: Kind): Index {
  const pixelsPerBaseCell = kind === 'world' ? 1 : 4;
  const { cols, rows } = dimensions;
  if (
    typeof cols !== 'number' ||
    typeof rows !== 'number' ||
    !Number.isSafeInteger(cols * pixelsPerBaseCell) ||
    !Number.isSafeInteger(rows * pixelsPerBaseCell) ||
    cols < 1 ||
    rows < 1
  ) {
    throw new Error('タイルの図面寸法が不正です。');
  }
  return {
    origin: { x: 0, y: 0 },
    width: cols * pixelsPerBaseCell,
    height: rows * pixelsPerBaseCell,
    pixelsPerBaseCell,
    maxTileSize: tileSize,
    layers: {},
    labelMasks: {},
  };
}

/**
 * 図面のJSONとタイル目録の対応を検証する。
 * @param value 入力目録
 * @param expected 寸法の期待値
 * @returns 目録
 */
function checkedIndex(value: unknown, expected: Index): Index {
  const index = object(value);
  const origin = object(index.origin);
  if (
    origin.x !== 0 ||
    origin.y !== 0 ||
    index.width !== expected.width ||
    index.height !== expected.height ||
    index.pixelsPerBaseCell !== expected.pixelsPerBaseCell ||
    index.maxTileSize !== tileSize
  ) {
    throw new Error('タイル目録の座標系が不正です。');
  }
  object(index.layers);
  object(index.labelMasks);
  return value as Index;
}

/**
 * タイル目録とパレットを検証する。
 * @param value レイヤーの目録
 * @param index 図面の目録
 * @param colors 許可する素材と色、省略時はマスク
 * @param path レイヤーの種類
 * @returns 検証済みレイヤー
 */
function checkedLayer(value: unknown, index: Index, colors: Record<string, string> | undefined, path: string): Layer {
  const layer = object(value);
  const palette = layer.palette;
  if (!Array.isArray(layer.tiles)) {
    throw new Error('タイル一覧が不正です。');
  }
  if (colors) {
    if (
      !Array.isArray(palette) ||
      !palette.length ||
      palette.length > 256 ||
      palette[0] !== null ||
      new Set(palette).size !== palette.length ||
      palette.slice(1).some(
        /**
         * 素材IDを調べる。
         * @param id 素材ID
         * @returns 未定義か
         */
        id => typeof id !== 'string' || !Object.hasOwn(colors, id),
      ) ||
      (path === 'stairs' && (palette.length !== 3 || palette[1] !== 'horizontal' || palette[2] !== 'vertical'))
    ) {
      throw new Error('タイルの素材パレットが不正です。');
    }
  } else if (palette !== undefined) {
    throw new Error('マスクに素材パレットがあります。');
  }
  const ids = new Set<number>();
  const blocks = new Map<string, Tile[]>();
  for (const raw of layer.tiles) {
    const tile = object(raw) as Tile;
    const { tileId, x, y, width, height } = tile;
    if (
      ![tileId, x, y, width, height].every(Number.isSafeInteger) ||
      tileId < 1 ||
      ids.has(tileId) ||
      x < 0 ||
      y < 0 ||
      width < 1 ||
      width > tileSize ||
      height < 1 ||
      height > tileSize ||
      width > index.width - x ||
      height > index.height - y
    ) {
      throw new Error('タイルの位置・寸法・IDが不正です。');
    }
    ids.add(tileId);
    for (let row = Math.floor(y / tileSize); row <= Math.floor((y + height - 1) / tileSize); row++) {
      for (let col = Math.floor(x / tileSize); col <= Math.floor((x + width - 1) / tileSize); col++) {
        const key = col + ',' + row;
        const block = blocks.get(key) ?? [];
        if (
          block.some(
            /**
             * 矩形の重なりを判定する。
             * @param b 既存タイル
             * @returns 重なるか
             */
            b => x < b.x + b.width && b.x < x + width && y < b.y + b.height && b.y < y + height,
          )
        ) {
          throw new Error('同じレイヤーのタイルが重なっています。');
        }
        block.push(tile);
        blocks.set(key, block);
      }
    }
  }
  return value as Layer;
}

/**
 * レイヤーを目録の座標に展開する。
 * @param read タイル取得
 * @param prefix レイヤーパス
 * @param layer タイル一覧
 * @param verified 検証済みの一式か
 * @param numeric 画素を保持するか
 * @returns 編集用セル
 */
async function restoreLayer(
  read: ReadTileFile,
  prefix: string,
  layer: Layer,
  verified: boolean,
  numeric: boolean,
): Promise<unknown> {
  const tiles: PixelTile[] = [];
  const entries: Record<string, string> = {};
  const cells: string[] = [];
  const palette = layer.palette;
  for (const { tileId, x, y, width, height } of layer.tiles) {
    const pixels = await decodeTilePng(
      await read(prefix + '/' + tileId + '.png'),
      width,
      height,
      palette?.length ?? 0,
      verified,
    );
    if (numeric) {
      if (!verified && !pixels.some(Boolean)) {
        throw new Error('全画素が空のタイルがあります。');
      }
      tiles.push({ x, y, width, height, pixels });
      continue;
    }
    let occupied = false;
    for (let i = 0; i < pixels.length; i++) {
      const value = pixels[i];
      if (!value) {
        continue;
      }
      occupied = true;
      const key = x + (i % width) + ',' + (y + Math.floor(i / width));
      if (palette) {
        entries[key] = palette[value]!;
      } else {
        cells.push(key);
      }
    }
    if (!verified && !occupied) {
      throw new Error('全画素が空のタイルがあります。');
    }
  }
  return numeric ? pixelView({ tiles, palette }) : palette ? entries : cells;
}

/**
 * 図面のタイルを編集用のセル表現に復元する。
 * @param read ファイル取得
 * @param path 図面パス
 * @param drawing 図面の編集項目
 * @param dimensions 図面寸法
 * @param kind 図面の種類
 * @param verified 検証済みの同一ファイルを読むか
 * @param numeric 検証時も画素を保持するか
 * @param format タイルの読み込み元の作品形式
 * @returns 完了
 */
export async function restoreDrawingTiles(
  read: ReadTileFile,
  path: string,
  drawing: Document,
  dimensions: Document,
  kind: Kind,
  verified = false,
  numeric = verified || kind === 'world',
  format: PackageFormat = TILED_WORK_FORMAT,
): Promise<void> {
  const base = 'tiles/' + path + '/';
  const raw = JSON.parse(decoder.decode(await read(base + 'index.json')));
  const index = verified ? (raw as Index) : checkedIndex(raw, drawingIndex(dimensions, kind));
  if (!supportsGrass(format)) {
    checkTerrainFormat(index);
  }
  const layers = definitions(kind);
  const ranges = labels(drawing);
  if (
    !verified &&
    (Object.keys(index.layers).length !== layers.length || Object.keys(index.labelMasks).length !== ranges.length)
  ) {
    throw new Error('図面とタイル目録のレイヤーが一致しません。');
  }
  for (const { path: layerPath, field, colors } of layers) {
    if (Object.hasOwn(drawing, field)) {
      throw new Error('図面JSONにタイル対象のセルデータがあります。');
    }
    const layer = verified ? index.layers[layerPath] : checkedLayer(index.layers[layerPath], index, colors, layerPath);
    drawing[field] = await restoreLayer(read, base + layerPath, layer, verified, numeric);
  }
  const maskIds = new Set<string>();
  for (const range of ranges) {
    const maskId = range.maskId;
    if (typeof maskId !== 'string' || !maskUuid.test(maskId) || maskIds.has(maskId) || Object.hasOwn(range, 'cells')) {
      throw new Error('名称範囲のマスク参照が不正です。');
    }
    maskIds.add(maskId);
    const layer = verified
      ? index.labelMasks[maskId]
      : checkedLayer(index.labelMasks[maskId], index, undefined, 'labels');
    range.cells = await restoreLayer(read, base + 'labels/' + maskId, layer, verified, numeric);
  }
  if (!verified) {
    if (kind === 'floor' && 'walkable' in drawing) {
      throw new Error('間取りには通行可能域を保存できません。');
    }
    convertLabelCoordinates(drawing, index.pixelsPerBaseCell, false);
  }
}

type Rectangle = Omit<Tile, 'tileId'>;
type TilePixels = { tile: Tile; pixels?: Uint8Array<ArrayBuffer>; original?: Tile };

/**
 * 矩形から重なる範囲を除く。
 * @param area 元の矩形
 * @param cut 除く矩形
 * @returns 重ならない残りの矩形
 */
function subtractRectangle(area: Rectangle, cut: Rectangle): Rectangle[] {
  const right = area.x + area.width;
  const bottom = area.y + area.height;
  const x = Math.max(area.x, cut.x);
  const y = Math.max(area.y, cut.y);
  const endX = Math.min(right, cut.x + cut.width);
  const endY = Math.min(bottom, cut.y + cut.height);
  if (x >= endX || y >= endY) {
    return [area];
  }
  const remaining: Rectangle[] = [];
  if (area.y < y) {
    remaining.push({ x: area.x, y: area.y, width: area.width, height: y - area.y });
  }
  if (endY < bottom) {
    remaining.push({ x: area.x, y: endY, width: area.width, height: bottom - endY });
  }
  if (area.x < x) {
    remaining.push({ x: area.x, y, width: x - area.x, height: endY - y });
  }
  if (endX < right) {
    remaining.push({ x: endX, y, width: right - endX, height: endY - y });
  }
  return remaining;
}

/**
 * 矩形にセルが含まれるか判定する。
 * @param rect 矩形
 * @param x 列
 * @param y 行
 * @returns 含まれるか
 */
function contains(rect: Rectangle, x: number, y: number): boolean {
  return rect.x <= x && x < rect.x + rect.width && rect.y <= y && y < rect.y + rect.height;
}

/**
 * 元の区間を新しい座標へ写す。削除された基準セルは飛ばす。
 * @param start 区間の始点
 * @param size 長さ
 * @param limit 現在の図面寸法
 * @param division 分割数
 * @param mapping 基準セルの対応
 * @returns 保存できる区間
 */
function moveInterval(
  start: number,
  size: number,
  limit: number,
  division: number,
  mapping?: Int32Array,
): { start: number; size: number } | undefined {
  if (!mapping) {
    return start < limit ? { start, size: Math.min(size, limit - start) } : undefined;
  }
  let first = limit;
  let last = -1;
  for (let pixel = start; pixel < start + size; pixel++) {
    const cell = mapping[Math.floor(pixel / division)];
    if (cell < 0) {
      continue;
    }
    const next = cell * division + (pixel % division);
    first = Math.min(first, next);
    last = Math.max(last, next);
  }
  const length = last - first + 1;
  return length > 0 && length <= tileSize ? { start: first, size: length } : undefined;
}

/**
 * 編集したレイヤーを前回のタイルIDと領域を使って保存する。
 * @param source 前回のファイル
 * @param output 新しいファイル
 * @param path レイヤーのパス
 * @param index 図面目録
 * @param data セルデータ
 * @param mapping 行・列編集後の位置対応
 * @param colors 素材色、省略時はマスク
 * @param previous 前回のレイヤー目録
 * @returns 保存したレイヤー目録
 */
async function saveLayer(
  source: TileFiles,
  output: TileFiles,
  path: string,
  index: Index,
  data: unknown,
  mapping: PixelMapping,
  colors?: Record<string, string>,
  previous?: Layer,
): Promise<Layer> {
  const numeric = tileLayer(data);
  const cells = numeric
    ? []
    : colors
      ? Object.entries(object(data))
      : (data as string[]).map(
          /**
           * マスクのセルを値に変換する。
           * @param cell セル
           * @returns セルと値
           */
          cell => [cell, 255] as const,
        );
  const palette = colors
    ? [
        ...(previous?.palette ?? [
          null,
          ...Object.keys(colors).filter(
            /**
             * 山と草は使用時に追加する。
             * @param id 素材ID
             * @returns 初期パレットに含めるか
             */
            id => id !== 'mountain' && id !== 'grass',
          ),
        ]),
      ]
    : undefined;
  if (palette && colors) {
    if (numeric) {
      const used = new Set<string>();
      numeric.visit(
        /**
         * 初出素材の順序を得る。
         * @param _x 列
         * @param _y 行
         * @param material 素材
         * @returns なし
         */
        (_x, _y, material) => {
          used.add(material);
        },
      );
      for (const id of used) {
        if (Object.hasOwn(colors, id) && !palette.includes(id)) {
          palette.push(id);
        }
      }
    }
    for (const [, material] of cells) {
      if (typeof material === 'string' && Object.hasOwn(colors, material) && !palette.includes(material)) {
        palette.push(material);
      }
    }
  }
  const rgb =
    palette &&
    colors &&
    palette.map(
      /**
       * 素材の表示色を得る。
       * @param material 素材ID
       * @returns RGB
       */
      material => (material === null ? '#000000' : colors[material]),
    );
  const reserved = new Set<number>();
  const existing = new Map<string, TilePixels[]>();
  const free = new Map<string, Rectangle[]>();
  const used = new Set<TilePixels>();
  const created = new Map<Rectangle, TilePixels>();
  let highestId = 0;
  for (const original of previous?.tiles ?? []) {
    reserved.add(original.tileId);
    highestId = Math.max(highestId, original.tileId);
    const cols = moveInterval(original.x, original.width, index.width, index.pixelsPerBaseCell, mapping.x);
    const rows = moveInterval(original.y, original.height, index.height, index.pixelsPerBaseCell, mapping.y);
    if (!cols || !rows) {
      continue;
    }
    const tile = { tileId: original.tileId, x: cols.start, y: rows.start, width: cols.size, height: rows.size };
    const entry = { tile, original };
    for (let y = Math.floor(tile.y / tileSize); y <= Math.floor((tile.y + tile.height - 1) / tileSize); y++) {
      for (let x = Math.floor(tile.x / tileSize); x <= Math.floor((tile.x + tile.width - 1) / tileSize); x++) {
        const key = x + ',' + y;
        const entries = existing.get(key) ?? [];
        entries.push(entry);
        existing.set(key, entries);
      }
    }
  }
  let nextId = highestId < Number.MAX_SAFE_INTEGER ? highestId + 1 : 1;
  if (numeric) {
    if (!!colors !== !!numeric.data.palette) {
      throw new Error('タイルの種類が一致しません。');
    }
    const remap = numeric.data.palette?.map(
      /**
       * 保存先の番号へ変換する。
       * @param id 素材
       * @returns 保存番号
       */
      id => palette!.indexOf(id),
    );
    for (const t of numeric.data.tiles) {
      const group = existing.get(Math.floor(t.x / tileSize) + ',' + Math.floor(t.y / tileSize));
      const match = group?.find(
        /**
         * 前回と同じ矩形を探す。
         * @param entry 候補
         * @returns 同じ矩形か
         */
        ({ tile }) => tile.x === t.x && tile.y === t.y && tile.width === t.width && tile.height === t.height,
      );
      if (
        match &&
        (!remap ||
          remap.every(
            /**
             * 番号の互換を調べる。
             * @param v 新番号
             * @param i 旧番号
             * @returns 一致するか
             */
            (v, i) => v === i,
          ))
      ) {
        if (t.pixels.some(Boolean)) {
          match.pixels = new Uint8Array(t.pixels);
          used.add(match);
        }
        continue;
      }
      for (let i = 0; i < t.pixels.length; i++) {
        const v = t.pixels[i];
        if (v) {
          put(t.x + (i % t.width), t.y + Math.floor(i / t.width), remap ? remap[v] : 255);
        }
      }
    }
  } else {
    for (const [key, material] of cells) {
      const [x, y] = key.split(',').map(Number);
      if (key !== x + ',' + y) {
        throw new Error('タイルへ保存するセルが不正です。');
      }
      put(x, y, palette ? palette.indexOf(material as string) : 255);
    }
  }
  /**
   * 位置やパレットが変わった画素を保存先へ配置する。
   * @param x 列
   * @param y 行
   * @param value 保存番号
   * @returns なし
   */
  function put(x: number, y: number, value: number): void {
    if (
      !Number.isSafeInteger(x) ||
      !Number.isSafeInteger(y) ||
      x < 0 ||
      y < 0 ||
      x >= index.width ||
      y >= index.height ||
      !Number.isInteger(value) ||
      value < 1
    ) {
      throw new Error('タイルへ保存するセルが不正です。');
    }
    const col = Math.floor(x / tileSize);
    const row = Math.floor(y / tileSize);
    const block = col + ',' + row;
    const old = existing.get(block) ?? [];
    let entry = old.find(
      /**
       * セルを含む既存タイルを選ぶ。
       * @param candidate タイル
       * @returns セルを含むか
       */
      candidate => contains(candidate.tile, x, y),
    );
    if (!entry) {
      let available = free.get(block);
      if (!available) {
        const left = col * tileSize;
        const top = row * tileSize;
        available = [
          {
            x: left,
            y: top,
            width: Math.min(tileSize, index.width - left),
            height: Math.min(tileSize, index.height - top),
          },
        ];
        for (const { tile } of old) {
          available = available.flatMap(
            /**
             * 既存タイルの場所を除く。
             * @param area 空き領域
             * @returns 残った空き領域
             */
            area => subtractRectangle(area, tile),
          );
        }
        free.set(block, available);
      }
      const area = available.find(
        /**
         * セルを含む空き領域を選ぶ。
         * @param candidate 領域
         * @returns セルを含むか
         */
        candidate => contains(candidate, x, y),
      )!;
      entry = created.get(area);
      if (!entry) {
        while (reserved.has(nextId)) {
          nextId = nextId === Number.MAX_SAFE_INTEGER ? 1 : nextId + 1;
        }
        entry = { tile: { ...area, tileId: nextId } };
        reserved.add(nextId);
        created.set(area, entry);
      }
    }
    const { tile } = entry;
    entry.pixels ??= new Uint8Array(tile.width * tile.height);
    entry.pixels[(y - tile.y) * tile.width + x - tile.x] = value;
    used.add(entry);
  }
  const tiles: Tile[] = [];
  for (const { tile, pixels, original } of used) {
    const name = path + '/' + tile.tileId + '.png';
    const old = source.get(name);
    let bytes: Uint8Array<ArrayBuffer> | undefined;
    if (
      old &&
      original?.width === tile.width &&
      original.height === tile.height &&
      previous?.palette?.length === palette?.length
    ) {
      const prior = await decodeTilePng(old, tile.width, tile.height, palette?.length ?? 0);
      if (
        prior.every(
          /**
           * 画素の変更を確認する。
           * @param value 元の画素
           * @param i 位置
           * @returns 一致するか
           */
          (value, i) => value === pixels![i],
        )
      ) {
        bytes = old;
      }
    }
    output.set(name, bytes ?? (await encodeTilePng(tile.width, tile.height, pixels!, rgb)));
    tiles.push(tile);
  }
  tiles.sort(
    /**
     * 目録をID順に並べる。
     * @param a 左項
     * @param b 右項
     * @returns 順序
     */
    (a, b) => a.tileId - b.tileId,
  );
  return palette ? { tiles, palette } : { tiles };
}

/**
 * 図面のセルをメタデータから分離し、確定目録にないPNGを保存対象から除く。
 * @param files 出力ファイル
 * @param path 図面パス
 * @param drawing 編集用図面
 * @param dimensions 図面寸法
 * @param kind 図面の種類
 * @param grid 保存元と編集中の座標の対応
 * @returns 完了
 */
export async function saveDrawingTiles(
  files: TileFiles,
  path: string,
  drawing: Document,
  dimensions: Document,
  kind: Kind,
  grid?: { source?: DrawingGrid; target?: DrawingGrid },
): Promise<void> {
  const base = 'tiles/' + path + '/';
  const indexPath = base + 'index.json';
  const index = drawingIndex(dimensions, kind);
  const maskIds = new Set<string>();
  convertLabelCoordinates(drawing, index.pixelsPerBaseCell, true);
  const previousBytes = await unpackEntry(files.get(indexPath));
  const previous = previousBytes ? (JSON.parse(decoder.decode(previousBytes)) as Index) : undefined;
  const mapping =
    previous && grid ? mapDrawingGrid(grid.source, grid.target, previous, index, index.pixelsPerBaseCell) : {};
  const output: TileFiles = new Map();
  for (const { path: layerPath, field, colors } of definitions(kind)) {
    const old = previous && checkedLayer(previous.layers[layerPath], previous, colors, layerPath);
    index.layers[layerPath] = await saveLayer(
      files,
      output,
      base + layerPath,
      index,
      drawing[field] ?? (colors ? {} : []),
      mapping,
      colors,
      old,
    );
    delete drawing[field];
  }
  for (const range of labels(drawing)) {
    const maskId = typeof range.maskId === 'string' && maskUuid.test(range.maskId) ? range.maskId : crypto.randomUUID();
    if (maskIds.has(maskId)) {
      throw new Error('名称範囲のマスクIDが重複しています。');
    }
    maskIds.add(maskId);
    const old =
      previous && Object.hasOwn(previous.labelMasks, maskId)
        ? checkedLayer(previous.labelMasks[maskId], previous, undefined, 'labels')
        : undefined;
    index.labelMasks[maskId] = await saveLayer(
      files,
      output,
      base + 'labels/' + maskId,
      index,
      range.cells,
      mapping,
      undefined,
      old,
    );
    range.maskId = maskId;
    delete range.cells;
  }
  for (const name of files.keys()) {
    if (name.startsWith(base) && name.endsWith('.png') && !name.startsWith(base + 'floorplans/') && !output.has(name)) {
      files.delete(name);
    }
  }
  for (const [name, bytes] of output) {
    files.set(name, bytes);
  }
  files.set(indexPath, encoder.encode(JSON.stringify(index)));
}

/**
 * 保存された間取りの各階を取得する。
 * @param plan 間取りJSON
 * @returns 階番号と階データ
 */
export function floorDrawings(plan: unknown): Map<number, Document> {
  const root = object(object(plan).floorplan);
  const floors = new Map<number, Document>([[1, root]]);
  if (root.basement !== undefined) {
    floors.set(0, object(root.basement));
  }
  if (!Array.isArray(root.upperFloors) && root.upperFloors !== undefined) {
    throw new Error('上階一覧が不正です。');
  }
  for (const value of (root.upperFloors as unknown[]) ?? []) {
    const floor = object(value);
    const id = floor.floorId;
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 2 || floors.has(id)) {
      throw new Error('間取りの階番号が不正です。');
    }
    floors.set(id, floor);
  }
  for (const [id, floor] of floors) {
    if (floor.floorId !== id) {
      throw new Error('間取りの階番号が不正です。');
    }
  }
  return floors;
}

/**
 * 保存元の名称範囲と同じマスクIDを編集後も引き継ぐ。
 * @param drawing 保存する図面
 * @param original 元の目録に対応した図面
 * @returns なし
 */
export function retainMaskIds(drawing: Document, original: Document): void {
  const ids = new Map<unknown, unknown>();
  for (const range of labels(original)) {
    ids.set(range.id, range.maskId);
  }
  for (const range of labels(drawing)) {
    const id = ids.get(range.id);
    if (id !== undefined) {
      range.maskId = id;
    }
  }
}

/**
 * 検証済み編集モデルからタイルで復元できるセルを外す。
 * @param drawing 編集モデルの図面
 * @param original 目録に対応した図面
 * @param kind 図面の種類
 * @returns セルデータを除いた図面
 */
export function compactDrawing(drawing: Document, original: Document, kind: Kind): Document {
  const result = { ...drawing };
  if (Array.isArray(drawing.labels)) {
    result.labels = labels(drawing).map(
      /**
       * 名称範囲のセルを除く。
       * @param range 名称範囲
       * @returns メタデータ
       */
      ({ cells: _cells, ...range }) => range,
    );
    retainMaskIds(result, original);
  }
  for (const { field } of definitions(kind)) {
    delete result[field];
  }
  return result;
}

/**
 * 間取りの編集モデルにある各階と対応する階番号を返す。
 * @param root 間取りの編集モデル
 * @returns 階番号ごとの編集モデル
 */
export function modelFloors(root: Document): Map<number, Document> {
  const floors = new Map<number, Document>([[1, root]]);
  if (root.basement) {
    floors.set(0, object(root.basement));
  }
  for (const value of (root.upperFloors as unknown[]) ?? []) {
    const floor = object(value);
    floors.set(Number.parseInt(String(floor.level), 10), floor);
  }
  return floors;
}

/** 作品ZIPのタイルを図面単位で照合し、必要なファイルだけを展開する。 */
export class WorkTileArchive {
  private readonly entries = new Map<string, Set<string>>();
  private readonly read: ReadTileFile;
  private readonly format: PackageFormat;

  /**
   * ZIPのタイルパスを仕分けする。
   * @param paths タイルのファイルパス
   * @param plans 地域ごとの間取りID
   * @param read ZIPの項目を読む処理
   * @param format 読み込み元の作品形式
   * @returns なし
   */
  constructor(
    paths: string[],
    plans: ReadonlyMap<string, readonly string[]>,
    read: ReadTileFile,
    format: PackageFormat,
  ) {
    this.read = read;
    this.format = format;
    const planIds = new Map<string, Set<string>>();
    for (const [id, values] of plans) {
      planIds.set(id, new Set(values));
    }
    for (const path of paths) {
      const match = /^tiles\/(world|regions\/([^/]+)(?:\/floorplans\/([^/]+)\/(0|[1-9]\d*))?)\/(.+)$/.exec(path);
      if (!match || (match[2] && (!planIds.has(match[2]) || (match[3] && !planIds.get(match[2])!.has(match[3]))))) {
        throw new Error('作品に目録外のタイルファイルがあります。');
      }
      const group = this.entries.get(match[1]) ?? new Set<string>();
      group.add(path);
      this.entries.set(match[1], group);
    }
  }

  /**
   * 図面を展開し、目録にあるファイルだけが使われたか確認する。
   * @param path 図面パス
   * @param drawing 図面
   * @param dimensions 寸法
   * @param kind 図面の種類
   * @param capture 検証したバイト列の再利用先
   * @returns 完了
   */
  async restore(path: string, drawing: Document, dimensions: Document, kind: Kind, capture?: TileFiles): Promise<void> {
    const expected = new Set(this.entries.get(path));
    const read = this.read;
    await restoreDrawingTiles(load, path, drawing, dimensions, kind, false, kind === 'world' || !!capture, this.format);
    if (expected.size) {
      throw new Error('図面に目録外のタイルファイルがあります。');
    }
    /**
     * 目録で使ったファイルを取り除いてから読む。
     * @param name ファイルパス
     * @returns 展開済みバイト列
     */
    async function load(name: string): Promise<Uint8Array<ArrayBuffer>> {
      if (!expected.delete(name)) {
        throw new Error('図面目録が参照するファイルがありません。');
      }
      const bytes = await read(name);
      capture?.set(name, bytes);
      return bytes;
    }
  }

  /**
   * 間取りの全階を展開する。
   * @param path 間取りの地域からのパス
   * @param plan 間取りデータ
   * @param capture 検証したバイト列の再利用先
   * @returns 完了
   */
  async restorePlan(path: string, plan: unknown, capture?: TileFiles): Promise<void> {
    const floors = floorDrawings(plan);
    const prefix = path + '/';
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix) && !floors.has(Number(key.slice(prefix.length)))) {
        throw new Error('間取りに目録外の階のタイルがあります。');
      }
    }
    for (const [id, floor] of floors) {
      await this.restore(prefix + id, floor, floor, 'floor', capture);
    }
  }

  /**
   * 間取りや地域を未編集のまま引き継ぐ際のタイルを取得する。
   * @param files 出力先
   * @param prefix 図面のパス、子階を含む
   * @param read 項目の読み出し処理
   * @returns 完了
   */
  async copy(files: TileFiles, prefix: string, read = this.read): Promise<void> {
    for (const [path, names] of this.entries) {
      if (path === prefix || path.startsWith(prefix + '/')) {
        for (const name of names) {
          files.set(name, await read(name));
        }
      }
    }
  }
}
