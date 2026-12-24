import { crc32, readStream } from './package-zip.ts';

const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const text = new TextEncoder();
const chunkName = new TextDecoder();

/**
 * PNGチャンクを組み立てる。
 * @param name チャンク名
 * @param data 内容
 * @returns CRC付きのチャンク
 */
function chunk(name: string, data = new Uint8Array()): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(data.length + 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(text.encode(name), 4);
  bytes.set(data, 8);
  view.setUint32(bytes.length - 4, crc32(bytes.subarray(4, -4)));
  return bytes;
}

/**
 * 8ビットのインデックス画像またはマスクを作る。
 * @param width 幅
 * @param height 高さ
 * @param pixels 画素値
 * @param colors RGBパレット、省略時はマスク
 * @returns PNG
 */
export async function encodeTilePng(
  width: number,
  height: number,
  pixels: Uint8Array,
  colors?: readonly string[],
): Promise<Uint8Array<ArrayBuffer>> {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8;
  header[9] = colors ? 3 : 0;
  const parts: BlobPart[] = [signature, chunk('IHDR', header)];
  if (colors) {
    const palette = new Uint8Array(colors.length * 3);
    for (const [index, color] of colors.entries()) {
      const rgb = parseInt(color.replace(/^#/, ''), 16);
      palette.set([rgb >>> 16, (rgb >>> 8) & 255, rgb & 255], index * 3);
    }
    parts.push(chunk('PLTE', palette), chunk('tRNS', new Uint8Array([0])));
  }
  const scan = new Uint8Array((width + 1) * height);
  for (let y = 0; y < height; y++) {
    scan.set(pixels.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  }
  const compressed = await readStream(
    new Blob([scan]).stream().pipeThrough(new CompressionStream('deflate')),
    scan.length + 256,
  );
  return new Uint8Array(await new Blob([...parts, chunk('IDAT', compressed), chunk('IEND')]).arrayBuffer());
}

/**
 * Paethフィルターの予測値を求める。
 * @param left 左
 * @param above 上
 * @param corner 左上
 * @returns 予測値
 */
function paeth(left: number, above: number, corner: number): number {
  const estimate = left + above - corner;
  const a = Math.abs(estimate - left);
  const b = Math.abs(estimate - above);
  const c = Math.abs(estimate - corner);
  if (a <= b && a <= c) {
    return left;
  }
  return b <= c ? above : corner;
}

/**
 * PNGを検証しRGB変換前の画素を読む。
 * @param bytes PNG
 * @param width 目録の幅
 * @param height 目録の高さ
 * @param colors パレットの項目数、マスクなら0
 * @param verified 検証済みの同一バイト列か
 * @returns 画素
 */
export async function decodeTilePng(
  bytes: Uint8Array<ArrayBuffer>,
  width: number,
  height: number,
  colors: number,
  verified = false,
): Promise<Uint8Array<ArrayBuffer>> {
  if (
    bytes.length < 45 ||
    signature.some(
      /**
       * シグネチャのバイトを照合する。
       * @param value バイト
       * @param index 位置
       * @returns 異なるか
       */
      (value, index) => bytes[index] !== value,
    )
  ) {
    throw new Error('タイルのPNGヘッダーが不正です。');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const compressed: Uint8Array<ArrayBuffer>[] = [];
  let offset = 8;
  let header = false;
  let palette = false;
  let transparent = false;
  let ended = false;
  let afterData = false;
  while (offset + 12 <= bytes.length && !ended) {
    const size = view.getUint32(offset);
    const end = offset + size + 12;
    if (end > bytes.length) {
      throw new Error('PNGチャンクの長さが不正です。');
    }
    const name = chunkName.decode(bytes.subarray(offset + 4, offset + 8));
    const data = bytes.subarray(offset + 8, end - 4);
    if (!verified && crc32(bytes.subarray(offset + 4, end - 4)) !== view.getUint32(end - 4)) {
      throw new Error('タイルPNGのCRCが一致しません。');
    }
    if (!header && name !== 'IHDR') {
      throw new Error('PNGの先頭にIHDRがありません。');
    }
    if (compressed.length && name !== 'IDAT') {
      afterData = true;
    }
    switch (name) {
      case 'IHDR':
        if (
          header ||
          size !== 13 ||
          view.getUint32(offset + 8) !== width ||
          view.getUint32(offset + 12) !== height ||
          data[8] !== 8 ||
          data[9] !== (colors ? 3 : 0) ||
          data[10] ||
          data[11] ||
          data[12]
        ) {
          throw new Error('タイルPNGの寸法または形式が不正です。');
        }
        header = true;
        break;
      case 'PLTE':
        if (!colors || palette || compressed.length || size !== colors * 3) {
          throw new Error('タイルPNGのパレットが不正です。');
        }
        palette = true;
        break;
      case 'tRNS':
        if (
          !palette ||
          transparent ||
          compressed.length ||
          !size ||
          size > colors ||
          data[0] !== 0 ||
          data.subarray(1).some(
            /**
             * 不透明か確認する。
             * @param value アルファ値
             * @returns 不正か
             */
            value => value !== 255,
          )
        ) {
          throw new Error('タイルPNGの透過値が不正です。');
        }
        transparent = true;
        break;
      case 'IDAT':
        if (afterData || (colors && !transparent)) {
          throw new Error('タイルPNGのデータの順序が不正です。');
        }
        compressed.push(data);
        break;
      case 'IEND':
        if (size || !compressed.length || end !== bytes.length) {
          throw new Error('タイルPNGの終端が不正です。');
        }
        ended = true;
        break;
      default:
        if (name.length !== 4 || !(bytes[offset + 4] & 32)) {
          throw new Error('未対応のPNGチャンクです。');
        }
    }
    offset = end;
  }
  if (!ended) {
    throw new Error('タイルPNGの終端がありません。');
  }
  const length = (width + 1) * height;
  const scan = await readStream(new Blob(compressed).stream().pipeThrough(new DecompressionStream('deflate')), length);
  if (scan.length !== length) {
    throw new Error('タイルPNGの画素数が不正です。');
  }
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const filter = scan[y * (width + 1)];
    if (filter > 4) {
      throw new Error('タイルPNGのフィルターが不正です。');
    }
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const left = x ? pixels[i - 1] : 0;
      const above = y ? pixels[i - width] : 0;
      const corner = x && y ? pixels[i - width - 1] : 0;
      let difference = 0;
      switch (filter) {
        case 1:
          difference = left;
          break;
        case 2:
          difference = above;
          break;
        case 3:
          difference = (left + above) >>> 1;
          break;
        case 4:
          difference = paeth(left, above, corner);
          break;
      }
      pixels[i] = scan[i + y + 1] + difference;
      if (!verified && (colors ? pixels[i] >= colors : pixels[i] !== 0 && pixels[i] !== 255)) {
        throw new Error('タイルPNGの画素値が不正です。');
      }
    }
  }
  return pixels;
}
