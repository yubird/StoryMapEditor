/**
 * @file 既存Converterの2操作をWebKitの応答付きメッセージに接続する。
 * @see [入力と別名保存](../../../docs/specs/L1/converter/converter.package-file.md)
 */
{
  const port = window.webkit.messageHandlers.converter;
  let source;
  /** 一度に渡すバイト列を制限する。@param bytes 転送範囲 @returns Base64文字列 */
  function encode(bytes) {
    if (bytes.toBase64) return bytes.toBase64();
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(text);
  }
  /** 入力の一部分を復元する。@param text Base64文字列 @returns 復元結果 */
  function decode(text) {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text);
    const raw = atob(text);
    const data = new Uint8Array(raw.length);
    for (let i = 0; i < data.length; i++) data[i] = raw.charCodeAt(i);
    return data;
  }
  /** 選択した入力だけを順に読み取る。@returns 名前と内容、取消ならnull */
  async function open() {
    const input = await port.postMessage({ action: 'open' });
    if (!input) return null;
    const bytes = new Uint8Array(input.size);
    for (let offset = 0; offset < bytes.length; offset += input.chunk) {
      bytes.set(decode(await port.postMessage({ action: 'read', id: input.id, offset })), offset);
    }
    source = input;
    return { name: input.name, bytes };
  }
  /**
   * 検証済みの結果を選択した新規保存先へ送る。
   * @param bytes 作品 @param scale 縮尺 @param version 保存形式 @param repaired 修復したか
   * @returns 確定した出力先、取消ならnull
   */
  async function save(bytes, scale, version, repaired) {
    const { id, chunk } = source;
    const token = await port.postMessage({ action: 'save', id, size: bytes.length, scale, version, repaired });
    if (!token) return null;
    try {
      for (let offset = 0; offset < bytes.length; offset += chunk) {
        const data = encode(bytes.subarray(offset, offset + chunk));
        await port.postMessage({ action: 'write', token, offset, data });
      }
      return await port.postMessage({ action: 'finish', token });
    } finally {
      await port.postMessage({ action: 'release', token }).catch(ignoreCleanup);
    }
  }
  /** 後始末の失敗で確定済みの結果を失わない。@returns なし */
  function ignoreCleanup() {}
  Object.defineProperty(window, 'converter', { value: Object.freeze({open, save}) });
}
