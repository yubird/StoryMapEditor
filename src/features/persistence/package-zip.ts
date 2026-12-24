import {
  frameSize,
  isRegionJson,
  keepCompressedEntry,
  packEntry,
  unpackEntry,
  unpackedSize,
} from './work-compression.ts';

/** ZIP 内の単一ファイルの情報。 */
interface ZipEntry {
  name: string;
  offset: number;
  compressed: number;
  size: number;
  crc: number;
  method: number;
  flags: number;
  unpacked?: number;
}
const LIMIT = 100 * 1024 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

/**
 * CRC-32 を計算する。
 * @param bytes 対象データ
 * @returns CRC
 */
export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const value of bytes) {
    crc ^= value;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * ストリームを上限付きで読み取る。
 * @param stream バイト列
 * @param limit 展開後上限
 * @returns 読み取り結果
 */
export async function readStream(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  const reader = stream.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) {
        break;
      }
      size += part.value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error('パッケージの展開サイズが上限を超えました。');
      }
      chunks.push(new Uint8Array(part.value));
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(size);
  let position = 0;
  for (const chunk of chunks) {
    result.set(chunk, position);
    position += chunk.length;
  }
  return result;
}

/**
 * 安全な相対ファイル名か確認する。
 * @param name ZIP 内パス
 * @returns 安全なら true
 */
function safeName(name: string): boolean {
  return !!name && !name.startsWith('/') && !name.includes('\\') && name.split('/').every(validPart);
}
/**
 * パス要素を検証する。
 * @param part パス要素
 * @returns 安全なら true
 */
function validPart(part: string): boolean {
  return !!part && part !== '.' && part !== '..' && !part.includes('\0');
}

/** ZIP の目録を保持し、要求されたファイルだけを展開する。 */
export class PackageZip {
  readonly file: Blob;
  private readonly entries: Map<string, ZipEntry>;
  private readonly directoryOffset: number;
  /**
   * ZIP と検証済みの目録を保持する。
   * @param file 元 ZIP
   * @param entries ファイル情報
   * @param directoryOffset 目録の開始位置
   * @returns なし
   */
  private constructor(file: Blob, entries: Map<string, ZipEntry>, directoryOffset: number) {
    this.file = file;
    this.entries = entries;
    this.directoryOffset = directoryOffset;
  }

  /**
   * ZIP の中央ディレクトリを検証する。
   * @param file パッケージ
   * @returns ファイルを個別に展開できる ZIP
   */
  static async open(file: Blob): Promise<PackageZip> {
    if (file.size > LIMIT || file.size < 22) {
      throw new Error('パッケージのサイズが不正です。');
    }
    // 上書き後も削除Undoの保存元を読めるよう、OSファイルの圧縮バイト列を固定する。
    if (typeof File !== 'undefined' && file instanceof File) {
      file = new Blob([await file.arrayBuffer()]);
    }
    const tailOffset = Math.max(0, file.size - 65557);
    const tail = new Uint8Array(await file.slice(tailOffset).arrayBuffer());
    const view = new DataView(tail.buffer);
    let end = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (view.getUint32(i, true) === 0x06054b50 && i + 22 + view.getUint16(i + 20, true) === tail.length) {
        end = i;
        break;
      }
    }
    if (
      end < 0 ||
      view.getUint16(end + 4, true) ||
      view.getUint16(end + 6, true) ||
      view.getUint16(end + 8, true) !== view.getUint16(end + 10, true)
    ) {
      throw new Error('ZIP の終端が不正です。');
    }
    const count = view.getUint16(end + 10, true);
    const size = view.getUint32(end + 12, true);
    const offset = view.getUint32(end + 16, true);
    if (count === 0xffff || offset + size !== tailOffset + end || size > LIMIT) {
      throw new Error('ZIP の目録が不正です。');
    }
    const bytes = new Uint8Array(await file.slice(offset, offset + size).arrayBuffer());
    const directory = new DataView(bytes.buffer);
    const entries = new Map<string, ZipEntry>();
    let cursor = 0;
    let total = 0;
    for (let i = 0; i < count; i++) {
      if (cursor + 46 > size || directory.getUint32(cursor, true) !== 0x02014b50) {
        throw new Error('ZIP の目録が不正です。');
      }
      const flags = directory.getUint16(cursor + 8, true);
      const method = directory.getUint16(cursor + 10, true);
      const crc = directory.getUint32(cursor + 16, true);
      const compressed = directory.getUint32(cursor + 20, true);
      const length = directory.getUint32(cursor + 24, true);
      const nameLength = directory.getUint16(cursor + 28, true);
      const extraLength = directory.getUint16(cursor + 30, true);
      const commentLength = directory.getUint16(cursor + 32, true);
      const local = directory.getUint32(cursor + 42, true);
      const next = cursor + 46 + nameLength + extraLength + commentLength;
      if (
        next > size ||
        flags & 1 ||
        (method !== 0 && method !== 8) ||
        local >= offset ||
        compressed > LIMIT ||
        length > LIMIT ||
        directory.getUint16(cursor + 34, true)
      ) {
        throw new Error('未対応の ZIP 項目です。');
      }
      const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
      if (name.endsWith('/')) {
        if (!safeName(name.slice(0, -1)) || length || compressed) {
          throw new Error('ZIP のディレクトリが不正です。');
        }
      } else {
        if (!safeName(name) || entries.has(name)) {
          throw new Error('ZIP のファイル名が不正または重複しています。');
        }
        total += length;
        if (total > LIMIT) {
          throw new Error('パッケージの展開サイズが上限を超えました。');
        }
        entries.set(name, { name, offset: local, compressed, size: length, crc, method, flags });
      }
      cursor = next;
    }
    if (cursor !== size) {
      throw new Error('ZIP の目録が不正です。');
    }
    if ([...entries.keys()].some(isFrame)) {
      const logical = new Map<string, ZipEntry>();
      for (const [name, entry] of entries) {
        const packed = isFrame(name);
        const path = packed ? name.slice(0, -4) : name;
        if (entry.method !== 0 || isRegionJson(path) !== packed || logical.has(path)) {
          throw new Error('Zstandard作品のZIP構成が不正です。');
        }
        if (packed) {
          const start = await dataOffset(file, entry, offset);
          entry.unpacked = frameSize(
            new Uint8Array(await file.slice(start, start + Math.min(entry.size, 14)).arrayBuffer()),
          ).size;
          total += entry.unpacked - entry.size;
        }
        logical.set(path, entry);
      }
      if (total > LIMIT) {
        throw new Error('パッケージの展開サイズが上限を超えました。');
      }
      return new PackageZip(file, logical, offset);
    }
    return new PackageZip(file, entries, offset);
    /**
     * 対象JSONのZstandard項目かを確認する。
     * @param name ZIP内の名前
     * @returns 対象ならtrue
     */
    function isFrame(name: string): boolean {
      return name.endsWith('.zst') && isRegionJson(name.slice(0, -4));
    }
  }

  /**
   * ファイル名一覧を返す。
   * @param なし
   * @returns ZIP 内のファイル名
   */
  names(): string[] {
    return [...this.entries.keys()];
  }

  /**
   * 指定したファイルのみ展開し、サイズと CRC を検証する。
   * @param name ZIP 内パス
   * @returns ファイル内容
   */
  async read(name: string): Promise<Uint8Array<ArrayBuffer>> {
    return unpackEntry(await this.readForSave(name));
  }

  /**
   * CRCを検証し、Zstandard項目は圧縮済みのまま保存処理へ渡す。
   * @param name 展開後の項目名
   * @returns 検証済みのバイト列
   */
  async readForSave(name: string): Promise<Uint8Array<ArrayBuffer>> {
    const entry = this.entries.get(name);
    if (!entry) {
      throw new Error(`パッケージにファイルがありません: ${name}`);
    }
    const start = await dataOffset(this.file, entry, this.directoryOffset);
    const compressed = this.file.slice(start, start + entry.compressed);
    const bytes =
      entry.method === 8
        ? await readStream(compressed.stream().pipeThrough(new DecompressionStream('deflate-raw')), entry.size)
        : new Uint8Array(await compressed.arrayBuffer());
    if (bytes.length !== entry.size || crc32(bytes) !== entry.crc) {
      throw new Error('ZIP のファイルが破損しています。');
    }
    return entry.unpacked === undefined ? bytes : keepCompressedEntry(bytes, entry.unpacked);
  }
}

/**
 * ローカルヘッダーを照合して項目の開始位置を返す。
 * @param file ZIP
 * @param entry 項目
 * @param directoryOffset 中央目録の先頭
 * @returns 項目の開始位置
 */
async function dataOffset(file: Blob, entry: ZipEntry, directoryOffset: number): Promise<number> {
  if (entry.method === 0 && entry.size !== entry.compressed) {
    throw new Error('ZIPの項目サイズが不正です。');
  }
  const headerBytes = new Uint8Array(await file.slice(entry.offset, entry.offset + 30).arrayBuffer());
  if (headerBytes.length !== 30) {
    throw new Error('ZIP のヘッダーが不正です。');
  }
  const h = new DataView(headerBytes.buffer);
  if (
    h.getUint32(0, true) !== 0x04034b50 ||
    h.getUint16(6, true) !== entry.flags ||
    h.getUint16(8, true) !== entry.method
  ) {
    throw new Error('ZIP のヘッダーが不正です。');
  }
  const nameLength = h.getUint16(26, true);
  const extraLength = h.getUint16(28, true);
  const start = entry.offset + 30 + nameLength + extraLength;
  if (start + entry.compressed > directoryOffset) {
    throw new Error('ZIP のファイル範囲が不正です。');
  }
  const localName = decoder.decode(await file.slice(entry.offset + 30, entry.offset + 30 + nameLength).arrayBuffer());
  if (localName !== entry.name) {
    throw new Error('ZIP のファイル名が一致しません。');
  }
  return start;
}

/**
 * ファイル群を ZIP にまとめる。
 * @param files パスと内容
 * @param storePng PNGを再圧縮せずに格納するか
 * @param regionZstd 地域JSONをZstandardにして全項目をSTOREするか
 * @returns パッケージ
 */
export async function createPackageZip(
  files: Map<string, Uint8Array<ArrayBuffer>>,
  storePng = false,
  regionZstd = false,
): Promise<Blob> {
  if (files.size >= 0xffff) {
    throw new Error('パッケージ内のファイル数が多すぎます。');
  }
  const local: BlobPart[] = [];
  const central: BlobPart[] = [];
  let offset = 0;
  let centralSize = 0;
  let total = 0;
  for (const [logicalPath, input] of files) {
    const packed = regionZstd && isRegionJson(logicalPath);
    const path = packed ? logicalPath + '.zst' : logicalPath;
    const name = encoder.encode(path);
    total += unpackedSize(input);
    if (!safeName(path) || name.length > 0xffff || total > LIMIT) {
      throw new Error('パッケージの内容が不正です。');
    }
    const bytes = packed ? await packEntry(input) : input;
    const method = regionZstd || (storePng && path.endsWith('.png')) ? 0 : 8;
    const compressed =
      method === 0
        ? bytes
        : await readStream(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw')), LIMIT);
    const crc = crc32(bytes);
    const header = new Uint8Array(30 + name.length);
    const h = new DataView(header.buffer);
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x800, true);
    h.setUint16(8, method, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, compressed.length, true);
    h.setUint32(22, bytes.length, true);
    h.setUint16(26, name.length, true);
    header.set(name, 30);
    local.push(header, compressed);
    const record = new Uint8Array(46 + name.length);
    const c = new DataView(record.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x800, true);
    c.setUint16(10, method, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, compressed.length, true);
    c.setUint32(24, bytes.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    record.set(name, 46);
    central.push(record);
    offset += header.length + compressed.length;
    centralSize += record.length;
    if (offset + centralSize + 22 > LIMIT) {
      throw new Error('パッケージのサイズが上限を超えました。');
    }
  }
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.size, true);
  e.setUint16(10, files.size, true);
  e.setUint32(12, centralSize, true);
  e.setUint32(16, offset, true);
  return new Blob([...local, ...central, end], { type: 'application/x-smepkg' });
}
