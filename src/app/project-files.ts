import { PackageZip } from '../features/persistence/package-zip.ts';
import { readPackageFormat } from '../features/persistence/package-format.ts';
import { WorkPackage } from '../features/persistence/work-package.ts';

type Load = (file: Blob, readOnly?: boolean, nativePath?: string, fileName?: string) => Promise<void>;

interface ProjectFileHost {
  busy(): boolean;
  loading(): boolean;
  standaloneViewer: boolean;
  load: Load;
  syncCommands(): void;
  notify(message: string, error?: boolean): void;
}

export class ProjectFiles {
  choosing = false;

  /** ファイル選択と外部からの読み込みを編集画面へ渡す。@param host 編集画面との接続 @returns なし */
  constructor(private readonly host: ProjectFileHost) {}

  /** Finderから指定されたファイルを編集用に開く。@param なし @returns 操作完了 */
  async openExternal(): Promise<void> {
    while (this.host.busy() || this.choosing || document.querySelector('dialog[open]')) {
      await new Promise<void>(/** 操作中は待機する。@param resolve 待機完了の通知 @returns なし */ (resolve) => setTimeout(resolve, 100));
    }
    this.choosing = true;
    this.host.syncCommands();
    try {
      const selected = await window.desktop!.takeExternalFile();
      if ('error' in selected) { this.host.notify(selected.error, true); return; }
      const bytes = decodeBinary(selected.content);
      await this.host.load(new Blob([bytes], { type: 'application/x-smepkg' }), false, selected.path, selected.name);
    } catch (error) {
      this.host.notify(error instanceof Error ? error.message : 'ファイルを開けませんでした。', true);
    } finally {
      this.choosing = false;
      this.host.syncCommands();
    }
  }

  /** OSメニューからネイティブ選択画面を開く。@param action 編集または閲覧専用で開く操作 @returns 完了 */
  async openNative(action: 'open' | 'open-readonly'): Promise<void> {
    if (this.host.busy() || this.choosing || this.host.standaloneViewer && action === 'open-readonly') return;
    this.choosing = true;
    this.host.syncCommands();
    try {
      const selected = await window.desktop!.chooseProjectFile();
      if (!selected) return;
      const bytes = decodeBinary(selected.content);
      await this.host.load(new Blob([bytes], { type: 'application/x-smepkg' }), this.host.standaloneViewer || action === 'open-readonly', selected.path, selected.name);
    } finally {
      this.choosing = false;
      this.host.syncCommands();
    }
  }

  /** ブラウザのファイル選択を読み込みへ渡す。@param event ファイル選択 @returns 操作完了 */
  async loadSelection(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement, file = input.files?.[0];
    if (!file || this.host.loading()) return;
    try { await this.host.load(file); } finally { input.value = ''; }
  }
}

/** IPCで受信したデータをバイト列へ変換する。@param value 受信データ @returns バイト列 */
export function decodeBinary(value: string | Uint8Array): Uint8Array<ArrayBuffer> {
  if (value instanceof Uint8Array) return value.buffer instanceof ArrayBuffer ? value as Uint8Array<ArrayBuffer> : new Uint8Array(value);
  const raw = atob(value), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** 対応する作品形式か確認して作品を開く。@param file 作品ファイル @returns 検証済みの作品 */
export async function readProject(file: Blob): Promise<WorkPackage> {
  const zip = await PackageZip.open(file);
  const manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await zip.read('manifest.json')));
  const format = readPackageFormat(manifest?.fileInfo?.format);
  if (format.formatVersion > 7) throw new Error(`対応していないデータフォーマット v${format.formatVersion}.${format.subsetVersion} です。対応する新しいStoryMapEditorへ更新してください。`);
  if (format.formatVersion !== 7 || format.subsetVersion !== 0) throw new Error(`対応していないデータフォーマット v${format.formatVersion}.${format.subsetVersion} です。v7.0の作品を開いてください。`);
  return WorkPackage.open(file);
}
