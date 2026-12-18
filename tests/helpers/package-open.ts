import { type Page } from '@playwright/test';
import { PackageZip } from '../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../src/features/persistence/work-package.ts';
import { encodeFixture } from './package-codec.ts';
import { enterRegionFromWorld } from './canvas.ts';
import type { MapDocument } from '../../src/models/map.ts';

export interface SaveState { outcome: 'save' | 'cancel' | 'fail'; contents: Uint8Array[]; pause?: boolean; release?: () => void }

declare global { interface Window { packageSaveState?: SaveState; releasePackageRead?: () => void } }

/** 保存の成功・取消・失敗を画面から再現する。@param なし @returns なし */
export function installSaveStub(): void {
  window.packageSaveState = { outcome: 'save', contents: [] };
  /** 保存内容を保持し、指定された結果を返す。@param content 内容 @param filename 保存名 @param format 形式 @returns 保存結果 */
  async function saveFile(content: string | Uint8Array, filename: string, format: string): Promise<boolean> {
    void filename; if (format !== 'smepkg' || !(content instanceof Uint8Array)) throw new Error('作品パッケージのバイト列が必要です。');
    const state = window.packageSaveState!;
    if (state.pause) await new Promise<void>(/** IPCの応答をテストから制御する。@param resolve 保存再開 @returns なし */ resolve => { state.release = resolve; });
    if (state.outcome === 'fail') throw new Error('テスト用の保存失敗');
    if (state.outcome === 'cancel') return false; state.contents.push(content); return true;
  }
  /** ファイル選択の通知を受ける。@param なし @returns 完了 */
  async function setProjectFile(): Promise<boolean> { return false; }
  /** 閲覧状態の通知を受ける。@param なし @returns 完了 */
  async function setReadOnly(): Promise<void> {}
  /** ファイル選択のスタブ。@param なし @returns 取消 */
  async function chooseProjectFile(): Promise<null> { return null; }
  /** パス確定のスタブ。@param なし @returns 直前の保存内容を使わない */
  async function acceptProjectPath(): Promise<boolean> { return false; }
  /** 閲覧ファイルを持たないスタブでは再読み込みを拒否する。@param なし @returns 失敗 */
  async function reloadProjectFile(): Promise<never> { throw new Error('再読み込み元がありません。'); }
  /** 状態通知を受ける。@param なし @returns なし */
  function setCommandState(): void {}
  /** メニュー通知を受ける。@param なし @returns なし */
  function onAction(): void {}
  /** Finder通知を受けるスタブ。@param なし @returns なし */
  function onExternalOpen(): void {}
  /** Finderのファイルを持たないスタブ。@param なし @returns エラー */
  async function takeExternalFile(): Promise<{error:string}> { return {error:'ファイルがありません。'}; }
  window.desktop = { saveFile, setProjectFile, setReadOnly, chooseProjectFile, acceptProjectPath, reloadProjectFile, setCommandState, onAction, onExternalOpen, takeExternalFile };
}

/** 試験用作品パッケージを開き、保存結果の制御と地域画面への遷移を準備する。@param page 画面 @param doc 地域文書 @param enter 地域まで入るか @returns 完了 */
export async function openPackage(page: Page, doc: MapDocument, enter = true): Promise<void> {
  const bytes = await encodeFixture(JSON.stringify(doc));
  await page.goto('/'); await page.evaluate(installSaveStub);
  await page.locator('#file').setInputFiles({ name: 'test.smepkg', mimeType: 'application/x-smepkg', buffer: bytes });
  if (enter) await enterRegionFromWorld(page);
}

/** v6.0作品パッケージ内の全エントリを展開して編集用に返す。@param bytes 作品パッケージバイト列 @returns パスとバイト列の対応、地域ID、間取りID */
export async function unpackWorkEntries(bytes: Uint8Array<ArrayBuffer>): Promise<{ entries: Map<string, Uint8Array<ArrayBuffer>>; regionId: string; floorplanIds: string[] }> {
  const blob = new Blob([bytes]), zip = await PackageZip.open(blob), work = await WorkPackage.open(blob);
  const regionId = work.regions[0].id, floorplanIds = [...(work.floorplans.get(regionId) ?? [])];
  const entries = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const path of zip.names()) entries.set(path, new Uint8Array(await zip.read(path)));
  return { entries, regionId, floorplanIds };
}
