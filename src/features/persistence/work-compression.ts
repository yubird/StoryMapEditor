const compressedEntries = new WeakMap<Uint8Array, number>();

/**
 * 作品内でZstandardを使うJSONを判定する。
 * @param path 展開後の項目名
 * @returns 圧縮対象ならtrue
 */
export function isRegionJson(path: string): boolean {
  return (
    /^regions\/[^/]+\/(?:region|floorplans\/[^/]+)\.json$/.test(path) ||
    /^tiles\/regions\/[^/]+\/(?:floorplans\/[^/]+\/\d+\/)?index\.json$/.test(path)
  );
}

/**
 * 辞書を使わず展開後サイズを持つZstandardフレームから展開後の長さを読む。
 * @param bytes フレームの先頭
 * @returns 展開後の長さとヘッダーの長さ
 */
export function frameSize(bytes: Uint8Array): { size: number; header: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 6 || view.getUint32(0, true) !== 0xfd2fb528 || (bytes[4] & 0x1b) !== 0) {
    throw new Error('Zstandardのヘッダーが不正です。');
  }
  const start = bytes[4] & 0x20 ? 5 : 6;
  const length = 1 << (bytes[4] >>> 6);
  if (start === 6) {
    const base = 2 ** (10 + (bytes[5] >>> 3));
    if (length === 1 || base + (base / 8) * (bytes[5] & 7) > 100 * 1024 * 1024) {
      throw new Error('Zstandardのウィンドウまたは展開サイズが不正です。');
    }
  }
  if (bytes.length < start + length) {
    throw new Error('Zstandardのヘッダーが途中で終わっています。');
  }
  const size =
    length === 1
      ? bytes[start]
      : length === 2
        ? view.getUint16(start, true) + 256
        : length === 4
          ? view.getUint32(start, true)
          : Number(view.getBigUint64(start, true));
  if (!Number.isSafeInteger(size) || size < 1) {
    throw new Error('Zstandardの展開サイズが不正です。');
  }
  return { size, header: start + length };
}

/**
 * 保存処理に圧縮済みのバイト列を渡す。
 * @param bytes 圧縮済みフレーム
 * @param size 展開後のバイト数
 * @returns 同じバイト列
 */
export function keepCompressedEntry(bytes: Uint8Array<ArrayBuffer>, size: number): Uint8Array<ArrayBuffer> {
  compressedEntries.set(bytes, size);
  return bytes;
}

/**
 * 項目の展開後サイズを返す。
 * @param bytes 項目のバイト列
 * @returns バイト数
 */
export function unpackedSize(bytes: Uint8Array): number {
  return compressedEntries.get(bytes) ?? bytes.length;
}

/**
 * 保存元のZstandardフレームを保持しているか確認する。
 * @param bytes 項目のバイト列
 * @returns 圧縮済みならtrue
 */
export function isCompressedEntry(bytes: Uint8Array): boolean {
  return compressedEntries.has(bytes);
}

/** 保存用の項目を編集や検証に必要なときだけ展開する。@param bytes 圧縮済みまたは展開済みの項目 @returns 展開済みのバイト列 */
export function unpackEntry(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>>;
/** 省略可能な保存項目を展開する。@param bytes 保存項目またはundefined @returns 展開済みのバイト列またはundefined */
export function unpackEntry(bytes: Uint8Array<ArrayBuffer> | undefined): Promise<Uint8Array<ArrayBuffer> | undefined>;
/**
 * 項目のZstandardフレームを検証し展開する。
 * @param bytes 保存項目またはundefined
 * @returns 展開済みのバイト列またはundefined
 */
export async function unpackEntry(
  bytes: Uint8Array<ArrayBuffer> | undefined,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  if (!bytes || !isCompressedEntry(bytes)) {
    return bytes;
  }
  const { size, header } = frameSize(bytes);
  let end = header;
  let last = false;
  // 単一フレームだけをデコーダーへ渡し、連結された追加フレームを拒否する。
  while (!last && end + 3 <= bytes.length) {
    const block = bytes[end] | (bytes[end + 1] << 8) | (bytes[end + 2] << 16);
    last = (block & 1) !== 0;
    const type = (block >>> 1) & 3;
    if (type === 3) {
      throw new Error('Zstandardのブロックが不正です。');
    }
    end += 3 + (type === 1 ? 1 : block >>> 3);
  }
  if (!last || end + (bytes[4] & 4 ? 4 : 0) !== bytes.length) {
    throw new Error('Zstandardのフレームの終端が不正です。');
  }
  const { Zstd } = await import('@hpcc-js/wasm-zstd');
  const result = new Uint8Array((await Zstd.load()).decompress(bytes));
  if (result.length !== size) {
    throw new Error('Zstandardの展開サイズが一致しません。');
  }
  return result;
}

/**
 * 変更されたJSONを圧縮し、保存元から引き継いだ項目は元のフレームを使う。
 * @param bytes 保存する項目
 * @returns Zstandardフレーム
 */
export async function packEntry(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (isCompressedEntry(bytes)) {
    return bytes;
  }
  const { Zstd } = await import('@hpcc-js/wasm-zstd');
  return new Uint8Array((await Zstd.load()).compress(bytes, 3));
}
