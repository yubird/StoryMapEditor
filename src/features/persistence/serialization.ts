/**
 * @file 保存用の図面とセッション内の退避用データをそれぞれ変換する。
 * @see [作業領域](../../../docs/specs/L2/io.workspace.md)
 */
import { saveRailRoutes } from '../routing/rail-persistence.ts';
import type { Floorplan } from '../floorplan/model.ts';
import { cloneDrawing, pixelView, tileLayer } from '../../models/tile-layer.ts';
import { allFloors } from '../floorplan/floors.ts';
import { furnitureNames } from '../placed-assets/furniture-name-history.ts';
import { normalizeRoomLabels } from '../floorplan/room-label.ts';
import { paletteJSON } from '../palette/palette.ts';
import type { MapDocument } from '../../models/map.ts';

const MAX_BYTES = 100 * 1024 * 1024;

/**
 * 部屋名位置・駅・パレット参照を保存用に正規化する。
 * @param doc 保存する文書
 * @param layers 作品内のPNGへ直接保存する層
 * @returns JSON文字列
 */
export function projectJSON(doc: MapDocument, layers?: SavedLayers): string {
  const facilities: MapDocument['facilities'] = [];
  for (const facility of doc.facilities) {
    facilities.push(
      facility.floorplan ? { ...facility, floorplan: normalizeRoomLabels(facility.floorplan) } : facility,
    );
  }
  for (const facility of facilities) {
    if (facility.floorplan) {
      for (const floor of allFloors(facility.floorplan)) {
        const stations: typeof floor.stations = [];
        for (const station of floor.stations) {
          stations.push({ ...station, entrances: [] });
        }
        floor.stations = stations;
        delete floor.editGrid;
      }
    }
  }
  const { workComments: _workComments, editGrid: _editGrid, ...drawing } = doc;
  const result = paletteJSON(
    {
      ...drawing,
      facilities,
      objectNames: { ...doc.objectNames, furniture: furnitureNames(doc) },
    },
    /**
     * 軌道区間の描画点と分割保存する描画層を取り除く。
     * @param value 保存対象
     * @returns 保存値
     */
    value => {
      if (value === doc.railRoutes) {
        return doc.railRoutes.length ? saveRailRoutes(doc.railRoutes) : undefined;
      }
      return layers ? layers.separate(value) : value;
    },
  );
  if (new Blob([result]).size + (layers?.extraBytes ?? 0) > MAX_BYTES) {
    throw new Error('保存データが100MBを超えています。');
  }
  return result;
}

/** 保存時の中間JSONだけで使うインデックス。作品や外部からの入力には適用しない。 */
export class SavedLayers {
  private readonly snapshots: object[] = [];
  extraBytes = 0;

  /**
   * 数値層は座標辞書を生成せず従来のJSON容量を算入する。
   * @param value 編集項目
   * @returns 層番号または通常の編集項目
   */
  separate(value: object): unknown {
    const layer = tileLayer(value);
    if (!layer) {
      return value;
    }
    const index = this.snapshots.push(cloneDrawing(value)) - 1;
    let bytes = 0;
    layer.visit(
      /**
       * ASCIIの座標・素材IDと区切りを数える。
       * @param x 列
       * @param y 行
       * @param id 素材
       * @returns なし
       */
      (x, y, id) => {
        bytes += String(x).length + String(y).length + (layer.data.palette ? 7 + id.length : 4);
      },
    );
    this.extraBytes += 2 + Math.max(0, bytes - 1) - String(index).length;
    return index;
  }

  /**
   * 自分で分離した図面の層だけ戻す。
   * @param drawing 保存直前の図面
   * @returns なし
   */
  attach(drawing: Record<string, unknown>): void {
    for (const field of ['paint', 'stairs', 'site', 'floors']) {
      const ref = drawing[field];
      if (typeof ref === 'number') {
        drawing[field] = this.snapshots[ref];
      }
    }
    if (Array.isArray(drawing.labels)) {
      for (const label of drawing.labels) {
        if (typeof label.cells === 'number') {
          label.cells = this.snapshots[label.cells];
        }
      }
    }
  }
}

/**
 * セッション内の退避用に、画素と範囲の並び順をバイト列のまま文字列化する。
 * @param value 編集中の図面
 * @returns 作業領域のJSON
 */
export function draftJSON(value: unknown): string {
  return JSON.stringify(
    value,
    /**
     * タイルはセル辞書に展開しない。
     * @param _key 属性名
     * @param item 編集項目
     * @returns 退避値
     */
    (_key, item: unknown) => {
      const layer = tileLayer(item);
      if (!layer) {
        return item;
      }
      const { tiles, order, palette, appended } = layer.data;
      return {
        drawingPixels: tiles.map(
          /**
           * 画素だけ文字列化する。
           * @param t 矩形
           * @returns 退避矩形
           */
          t => ({ ...t, pixels: encode(t.pixels) }),
        ),
        palette,
        appended: appended && [...appended],
        order: order && encode(new Uint8Array(order.buffer, order.byteOffset, order.byteLength)),
      };
    },
  );
  /**
   * 大きな範囲の並び順も分割して変換する。
   * @param bytes バイト列
   * @returns Base64
   */
  function encode(bytes: Uint8Array): string {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 16384) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
    }
    return btoa(binary);
  }
}

/**
 * セッション内で退避した地域または全階を復元する。作品の読込には使わない。
 * @param json 作業領域のJSON
 * @returns 退避した編集モデル
 */
export function draftDocument<T extends MapDocument | Floorplan = MapDocument>(json: string): T {
  const document = JSON.parse(json);
  restoreLayers(document);
  return document;

  /**
   * セルごとの復元コールバックを避け、数値層だけを編集用に置き換える。
   * @param parent 復元中の図面またはその一部
   * @returns なし
   */
  function restoreLayers(parent: Record<string, unknown>): void {
    for (const key in parent) {
      const child = parent[key];
      if (!child || typeof child !== 'object') {
        continue;
      }
      const item = child as Record<string, unknown>;
      if (!Array.isArray(item.drawingPixels)) {
        restoreLayers(item);
        continue;
      }
      for (const tile of item.drawingPixels) {
        tile.pixels = decode(tile.pixels);
      }
      parent[key] = pixelView({
        tiles: item.drawingPixels,
        palette: item.palette as (string | null)[] | undefined,
        appended: Array.isArray(item.appended) ? new Set<number>(item.appended) : undefined,
        order: item.order === undefined ? undefined : new Uint32Array(decode(item.order as string).buffer),
      });
    }
  }
  /**
   * Base64をバイト列に戻す。
   * @param encoded 退避文字列
   * @returns バイト列
   */
  function decode(encoded: string): Uint8Array<ArrayBuffer> {
    const binary = atob(encoded);
    const result = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      result[i] = binary.charCodeAt(i);
    }
    return result;
  }
}
