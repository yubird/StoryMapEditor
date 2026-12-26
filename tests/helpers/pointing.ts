/**
 * @file 編集画面の指示点の記号と中心画素を、画面外の画像出力と区別して検査する。
 * @see [図面と座標](../../docs/specs/L6/mcp/mcp.protocol.md)
 */
import { expect, type Locator } from '@playwright/test';
import type { Cell } from '../../src/models/map.ts';

/** 編集画面で実際に描いた記号を順に記録する。@param なし @returns なし */
export function recordPointLabels(): void {
  const original = CanvasRenderingContext2D.prototype.fillText;
  /** 指示点の記号だけを記録する。@param args 描画引数 @returns なし */
  function record(this: CanvasRenderingContext2D, ...args: Parameters<CanvasRenderingContext2D['fillText']>): void {
    const label = args[0];
    if (/^[A-Z]$/.test(label) && this.canvas.isConnected && this.font.includes('14px') && this.fillStyle === '#ffffff') {
      this.canvas.dataset.pointLabels = label === 'A' ? label : (this.canvas.dataset.pointLabels ?? '') + label;
    }
    original.apply(this, args);
  }
  CanvasRenderingContext2D.prototype.fillText = record;
}

/** CSS座標に表示された点の中心を調べる。@param canvas 図面 @param at キャンバス上の位置 @param visible 表示の有無 @returns 完了 */
export async function expectPoint(canvas: Locator, at: Cell, visible = true): Promise<void> {
  /** 描画バッファの倍率を考慮して中心の色を検査する。@param element 図面 @param pos 画面位置 @returns 指示点の色か */
  function check(element: HTMLCanvasElement, pos: Cell): boolean {
    const ctx = element.getContext('2d')!;
    const [r,g,b] = ctx.getImageData(pos.x * element.width / element.clientWidth, pos.y * element.height / element.clientHeight, 1, 1).data;
    return r === 23 && g === 63 && b === 128;
  }
  await expect.poll(/** 最新の描画を待つ。@param なし @returns 点の有無 */ () => canvas.evaluate(check, at)).toBe(visible);
}
