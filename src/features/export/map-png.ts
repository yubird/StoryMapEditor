import { CANVAS_METRICS, exportScale } from '../canvas/metrics.ts';
import type { Bounds, MapDocument } from '../../models/map.ts';
import { drawDocument } from '../canvas/render.ts';
import { drawNorth } from '../map/orientation.ts';

/** 詳細PNGの分割辺長。1基準セル32px、4分割でも1分割セル8pxを保持。 */
export const PNG_TILE_CELLS = 120;
/** 基準セルで指定した出力範囲を検証する。@param doc 地域マップ @param area 出力範囲 @returns なし */
export function validateExportArea(doc: MapDocument, area: Bounds): void {
  for (const value of [area.x, area.y, area.width, area.height]) if (!Number.isInteger(value)) throw new Error('出力範囲は基準セル単位の整数で指定してください。');
  if (area.x < 0 || area.y < 0 || area.width < 1 || area.height < 1 || area.x + area.width > doc.cols || area.y + area.height > doc.rows) throw new Error('出力範囲がマップの外に出ています。');
}
/** 範囲を欠落・重複なく詳細出力サイズへ分割する。@param area 基準セルでの出力範囲 @returns 順序付き分割範囲 */
export function *exportTiles(area: Bounds): Generator<Bounds> {
  for (let y = area.y; y < area.y + area.height; y += PNG_TILE_CELLS) for (let x = area.x; x < area.x + area.width; x += PNG_TILE_CELLS)
    yield { x, y, width: Math.min(PNG_TILE_CELLS, area.x + area.width - x), height: Math.min(PNG_TILE_CELLS, area.y + area.height - y) };
}
/** 概観または原寸の範囲PNGを生成する。@param doc 文書 @param area 基準セルの範囲 @param detail 32pxの詳細を保持するか @returns PNG画像 */
export async function mapPNG(doc: MapDocument, area: Bounds, detail: boolean): Promise<Blob> {
  validateExportArea(doc, area);
  if (detail && (area.width > PNG_TILE_CELLS || area.height > PNG_TILE_CELLS)) throw new Error(`詳細PNGは${PNG_TILE_CELLS}列・行以内で指定するか、分割出力を使用してください。`);
  const footer = CANVAS_METRICS.export.footerPx, scale = exportScale(area.width, area.height, detail);
  const canvas = document.createElement('canvas'); canvas.width = Math.ceil(area.width * scale); canvas.height = Math.ceil(area.height * scale) + footer;
  const ctx = canvas.getContext('2d')!, height = canvas.height - footer;
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, canvas.width, height); ctx.clip(); drawDocument(ctx, doc, scale, -area.x * scale, -area.y * scale, false); ctx.restore();
  ctx.fillStyle = '#fffef9'; ctx.fillRect(0, height, canvas.width, footer); drawNorth(ctx, doc.north, 16, height + footer / 2);
  ctx.fillStyle = '#242722'; ctx.font = '12px system-ui'; ctx.textAlign = 'left'; ctx.fillText(`列${area.x + 1}–${area.x + area.width} / 行${area.y + 1}–${area.y + area.height}  ${area.width * doc.cellMeters}m × ${area.height * doc.cellMeters}m`, 50, height + 29);
  return new Promise(resolvePNG);
  /** PNG変換結果をPromiseへ返す。@param resolve 完了コールバック @param reject 失敗コールバック @returns なし */
  function resolvePNG(resolve: (blob: Blob) => void, reject: (error: Error) => void): void {
    canvas.toBlob(finish, 'image/png');
    /** 圧縮後にキャンバスを解放する。@param blob 画像 @returns なし */
    function finish(blob: Blob | null): void { canvas.width = 0; canvas.height = 0; if (blob) resolve(blob); else reject(new Error('PNGを生成できませんでした。')); }
  }
}
