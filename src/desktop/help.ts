import { BrowserWindow, session } from 'electron';
import { fileURLToPath } from 'node:url';
import { auxiliaryTitleBarStyle, showAuxiliaryWindow, watchAuxiliaryPosition } from './auxiliary-window.js';

type HelpPage = 'index.html' | 'licenses.html';
const windows = new Map<HelpPage, BrowserWindow>();
const helpRoot = new URL('../dist/help/', import.meta.url);

/**
 * 指定したウィンドウがヘルプ表示用か調べる。
 * @param id WebContents ID
 * @returns ヘルプウィンドウか
 */
export function isHelpWindow(id: number): boolean {
  for (const window of windows.values()) {
    if (window.webContents.id === id) {
      return true;
    }
  }
  return false;
}

/**
 * 同梱ヘルプ内のURLだけか判定する。
 * @param value URL
 * @returns 同梱ヘルプ内か
 */
function isLocalHelp(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'file:' && url.host === '' && url.pathname.startsWith(helpRoot.pathname);
  } catch {
    return false;
  }
}

/**
 * 同梱ヘルプ以外への遷移を止める。
 * @param event 遷移イベント
 * @param url 遷移先
 * @returns なし
 */
function restrictNavigation(event: Electron.Event, url: string): void {
  if (!isLocalHelp(url)) {
    event.preventDefault();
  }
}

/**
 * 外部ウィンドウの作成を止める。
 * @param なし
 * @returns 拒否設定
 */
function rejectWindow(): { action: 'deny' } {
  return { action: 'deny' };
}

/**
 * 同梱ファイル以外の通信を止める。
 * @param details 通信先
 * @param callback 通信可否の通知
 * @returns なし
 */
function restrictRequest(
  details: Electron.OnBeforeRequestListenerDetails,
  callback: (response: Electron.CallbackResponse) => void,
): void {
  callback({ cancel: !isLocalHelp(details.url) });
}

/**
 * 操作ガイドまたはライセンスを開き、再選択時は既存画面を前面へ戻す。
 * @param page 同梱ページ
 * @param onFocus メニュー状態の更新処理
 * @param icon アプリアイコン
 * @returns なし
 */
export function openHelpPage(page: HelpPage, onFocus?: (id: number) => void, icon?: string): void {
  const target = new URL(page, helpRoot);
  const existing = windows.get(page);
  if (existing && !existing.isDestroyed()) {
    if (existing.webContents.getURL().split('#')[0] !== target.href) {
      void existing.loadFile(fileURLToPath(target));
    }
    showAuxiliaryWindow(existing);
    return;
  }
  const helpSession = session.fromPartition('help');
  helpSession.webRequest.onBeforeRequest(restrictRequest);
  const window = new BrowserWindow({
    titleBarStyle: auxiliaryTitleBarStyle,
    width: 1100,
    height: 820,
    minWidth: 640,
    minHeight: 480,
    fullscreenable: false,
    title: page === 'index.html' ? '操作ガイド — StoryMapEditor' : 'ライセンス',
    icon,
    backgroundColor: '#ffffff',
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, session: helpSession },
  });
  watchAuxiliaryPosition(window);
  windows.set(page, window);
  /**
   * フォーカス時に編集操作の無効状態を反映する。
   * @param なし
   * @returns なし
   */
  function focused(): void {
    onFocus?.(window.webContents.id);
  }
  /**
   * 閉じたヘルプの参照を解放する。
   * @param なし
   * @returns なし
   */
  function closed(): void {
    windows.delete(page);
  }
  window.on('focus', focused);
  window.on('closed', closed);
  window.webContents.setWindowOpenHandler(rejectWindow);
  window.webContents.on('will-navigate', restrictNavigation);
  window.webContents.on('will-redirect', restrictNavigation);
  void window.loadFile(fileURLToPath(target));
}
