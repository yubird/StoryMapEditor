/**
 * @file 地形の計算と表示色への変換を画面の外で行う。
 * @see [ワールド地形生成](../../../../docs/specs/L5/editor.world-terrain.md)
 */
/// <reference lib="webworker" />
import type { WorldDocument } from '../model.ts';
import { TerrainGenerator } from './generator.ts';
import { TERRAIN_SWATCHES, type TerrainSettings } from './presets.ts';

export interface TerrainRequest {
  world: WorldDocument;
  settings: TerrainSettings;
}

export interface TerrainOutput {
  cells: Uint8Array;
  image: ImageData;
  used: boolean[];
}
export type TerrainResult = TerrainOutput | { error: string };
const generator = new TerrainGenerator();
const colors = new Uint32Array(TERRAIN_SWATCHES.length);
for (const [i, { color: hex }] of TERRAIN_SWATCHES.entries()) {
  const rgb = Number.parseInt(hex.slice(1), 16);
  new Uint8Array(colors.buffer, i * 4, 4).set([rgb >> 16, rgb >> 8, rgb, 255]);
}

/**
 * 素材番号の配列と表示用の画像を一緒に渡す。
 * @param event 生成条件
 * @returns なし
 */
self.onmessage = ({ data: { world, settings } }: MessageEvent<TerrainRequest>) => {
  try {
    const cells = generator.generate(world, settings);
    const image = new ImageData(world.cols, world.rows);
    const pixels = new Uint32Array(image.data.buffer);
    const used = new Array<boolean>(colors.length).fill(false);
    for (let i = 0; i < cells.length; i++) {
      used[cells[i]] = true;
      pixels[i] = colors[cells[i]];
    }
    self.postMessage({ cells, image, used } satisfies TerrainResult, { transfer: [cells.buffer, image.data.buffer] });
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : '地形を生成できませんでした。',
    } satisfies TerrainResult);
  }
};
