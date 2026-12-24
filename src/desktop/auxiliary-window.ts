import { screen, type BrowserWindow } from 'electron';
import { centeredHelpBounds, filterBounds, titleReachable } from './auxiliary-position.js';

export const auxiliaryTitleBarStyle = process.platform === 'darwin' ? 'hidden' : 'default';

/**
 * 操作できない位置のフィルターは作品側、ヘルプは最寄りの画面に戻す。
 * @param window 補助ウィンドウ
 * @param owner フィルターに対応する作品
 * @returns なし
 */
function recoverPosition(window: BrowserWindow, owner?: BrowserWindow): void {
  if (window.isDestroyed() || owner?.isDestroyed()) {
    return;
  }
  const current = window.getBounds();
  const areas = screen.getAllDisplays().map(
    /**
     * 画面の作業領域を読む。
     * @param display 画面
     * @returns 作業領域
     */
    display => display.workArea,
  );
  if (titleReachable(current, areas)) {
    return;
  }
  const bounds = owner?.getBounds();
  const area = screen.getDisplayMatching(bounds ?? current).workArea;
  window.setBounds(bounds ? filterBounds(bounds, area, current) : centeredHelpBounds(current, area));
}

/**
 * 画面構成の変更時だけ配置を点検し、通常のドラッグと前後関係はOSに任せる。
 * @param window 補助ウィンドウ
 * @param owner フィルターに対応する作品
 * @returns なし
 */
export function watchAuxiliaryPosition(window: BrowserWindow, owner?: BrowserWindow): void {
  const recover = recoverPosition.bind(null, window, owner);
  screen.on('display-removed', recover);
  screen.on('display-metrics-changed', recover);
  window.once(
    'closed',
    /**
     * 閉じた画面の監視を解除する。
     * @param なし
     * @returns なし
     */
    () => {
      screen.off('display-removed', recover);
      screen.off('display-metrics-changed', recover);
    },
  );
}

/**
 * メニューから既存の補助ウィンドウを呼び戻す。
 * @param window 補助ウィンドウ
 * @param owner フィルターに対応する作品
 * @returns なし
 */
export function showAuxiliaryWindow(window: BrowserWindow, owner?: BrowserWindow): void {
  if (window.isMinimized()) {
    window.restore();
  }
  recoverPosition(window, owner);
  window.show();
  window.focus();
}
