/**
 * @file ワールドの縮尺変更に必要な寸法と位置を計算する。
 * @see [関連仕様](../../../docs/specs/L3/converter/converter.world-scale.md)
 */
import { TILED_WORK_FORMAT } from '../persistence/package-format.ts';
import { WORLD_SCALES } from '../../modes/world/config.ts';
import { WORLD_MAX, WORLD_STANDARD_MAX, type WorldDocument } from '../world/model.ts';
import { worldPoint, type WorldPosition } from '../world/position.ts';
import { PAINTS } from '../../models/map.ts';
import { decodeTilePng, encodeTilePng } from '../persistence/tile-png.ts';
import type { TileFiles } from '../persistence/work-tiles.ts';

/** 変換先の表示と別名保存に使う形式番号。 */
export const LATEST_FORMAT = TILED_WORK_FORMAT.formatVersion + '.' + TILED_WORK_FORMAT.subsetVersion;

export interface Summary extends WorldDocument {
  version: 12 | 13 | 14 | 15;
  subsetVersion: 0 | 1;
}

/**
 * 表示と保存候補名に両方の形式番号を使う。
 * @param input 入力作品
 * @returns 形式番号
 */
export function formatNumber(input: Summary): string {
  return input.version + '.' + input.subsetVersion;
}
export interface Options {
  migrate: boolean;
  scale: number;
  approve: boolean;
  check: boolean;
}

/**
 * 変更後の寸法と承認の要否を画面・変換処理で共通に判定する。
 * @param input 検証済み入力
 * @param scale 出力のkm単位
 * @returns 変更結果と制限
 */
export function preview(input: Summary, scale: number) {
  const factor = input.cellKilometers / scale;
  if (
    !WORLD_SCALES.some(
      /**
       * 縮尺候補を判定する。
       * @param n 縮尺
       * @returns 一致するか
       */
      n => n === scale,
    ) ||
    factor < 1
  ) {
    throw new Error('指定された縮尺には変更できません。');
  }
  const cols = input.cols * factor;
  const rows = input.rows * factor;
  const longest = Math.max(cols, rows);
  return {
    cols,
    rows,
    factor,
    exceeds: longest > WORLD_MAX,
    approval: longest > WORLD_STANDARD_MAX && !input.wideWorldApproved,
  };
}

/**
 * 地点を元の実距離のままv13.0の座標で表す。
 * @param pos 元の位置
 * @param factor 細分化倍率
 * @returns 保存位置
 */
export function convertPosition(pos: WorldPosition, factor: number): WorldPosition {
  if (factor === 1) {
    return { ...pos, anchor: pos.anchor ?? 'center' };
  }
  const p = worldPoint(pos);
  return { ...pos, X: p.x * factor, Y: p.y * factor, SX: 0, SY: 0, anchor: 'corner' };
}

type Tile = { tileId: number; x: number; y: number; width: number; height: number };
type Layer = { tiles: Tile[]; palette?: (keyof typeof PAINTS | null)[] };
type Index = {
  width: number;
  height: number;
  maxTileSize: number;
  layers: { terrain: Layer };
  labelMasks: Record<string, Layer>;
};

/**
 * 検証済みのワールド用タイルだけを拡大する。
 * @param files 保存用のコピー
 * @param factor 細分化倍率
 * @returns 更新完了
 */
export async function expandTiles(files: TileFiles, factor: number): Promise<void> {
  const prefix = 'tiles/world/';
  const path = prefix + 'index.json';
  const index: Index = JSON.parse(new TextDecoder().decode(files.get(path)));
  const size = index.maxTileSize;
  index.width *= factor;
  index.height *= factor;
  await expandLayer('terrain', index.layers.terrain);
  for (const [id, layer] of Object.entries(index.labelMasks)) {
    await expandLayer('labels/' + id, layer);
  }
  files.set(path, new TextEncoder().encode(JSON.stringify(index)));

  /**
   * 元のタイルごとに出力矩形を分け、空白は書かない。
   * @param name レイヤーの相対パス
   * @param layer 更新する目録
   * @returns 処理完了
   */
  async function expandLayer(name: string, layer: Layer): Promise<void> {
    const base = prefix + name + '/';
    const source = new Map<number, Uint8Array<ArrayBuffer>>();
    const colors = layer.palette?.map(
      /**
       * 素材をPNGの色に直す。
       * @param id 素材
       * @returns 色
       */
      id => (id === null ? '#000000' : PAINTS[id].color),
    );
    for (const tile of layer.tiles) {
      const key = base + tile.tileId + '.png';
      source.set(tile.tileId, files.get(key)!);
      files.delete(key);
    }
    const tiles: Tile[] = [];
    for (const tile of layer.tiles) {
      const data = await decodeTilePng(source.get(tile.tileId)!, tile.width, tile.height, colors?.length ?? 0);
      for (let top = 0; top < tile.height * factor; top += size) {
        for (let left = 0; left < tile.width * factor; left += size) {
          const width = Math.min(size, tile.width * factor - left);
          const height = Math.min(size, tile.height * factor - top);
          const pixels = new Uint8Array(width * height);
          for (let y = 0; y < height; y++) {
            const row = Math.floor((top + y) / factor) * tile.width;
            for (let x = 0; x < width; x += factor) {
              pixels.fill(data[row + (left + x) / factor], y * width + x, y * width + x + factor);
            }
          }
          if (!pixels.some(Boolean)) {
            continue;
          }
          if (files.size >= 65534) {
            throw new Error('タイル数が保存可能な上限を超えます。');
          }
          const tileId = tiles.length + 1;
          tiles.push({ tileId, x: tile.x * factor + left, y: tile.y * factor + top, width, height });
          files.set(base + tileId + '.png', await encodeTilePng(width, height, pixels, colors));
        }
      }
    }
    layer.tiles = tiles;
  }
}
