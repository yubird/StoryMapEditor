import { tileLayer, tiledMaterials } from '../../models/tile-layer.ts';
import { CANVAS_METRICS } from './metrics.ts';
import { stationLabelBounds } from '../placed-assets/station-label.ts';
import type { Bounds, CellKey, Facility, MapDrawing, NameRange } from '../../models/map.ts';
import { bounds, cell, key, position } from '../../utils/grid.ts';

/** 基準セルでのブロック辺長。分割数とは独立。 */
export const MAP_BLOCK_SIZE = 32;
export interface MapBlock {
  x: number;
  y: number;
  revision: number;
  count: number;
  changes: Map<CellKey, number>;
  paint: MapDrawing['paint'];
  stairs: MapDrawing['stairs'];
  tracks: MapDrawing['tracks'];
}
interface AssetEntry {
  textStyle: string;
  item: Facility | NameRange;
  cells: CellKey[];
  length: number;
  x: number;
  y: number;
  labelX: number;
  labelY: number;
  area: Bounds;
}
const indexes = new WeakMap<object, MapBlocks>();

/** 画面内のブロックを直接取得し、変更セルだけ索引に反映する。 */
export class MapBlocks {
  doc: MapDrawing;
  readonly size: number;
  readonly blocks = new Map<CellKey, MapBlock>();
  private assets = new Map<CellKey, Set<Facility | NameRange>>();
  private entries = new Map<string, AssetEntry>();
  private paint: MapDrawing['paint'];
  private stairs: MapDrawing['stairs'];
  private tracks: MapDrawing['tracks'];
  private division: number;
  /**
   * 文書の塗りセルを一度だけブロックへ所属させる。
   * @param doc 文書
   * @param size 基準セルでの辺長
   * @returns 索引
   */
  constructor(doc: MapDrawing, size = MAP_BLOCK_SIZE) {
    this.doc = doc;
    this.size = size;
    this.paint = doc.paint;
    this.stairs = doc.stairs;
    this.tracks = doc.tracks;
    this.division = doc.division;
    this.rebuild();
  }
  /**
   * 読込・行列・分割変更時に所属を再構築する。
   * @param なし
   * @returns なし
   */
  private rebuild(): void {
    this.blocks.clear();
    this.assets.clear();
    this.entries.clear();
    this.paint = this.doc.paint;
    this.stairs = this.doc.stairs;
    this.tracks = this.doc.tracks;
    this.division = this.doc.division;
    const terrain = tileLayer(this.paint);
    const stairs = tileLayer(this.stairs);
    if (!terrain || !stairs) {
      for (const layer of [this.paint, this.stairs, this.tracks]) {
        for (const value in layer) {
          this.updateCell(value as CellKey);
        }
      }
      return;
    }
    const span = this.size * this.division;
    for (const field of ['paint', 'stairs'] as const) {
      const source = field === 'paint' ? terrain : stairs;
      let current: MapBlock | undefined;
      source.visit(
        /**
         * 文字列のセル索引を作らず数値のまま描画用に分ける。
         * @param x 列
         * @param y 行
         * @returns なし
         */
        (x, y) => {
          const col = Math.floor(x / span);
          const row = Math.floor(y / span);
          if (!current || current.x !== col || current.y !== row) {
            const k = key(col, row);
            current = this.blocks.get(k);
            if (!current) {
              const area = { x: col * span, y: row * span, width: span, height: span };
              current = {
                x: col,
                y: row,
                count: 0,
                revision: 0,
                paint: terrain.crop(area) as MapBlock['paint'],
                stairs: stairs.crop(area) as MapBlock['stairs'],
                tracks: {},
                changes: new Map(),
              };
              this.blocks.set(k, current);
            }
          }
          if (field === 'paint' || !terrain.get(x, y)) {
            current.count++;
          }
        },
      );
    }
    for (const value in this.tracks) {
      this.updateCell(value as CellKey);
    }
  }
  /**
   * 辞書の差し替え時だけ再構築する。
   * @param なし
   * @returns なし
   */
  sync(): void {
    if (
      this.paint !== this.doc.paint ||
      this.stairs !== this.doc.stairs ||
      this.tracks !== this.doc.tracks ||
      this.division !== this.doc.division
    ) {
      this.rebuild();
    }
  }
  /**
   * 一つの変更セルの所属と描画世代を更新する。
   * @param value 分割セル座標
   * @returns なし
   */
  updateCell(value: CellKey): void {
    const p = cell(value);
    const span = this.size * this.doc.division;
    const x = Math.floor(p.x / span);
    const y = Math.floor(p.y / span);
    const id = key(x, y);
    let block = this.blocks.get(id);
    const paint = this.doc.paint[value];
    const stairs = this.doc.stairs[value];
    const tracks = this.doc.tracks[value];
    if (!block && !paint && !stairs && !tracks) {
      return;
    }
    if (!block) {
      block = {
        x,
        y,
        revision: 0,
        count: 0,
        changes: new Map(),
        paint: tileLayer(this.paint) ? tiledMaterials({}) : {},
        stairs: tileLayer(this.stairs) ? tiledMaterials({}) : {},
        tracks: {},
      };
      this.blocks.set(id, block);
    }
    const occupied = !!(block.paint[value] || block.stairs[value] || block.tracks[value]);
    if (paint) {
      block.paint[value] = paint;
    } else {
      delete block.paint[value];
    }
    if (stairs) {
      block.stairs[value] = stairs;
    } else {
      delete block.stairs[value];
    }
    if (tracks) {
      block.tracks[value] = tracks;
    } else {
      delete block.tracks[value];
    }
    block.count += Number(!!(paint || stairs || tracks)) - Number(occupied);
    block.revision++;
    block.changes.set(value, block.revision);
    if (!block.count) {
      this.blocks.delete(id);
    }
  }
  /**
   * 画面に重なるブロックだけ直接取得する。
   * @param area 基準セルでの表示範囲
   * @returns 非空ブロック
   */
  *visible(area: Bounds): Generator<MapBlock> {
    this.sync();
    const left = Math.max(0, Math.floor(area.x / this.size));
    const top = Math.max(0, Math.floor(area.y / this.size));
    const right = Math.min(Math.ceil(this.doc.cols / this.size) - 1, Math.floor((area.x + area.width) / this.size));
    const bottom = Math.min(Math.ceil(this.doc.rows / this.size) - 1, Math.floor((area.y + area.height) / this.size));
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const block = this.blocks.get(key(x, y));
        if (block) {
          yield block;
        }
      }
    }
  }
  /**
   * 施設・範囲の形状変更と名称位置変更だけ所属索引を更新する。
   * @param なし
   * @returns なし
   */
  private syncAssets(): void {
    const seen = new Set<string>();
    for (const item of [...this.doc.facilities, ...this.doc.labels]) {
      seen.add(item.id);
      const p = 'origin' in item ? position((item as Facility).origin, this.doc.division) : { x: 0, y: 0 };
      const label = position(item.label, this.doc.division);
      const old = this.entries.get(item.id);
      const textStyle =
        'kind' in item && item.kind === 'station'
          ? `${item.name}|${item.subtitle}|${item.fontSize}|${item.writing}`
          : '';
      if (
        old &&
        old.textStyle === textStyle &&
        old.item === item &&
        old.cells === item.cells &&
        old.length === item.cells.length &&
        old.x === p.x &&
        old.y === p.y &&
        old.labelX === label.x &&
        old.labelY === label.y
      ) {
        continue;
      }
      if (old) {
        this.unindex(old);
      }
      const b = bounds(item.cells);
      const n = this.doc.division;
      const area = {
        x: Math.min(p.x + b.x, label.x - b.width / 2) / n - 1,
        y: Math.min(p.y + b.y, label.y - b.height / 2) / n - 1,
        width:
          (Math.max(p.x + b.x + b.width, label.x + b.width / 2) - Math.min(p.x + b.x, label.x - b.width / 2)) / n + 2,
        height:
          (Math.max(p.y + b.y + b.height, label.y + b.height / 2) - Math.min(p.y + b.y, label.y - b.height / 2)) / n +
          2,
      };
      if ('kind' in item && item.kind === 'station') {
        for (const text of stationLabelBounds(
          item,
          n,
          undefined,
          CANVAS_METRICS.baseCellPx * CANVAS_METRICS.zoom.max,
        )) {
          const right = Math.max(area.x + area.width, (text.x + text.width) / n + 1);
          const bottom = Math.max(area.y + area.height, (text.y + text.height) / n + 1);
          area.x = Math.min(area.x, text.x / n - 1);
          area.y = Math.min(area.y, text.y / n - 1);
          area.width = right - area.x;
          area.height = bottom - area.y;
        }
      }
      const entry: AssetEntry = {
        textStyle,
        item,
        cells: item.cells,
        length: item.cells.length,
        x: p.x,
        y: p.y,
        labelX: label.x,
        labelY: label.y,
        area,
      };
      this.entries.set(item.id, entry);
      for (const id of this.assetBlocks(area)) {
        let list = this.assets.get(id);
        if (!list) {
          list = new Set();
          this.assets.set(id, list);
        }
        list.add(item);
      }
    }
    for (const [id, entry] of this.entries) {
      if (!seen.has(id)) {
        this.unindex(entry);
        this.entries.delete(id);
      }
    }
  }
  /**
   * 表示影響範囲のブロック座標を列挙する。
   * @param area 基準セルの範囲
   * @returns ブロック座標
   */
  private *assetBlocks(area: Bounds): Generator<CellKey> {
    for (let y = Math.floor(area.y / this.size); y <= Math.floor((area.y + area.height) / this.size); y++) {
      for (let x = Math.floor(area.x / this.size); x <= Math.floor((area.x + area.width) / this.size); x++) {
        yield key(x, y);
      }
    }
  }
  /**
   * 移動・消去前の所属を除く。
   * @param entry 旧所属
   * @returns なし
   */
  private unindex(entry: AssetEntry): void {
    for (const id of this.assetBlocks(entry.area)) {
      const list = this.assets.get(id);
      list?.delete(entry.item);
      if (!list?.size) {
        this.assets.delete(id);
      }
    }
  }
  /**
   * ブロックを跨ぐ対象を重複なく取得する。
   * @param area 基準セルの表示範囲
   * @returns 表示対象の文書
   */
  view(area: Bounds): MapDrawing {
    this.syncAssets();
    const visible = new Set<Facility | NameRange>();
    for (const id of this.assetBlocks(area)) {
      for (const item of this.assets.get(id) ?? []) {
        visible.add(item);
      }
    }
    const facilities: Facility[] = [];
    const labels: NameRange[] = [];
    for (const item of this.doc.facilities) {
      if (visible.has(item)) {
        facilities.push(item);
      }
    }
    for (const item of this.doc.labels) {
      if (visible.has(item)) {
        labels.push(item);
      }
    }
    return { ...this.doc, facilities, labels };
  }
}
/**
 * 文書の描画索引を取得する。
 * @param doc 文書
 * @returns 文書専用索引
 */
export function mapBlocks(doc: MapDrawing): MapBlocks {
  let index = indexes.get(doc);
  if (!index) {
    index = new MapBlocks(doc);
    indexes.set(doc, index);
  }
  index.doc = doc;
  return index;
}
/**
 * 間取りだけの履歴復元で地域索引を引き継ぐ。比較は地域の参照と施設の地域属性に限定する。
 * @param before 変更前
 * @param after 変更後
 * @returns 地域表示が同じか
 */
export function reuseMapBlocks(before: MapDrawing, after: MapDrawing): boolean {
  for (const field of [
    'cols',
    'rows',
    'division',
    'cellMeters',
    'north',
    'paint',
    'stairs',
    'tracks',
    'labels',
    'directions',
  ] as const) {
    if (before[field] !== after[field]) {
      return false;
    }
  }
  if (before.facilities.length !== after.facilities.length) {
    return false;
  }
  for (let i = 0; i < before.facilities.length; i++) {
    const left = before.facilities[i];
    const right = after.facilities[i];
    for (const field of [
      'id',
      'kind',
      'name',
      'subtitle',
      'writing',
      'origin',
      'cells',
      'appeared',
      'paletteId',
      'fillColor',
      'label',
      'fontSize',
      'entrances',
    ] as const) {
      if (left[field] !== right[field]) {
        return false;
      }
    }
  }
  const index = indexes.get(before);
  if (index) {
    indexes.set(after, index);
    index.doc = after;
  }
  return true;
}
/**
 * 編集済みセルだけ既存索引に通知する。未描画文書は読込時にまとめて索引化する。
 * @param doc 編集文書
 * @param value 変更セル
 * @returns なし
 */
export function invalidateMapCell(doc: object, value: CellKey): void {
  const index = indexes.get(doc);
  if (index) {
    index.sync();
    index.updateCell(value);
  }
}

/**
 * 描画済みの図面だけ変更画素を通知する。
 * @param doc 図面
 * @param x 列
 * @param y 行
 * @returns なし
 */
export function invalidateMapPixel(doc: object, x: number, y: number): void {
  const index = indexes.get(doc);
  if (index) {
    index.sync();
    index.updateCell(key(x, y));
  }
}
