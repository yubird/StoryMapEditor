import type { MapDocument } from '../../models/map.ts';
import { drawDocument } from '../canvas/render.ts';

/**
 * 地域を基準セル当たり1ピクセルの文字なしPNGに描く。
 * @param doc 地域文書
 * @returns PNGのバイト列
 */
export async function regionThumbnail(doc: MapDocument): Promise<Uint8Array<ArrayBuffer>> {
  const canvas = document.createElement('canvas');
  canvas.width = doc.cols;
  canvas.height = doc.rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('地域サムネイルを描画できません。');
  }
  drawDocument(ctx, { ...doc, directions: [] }, 1, 0, 0, true);
  const blob = await new Promise<Blob | null>(
    /**
     * PNGの変換結果を受け取る。
     * @param resolve 完了通知
     * @returns なし
     */
    resolve => canvas.toBlob(resolve, 'image/png'),
  );
  if (!blob) {
    throw new Error('地域サムネイルを生成できません。');
  }
  return new Uint8Array(await blob.arrayBuffer());
}
