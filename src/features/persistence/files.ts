/**
 * @file 作品とPNGの保存先を選び、ファイルを出力する。
 * @see [保存・読み込み](../../../docs/specs/L1/io.package-file.md)
 */
/** 作品の保存操作ごとに選択結果を保持し、建具修正後の再開にも引き継ぐ。 */
export class ProjectSave {
  token?: string;
  readonly filename: string;
  readonly mode: 'save' | 'save-as';

  /**
   * 作品の保存要求を作る。
   * @param name 作品名
   * @param mode 保存方法
   * @returns なし
   */
  constructor(name: string, mode: 'save' | 'save-as') {
    this.mode = mode;
    this.filename = `${name}.smepkg`;
  }

  /**
   * 必要な場合にだけOSの保存先選択を行う。
   * @param なし
   * @returns 保存を続けられるか
   */
  async choose(): Promise<boolean> {
    if (this.token || !window.desktop?.chooseProjectTarget) {
      return true;
    }
    const token = await window.desktop.chooseProjectTarget(this.filename, this.mode);
    if (!token) {
      return false;
    }
    this.token = token;
    return true;
  }
}

/**
 * Blobをファイルとして書き出す。
 * @param blob ファイル内容
 * @param target 作品の保存要求または画像名
 * @returns 保存完了、キャンセルならfalse
 */
export async function download(blob: Blob, target: ProjectSave | string): Promise<boolean> {
  const filename = typeof target === 'string' ? target : target.filename;
  const project = typeof target === 'string' ? undefined : target;
  if (window.desktop) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return window.desktop.saveFile(
      bytes,
      filename,
      blob.type === 'application/x-smepkg' ? 'smepkg' : blob.type === 'image/png' ? 'png' : unsupportedFormat(),
      project?.mode,
      project?.token,
    );
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  /**
   * 一時URLを解放する。
   * @param なし
   * @returns なし
   */
  function release(): void {
    URL.revokeObjectURL(url);
  }
  setTimeout(release, 1000);
  return true;
}

/**
 * 未対応の出力形式を拒否する。
 * @param なし
 * @returns 常に例外
 */
function unsupportedFormat(): never {
  throw new Error('未対応の保存形式です。');
}
