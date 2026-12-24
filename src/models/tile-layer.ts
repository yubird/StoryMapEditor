import type { Bounds, CellKey, MapDrawing } from './map.ts';
import type { Floorplan } from '../features/floorplan/model.ts';

export interface PixelTile extends Bounds {
  pixels: Uint8Array;
}
interface TileData {
  tiles: PixelTile[];
  palette?: (string | null)[];
  order?: Uint32Array;
  appended?: Set<number>;
}
type Dictionary = Partial<Record<CellKey, string>>;
const layers = new WeakMap<object, TileLayer>();
const span = 128;
// 全モードの最大辺（地域2048×4）を収め、編集時の追加順を数値で保持する。
const stride = 65536;

/**
 * 既存のセル参照口から数値層を得る。
 * @param value 辞書またはマスク
 * @returns 数値化済みならその層
 */
export function tileLayer(value: unknown): TileLayer | undefined {
  return layers.get(value as object);
}

/** PNGから得た任意位置の矩形を、そのまま参照する。索引は矩形の所属だけを持つ。 */
export class TileLayer {
  readonly data: TileData;
  private columns?: Map<number, Map<number, PixelTile[]>>;
  private erased?: Set<PixelTile>;

  /**
   * 同一区画の複数の矩形と境界をまたぐ矩形を登録する。
   * @param data 展開済みの画素
   * @returns 数値層
   */
  constructor(data: TileData) {
    this.data = data;
    if (data.palette || data.tiles.length > 1) {
      for (const tile of data.tiles) {
        this.index(tile);
      }
    }
  }

  /**
   * 所属する全区画へ登録する。
   * @param tile 登録対象
   * @returns なし
   */
  private index(tile: PixelTile): void {
    this.columns ??= new Map();
    for (let x = Math.floor(tile.x / span); x * span < tile.x + tile.width; x++) {
      let column = this.columns.get(x);
      if (!column) {
        this.columns.set(x, (column = new Map()));
      }
      for (let y = Math.floor(tile.y / span); y * span < tile.y + tile.height; y++) {
        let group = column.get(y);
        if (!group) {
          column.set(y, (group = []));
        }
        group.push(tile);
      }
    }
  }

  /**
   * 画素を含む矩形を探す。
   * @param x 列
   * @param y 行
   * @returns 該当矩形
   */
  private find(x: number, y: number): PixelTile | undefined {
    if (!this.columns) {
      const t = this.data.tiles[0];
      return t && x >= t.x && x < t.x + t.width && y >= t.y && y < t.y + t.height ? t : undefined;
    }
    const group = this.columns.get(Math.floor(x / span))?.get(Math.floor(y / span));
    if (group) {
      for (const t of group) {
        if (x >= t.x && x < t.x + t.width && y >= t.y && y < t.y + t.height) {
          return t;
        }
      }
    }
  }

  /**
   * 数値のまま素材を読む。
   * @param x 列
   * @param y 行
   * @returns 素材ID、マスクは所属時に1
   */
  get(x: number, y: number): string | undefined {
    const tile = this.find(x, y);
    if (!tile) {
      return;
    }
    const value = tile.pixels[(y - tile.y) * tile.width + x - tile.x];
    if (value) {
      return this.data.palette ? this.data.palette[value]! : '1';
    }
  }

  /**
   * 未割当部分だけ新しい矩形を確保する。既存矩形と重ならないよう四辺を詰める。
   * @param x 列
   * @param y 行
   * @param size 確保単位
   * @returns 新規矩形
   */
  private allocate(x: number, y: number, size: number): PixelTile {
    let left = Math.floor(x / size) * size;
    let top = Math.floor(y / size) * size;
    let right = left + size;
    let bottom = top + size;
    const group = this.columns?.get(Math.floor(x / span))?.get(Math.floor(y / span));
    if (group) {
      for (const t of group) {
        if (t.x >= right || t.y >= bottom || t.x + t.width <= left || t.y + t.height <= top) {
          continue;
        }
        if (t.x > x) {
          right = t.x;
        } else if (t.x + t.width <= x) {
          left = t.x + t.width;
        } else if (t.y > y) {
          bottom = t.y;
        } else {
          top = t.y + t.height;
        }
      }
    }
    const width = right - left;
    const height = bottom - top;
    const tile = { x: left, y: top, width, height, pixels: new Uint8Array(width * height) };
    this.data.tiles.push(tile);
    this.index(tile);

    return tile;
  }

  /**
   * 一画素の追加・置換・消去。
   * @param x 列
   * @param y 行
   * @param material 素材ID、消去時は未定義
   * @param size 新規矩形の一辺
   * @returns なし
   */
  set(x: number, y: number, material?: string, size = span): void {
    let tile = this.find(x, y);
    if (!tile && !material) {
      return;
    }
    tile ??= this.allocate(x, y, size);
    const palette = this.data.palette;
    let index = material ? 255 : 0;
    if (material && palette) {
      index = palette.indexOf(material);
      if (index < 0) {
        index = palette.push(material) - 1;
      }
    }
    const offset = (y - tile.y) * tile.width + x - tile.x;
    if (palette && !tile.pixels[offset] && index) {
      (this.data.appended ??= new Set()).add(y * stride + x);
    }
    if (!index) {
      this.data.appended?.delete(y * stride + x);
    }
    if (!index && tile.pixels[offset]) {
      (this.erased ??= new Set()).add(tile);
    }
    tile.pixels[offset] = index;
  }

  /**
   * 消去したタイルのうち空になったものを編集確定時に外す。
   * @param なし
   * @returns なし
   */
  prune(): void {
    if (!this.erased || !this.columns) {
      return;
    }
    for (const tile of this.erased) {
      if (tile.pixels.some(Boolean)) {
        continue;
      }
      for (let x = Math.floor(tile.x / span); x * span < tile.x + tile.width; x++) {
        const column = this.columns.get(x)!;
        for (let y = Math.floor(tile.y / span); y * span < tile.y + tile.height; y++) {
          const group = column.get(y)!;
          group.splice(group.indexOf(tile), 1);
          if (!group.length) {
            column.delete(y);
          }
        }
        if (!column.size) {
          this.columns.delete(x);
        }
      }
      this.data.tiles.splice(this.data.tiles.indexOf(tile), 1);
    }
    this.erased.clear();
  }

  /**
   * 空画素を飛ばして矩形内を走査する。
   * @param visit 位置と素材を受け取る処理
   * @param area 対象画素範囲
   * @returns なし
   */
  visit(visit: (x: number, y: number, id: string) => void, area?: Bounds): void {
    const { tiles, palette, appended } = this.data;
    for (const t of tiles) {
      const x0 = area ? Math.max(t.x, area.x) : t.x;
      const y0 = area ? Math.max(t.y, area.y) : t.y;
      const x1 = area ? Math.min(t.x + t.width, area.x + area.width) : t.x + t.width;
      const y1 = area ? Math.min(t.y + t.height, area.y + area.height) : t.y + t.height;
      if (x0 >= x1) {
        continue;
      }
      for (let y = y0; y < y1; y++) {
        let offset = (y - t.y) * t.width + x0 - t.x;
        for (let x = x0; x < x1; x++) {
          const value = t.pixels[offset++];
          if (value && !appended?.has(y * stride + x)) {
            visit(x, y, palette ? palette[value]! : '1');
          }
        }
      }
    }
    // 隣接セルの微小な重なりを旧描画と合わせるため、後から追加したセルは最後に描く。
    if (appended) {
      for (const at of appended) {
        const x = at % stride;
        const y = Math.floor(at / stride);
        if (!area || (x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height)) {
          visit(x, y, this.get(x, y)!);
        }
      }
    }
  }

  /**
   * 表示矩形と重なる画素を元のタイル順に切り出す。
   * @param area 分割セル範囲
   * @returns 素材層
   */
  crop(area: Bounds): Dictionary {
    const data: TileData = { tiles: [], palette: this.data.palette!.slice() };
    const right = area.x + area.width;
    const bottom = area.y + area.height;
    const col = Math.floor(area.x / span);
    const row = Math.floor(area.y / span);
    const candidates =
      right <= (col + 1) * span && bottom <= (row + 1) * span
        ? (this.columns?.get(col)?.get(row) ?? [])
        : this.data.tiles;
    for (const t of candidates) {
      const x = Math.max(t.x, area.x);
      const y = Math.max(t.y, area.y);
      const width = Math.min(t.x + t.width, right) - x;
      const height = Math.min(t.y + t.height, bottom) - y;
      if (width <= 0 || height <= 0) {
        continue;
      }
      const pixels = new Uint8Array(width * height);
      for (let j = 0; j < height; j++) {
        const start = (y + j - t.y) * t.width + x - t.x;
        pixels.set(t.pixels.subarray(start, start + width), j * width);
      }
      data.tiles.push({ x, y, width, height, pixels });
    }
    if (this.data.appended) {
      for (const at of this.data.appended) {
        const x = at % stride;
        const y = Math.floor(at / stride);
        if (x >= area.x && x < right && y >= area.y && y < bottom) {
          (data.appended ??= new Set()).add(at);
        }
      }
    }
    return materialView(new TileLayer(data));
  }
}

/**
 * 辞書境界でだけ既存の座標形式に戻す。
 * @param x 列
 * @param y 行
 * @returns セルキー
 */
function coordinate(x: number, y: number): CellKey {
  return `${x},${y}`;
}

/**
 * 座標以外のプロパティや不正な座標を区別する。
 * @param name プロパティ名
 * @returns 座標
 */
function parse(name: PropertyKey): [number, number] | undefined {
  if (typeof name !== 'string') {
    return;
  }
  const split = name.indexOf(',');
  if (split < 1) {
    return;
  }
  const x = Number(name.slice(0, split));
  const y = Number(name.slice(split + 1));
  if (Number.isSafeInteger(x) && Number.isSafeInteger(y) && coordinate(x, y) === name) {
    return [x, y];
  }
}

/**
 * 座標辞書を要求する既存処理にだけセル単位の参照口を提供する。
 * @param layer 数値層
 * @returns 編集可能な辞書ビュー
 */
function materialView(layer: TileLayer): Dictionary {
  const view = new Proxy<Dictionary>(
    {},
    {
      /**
       * 一点だけ参照する。
       * @param target 元の辞書
       * @param name 座標
       * @returns 素材
       */
      get(target, name) {
        const at = parse(name);
        return at ? layer.get(...at) : Reflect.get(target, name);
      },
      /**
       * 素材を変更する。
       * @param target 元の辞書
       * @param name 座標
       * @param value 素材
       * @returns 成否
       */
      set(target, name, value) {
        const at = parse(name);
        if (!at) {
          return Reflect.set(target, name, value);
        }
        layer.set(...at, value);
        return true;
      },
      /**
       * 画素を消す。
       * @param target 元の辞書
       * @param name 座標
       * @returns 成否
       */
      deleteProperty(target, name) {
        const at = parse(name);
        if (!at) {
          return Reflect.deleteProperty(target, name);
        }
        layer.set(...at);
        return true;
      },
      /**
       * 座標の存在を調べる。
       * @param target 元の辞書
       * @param name 座標
       * @returns 存在するか
       */
      has(target, name) {
        const at = parse(name);
        return at ? !!layer.get(...at) : Reflect.has(target, name);
      },
      /**
       * 旧形式の列挙やJSON出力でのみ文字列を生成する。
       * @param target 元の辞書
       * @returns 全キー
       */
      ownKeys(target) {
        const keys = Reflect.ownKeys(target);
        layer.visit(
          /**
           * 座標を列挙する。
           * @param x 列
           * @param y 行
           * @returns なし
           */
          (x, y) => {
            keys.push(coordinate(x, y));
          },
        );
        return keys;
      },
      /**
       * スプレッド等の列挙に応答する。
       * @param target 元の辞書
       * @param name 座標
       * @returns プロパティ情報
       */
      getOwnPropertyDescriptor(target, name) {
        const at = parse(name);
        if (!at) {
          return Reflect.getOwnPropertyDescriptor(target, name);
        }
        const value = layer.get(...at);
        if (value) {
          return { enumerable: true, configurable: true, writable: true, value };
        }
      },
    },
  );
  layers.set(view, layer);
  return view;
}

/**
 * マスクの座標を保存順で遅延参照する。編集操作は範囲全体を置換する。
 * @param layer マスク
 * @returns 座標配列ビュー
 */
function maskView(layer: TileLayer): CellKey[] {
  const data = layer.data;
  // タイル番号と矩形内オフセットだけを持ち、座標文字列は保持しない。
  if (!data.order) {
    let count = 0;
    for (const tile of data.tiles) {
      for (const pixel of tile.pixels) {
        if (pixel) {
          count++;
        }
      }
    }
    data.order = new Uint32Array(count);
    let next = 0;
    for (let i = 0; i < data.tiles.length; i++) {
      const pixels = data.tiles[i].pixels;
      for (let j = 0; j < pixels.length; j++) {
        if (pixels[j]) {
          data.order[next++] = i * span * span + j;
        }
      }
    }
  }
  const target: CellKey[] = [];
  const view = new Proxy(target, maskAccess);
  layers.set(target, layer);
  layers.set(view, layer);
  return view;
}

/**
 * 数値で保持するマスクの順番から座標を得る。
 * @param layer マスク
 * @param i 配列位置
 * @returns セルキー
 */
function maskKey(layer: TileLayer, i: number): CellKey {
  const code = layer.data.order![i];
  const t = layer.data.tiles[Math.floor(code / (span * span))];
  const offset = code % (span * span);
  return coordinate(t.x + (offset % t.width), t.y + Math.floor(offset / t.width));
}

/**
 * 位置を指定しない所属の照会は直接画素を読む。
 * @param key 調べる座標
 * @param from 検索開始位置
 * @returns 所属するか
 */
function includes(this: CellKey[], key: CellKey, from = 0): boolean {
  if (from !== 0) {
    return Array.prototype.includes.call(this, key, from);
  }
  const pos = parse(key);
  return !!pos && !!tileLayer(this)!.get(...pos);
}

/** 配列長分の空スロットも各マスク専用の関数も確保しない。範囲の変更は新しい配列への置き換えで行う。 */
const maskAccess: ProxyHandler<CellKey[]> = {
  /**
   * 座標を必要時に生成する。
   * @param target 配列
   * @param name 項目
   * @returns 値
   */
  get(target, name) {
    const layer = layers.get(target)!;
    const length = layer.data.order!.length;
    if (name === 'length') {
      return length;
    }
    if (name === 'includes') {
      return includes;
    }
    if (isIndex(name, length)) {
      return maskKey(layer, Number(name));
    }
    return Reflect.get(target, name);
  },
  /**
   * 配列メソッドに有効な位置を示す。
   * @param target 配列
   * @param name 項目
   * @returns 有効か
   */
  has(target, name) {
    return isIndex(name, layers.get(target)!.data.order!.length) || Reflect.has(target, name);
  },
  /**
   * 座標の列挙に応じる。
   * @param target 配列
   * @returns 配列のキー
   */
  ownKeys(target) {
    return [...layers.get(target)!.data.order!.keys()].map(String).concat('length');
  },
  /**
   * 配列の位置を公開する。
   * @param target 配列
   * @param name 項目
   * @returns 項目情報
   */
  getOwnPropertyDescriptor(target, name) {
    const layer = layers.get(target)!;
    const length = layer.data.order!.length;
    if (name === 'length') {
      return { value: length, enumerable: false, configurable: false, writable: true };
    }
    if (isIndex(name, length)) {
      return { enumerable: true, configurable: true, value: maskKey(layer, Number(name)) };
    }
    return Reflect.getOwnPropertyDescriptor(target, name);
  },
  /**
   * 意図しない破壊的な更新を拒否する。
   * @param なし
   * @returns 失敗
   */
  set() {
    return false;
  },
  /**
   * 一部だけの削除を拒否する。
   * @param なし
   * @returns 失敗
   */
  deleteProperty() {
    return false;
  },
};

/**
 * 配列の有効な添字を判定する。
 * @param name プロパティ名
 * @param length 要素数
 * @returns 有効か
 */
function isIndex(name: PropertyKey, length: number): boolean {
  return typeof name === 'string' && Number.isInteger(+name) && +name >= 0 && +name < length && String(+name) === name;
}

/**
 * PNGの画素配列を複製せずに編集層にする。
 * @param data 展開済みタイル
 * @returns 編集用の参照口
 */
export function pixelView(data: TileData): Dictionary | CellKey[] {
  if (!data.palette && !data.order) {
    data.tiles = data.tiles.map(trimMask);
  }
  const layer = new TileLayer(data);
  return data.palette ? materialView(layer) : maskView(layer);
}

/**
 * 通常の辞書から編集中の層を作る。
 * @param input 素材辞書
 * @returns 編集用の層
 */
export function tiledMaterials<T extends Dictionary>(input: T): T {
  const existing = tileLayer(input);
  if (existing) {
    existing.prune();
    return input;
  }
  const layer = new TileLayer({ tiles: [], palette: [null] });
  for (const key in input) {
    const at = parse(key);
    if (!at) {
      throw new Error('セルの座標が不正です。');
    }
    layer.set(...at, input[key as CellKey]);
  }
  return materialView(layer) as T;
}

/**
 * 新規・置換した範囲を数値化する。
 * @param cells 編集順の座標
 * @returns 編集順を保つマスク
 */
export function tiledMask(cells: CellKey[]): CellKey[] {
  if (tileLayer(cells)) {
    return cells;
  }
  const layer = new TileLayer({ tiles: [] });
  for (const key of cells) {
    layer.set(...parse(key)!, '1', cells.length < 128 ? 16 : span);
  }
  layer.data.tiles = layer.data.tiles.map(trimMask);
  const view = maskView(new TileLayer(layer.data));
  if (
    cells.every(
      /**
       * 保存順と同じか調べる。
       * @param key 座標
       * @param i 位置
       * @returns 一致するか
       */
      (key, i) => view[i] === key,
    )
  ) {
    return view;
  }
  const offsets = new Map<CellKey, number>();
  for (let i = 0; i < view.length; i++) {
    offsets.set(view[i], layer.data.order![i]);
  }
  layer.data.order = Uint32Array.from(
    cells,
    /**
     * 入力の順番を保つ。
     * @param key 座標
     * @returns 矩形内位置
     */
    key => offsets.get(key)!,
  );
  return maskView(new TileLayer(layer.data));
}

/**
 * 編集対象の層だけを変換する。施設・部屋の形状は対象外。
 * @param doc 地図または階
 * @returns なし
 */
export function tileDrawing(doc: MapDrawing | Floorplan): void {
  doc.paint = tiledMaterials(doc.paint);
  if (doc.stairs) {
    doc.stairs = tiledMaterials(doc.stairs);
  }
  for (const label of doc.labels ?? []) {
    label.cells = tiledMask(label.cells);
  }
  if ('floors' in doc) {
    doc.floors = tiledMaterials(doc.floors);
    doc.site = tiledMask(doc.site);
    if (doc.basement) {
      tileDrawing(doc.basement);
    }
    for (const floor of doc.upperFloors ?? []) {
      tileDrawing(floor);
    }
  } else {
    for (const facility of doc.facilities) {
      if (facility.floorplan) {
        tileDrawing(facility.floorplan);
      }
    }
  }
}

/**
 * 編集用の参照口を複製、または内部Workerとの受け渡し用に変換する。
 * @param value モデルの枝
 * @param mode 変換方法
 * @param seen 共有参照の対応
 * @returns 変換後の枝
 */
function transform(value: unknown, mode: 'copy' | 'send' | 'receive', seen: Map<object, unknown>): unknown {
  if (!value || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return seen.get(value);
  }
  const layer = tileLayer(value);
  if (layer) {
    const result = mode === 'send' ? { drawingPixels: layer.data } : pixelView(structuredClone(layer.data));
    seen.set(value, result);
    return result;
  }
  if (mode === 'receive' && 'drawingPixels' in value) {
    const result = pixelView(value.drawingPixels as TileData);
    seen.set(value, result);
    return result;
  }
  if (
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  ) {
    return mode === 'copy' ? structuredClone(value) : value;
  }
  const result = (Array.isArray(value) ? value.slice() : { ...value }) as Record<string, unknown>;
  seen.set(value, result);
  for (const key of Object.keys(result)) {
    const child = result[key];
    if (child && typeof child === 'object') {
      result[key] = transform(child, mode, seen);
    }
  }
  return result;
}

/**
 * 編集モデルを画素バッファごと独立に複製する。
 * @param value 編集データ
 * @returns 複製
 */
export function cloneDrawing<T>(value: T): T {
  return transform(value, 'copy', new Map()) as T;
}

/**
 * Workerが構造化複製できるデータにする。編集バッファの所有権は渡さない。
 * @param value 要求
 * @returns 送信用の要求
 */
export function workerDrawing(value: unknown): unknown {
  return transform(value, 'send', new Map());
}

/**
 * 内部Workerで受信した数値層の参照口を作る。
 * @param value 受信した要求
 * @returns 描画・照会用の要求
 */
export function receivedDrawing<T>(value: T): T {
  return transform(value, 'receive', new Map()) as T;
}

/**
 * 小さな名称範囲に元の空白を大量に残さず、矩形内の順序を維持する。
 * @param tile 保存矩形
 * @returns 空白が多い場合だけ切り詰めた矩形
 */
function trimMask(tile: PixelTile): PixelTile {
  const { pixels, width, height } = tile;
  if (pixels.length <= 64) {
    return tile;
  }
  let x0 = width;
  let y0 = height;
  let x1 = 0;
  let y1 = 0;
  for (let i = 0; i < pixels.length; i++) {
    if (pixels[i]) {
      const x = i % width;
      const y = Math.floor(i / width);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + 1);
      y1 = y + 1;
    }
  }
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 0 || h <= 0 || w * h > pixels.length / 2) {
    return tile;
  }
  const result = new Uint8Array(w * h);
  for (let row = 0; row < h; row++) {
    const offset = (y0 + row) * width + x0;
    result.set(pixels.subarray(offset, offset + w), row * w);
  }
  return { x: tile.x + x0, y: tile.y + y0, width: w, height: h, pixels: result };
}
