export type CanvasSurface = HTMLCanvasElement | OffscreenCanvas;
/**
 * 同じ描画処理の作業面を現在の実行環境で生成する。
 * @param なし
 * @returns 描画用キャンバス
 */
export function drawingSurface(): CanvasSurface {
  return typeof document === 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
}
/**
 * 両環境に共通する2D描画APIを取得する。
 * @param surface キャンバス
 * @returns 描画コンテキスト
 */
export function drawingContext(surface: CanvasSurface): CanvasRenderingContext2D {
  const ctx = surface.getContext('2d');
  if (!ctx) {
    throw new Error('描画面を作成できません。');
  }
  return ctx as CanvasRenderingContext2D;
}
