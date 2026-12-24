/** 地域・間取りの描画画像を合わせた保持上限。 */
export const MAX_IMAGE_BYTES = 96 * 1024 * 1024;
const images = new Map<object, { bytes: number; dispose: () => void }>();
let bytes = 0;
/**
 * 画像バッファが保持するGPU・描画リソースを即座に解放する。
 * @param surface 描画先
 * @returns なし
 */
export function releaseCanvasSurface(surface: HTMLCanvasElement | OffscreenCanvas | ImageBitmap): void {
  if (typeof ImageBitmap !== 'undefined' && surface instanceof ImageBitmap) {
    surface.close();
  } else if ('getContext' in surface) {
    surface.width = 0;
    surface.height = 0;
  }
}
/**
 * 画像を共通LRUへ登録し、上限を超えた古い画像を解放する。
 * @param image 画像
 * @param size 概算バイト数
 * @param dispose 所属と画像の解放
 * @returns なし
 */
export function retainImage(image: object, size: number, dispose: () => void): void {
  const old = images.get(image);
  if (old) {
    bytes -= old.bytes;
  }
  images.delete(image);
  images.set(image, { bytes: size, dispose });
  bytes += size;
  while (bytes > MAX_IMAGE_BYTES) {
    forgetImage(images.keys().next().value!);
  }
}
/**
 * 再利用した画像を最近使用へ移す。
 * @param image 画像
 * @returns なし
 */
export function touchImage(image: object): void {
  const entry = images.get(image);
  if (entry) {
    images.delete(image);
    images.set(image, entry);
  }
}
/**
 * 無効化または容量超過の画像を解放する。
 * @param image 画像
 * @returns なし
 */
export function forgetImage(image: object): void {
  const entry = images.get(image);
  if (!entry) {
    return;
  }
  images.delete(image);
  bytes -= entry.bytes;
  entry.dispose();
}
/**
 * 保持中の描画画像をすべて解放する。
 * @param なし
 * @returns なし
 */
export function clearImageBudget(): void {
  for (const image of [...images.keys()]) {
    forgetImage(image);
  }
}
