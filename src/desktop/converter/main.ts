/**
 * @file StoryMapConverterの起動、メニューとファイル操作を管理する。
 * @see [変換アプリの画面と操作制御](../../../docs/specs/L4/converter/converter.application.md)
 */
import { app, BrowserWindow, dialog, ipcMain, Menu, type IpcMainInvokeEvent } from 'electron';
import { basename, join } from 'node:path';
import { showAboutPanel } from '../about.js';
import { isHelpWindow, openHelpPage } from '../help.js';
import { snapshot, saveNew, recoverOutputs, type Source } from './files.js';

app.setName('StoryMapConverter');
app.setPath('userData', join(app.getPath('appData'), app.name));
const journal = join(app.getPath('userData'), 'pending-outputs');
const filters = [{ name: 'StoryMapEditor', extensions: ['smepkg'] }];
let win: BrowserWindow;
let source: Source | undefined;
let busy = false;

/**
 * 表示中の専用画面からの要求を一度だけ受ける。
 * @param event 呼び出し元
 * @param job 実行内容
 * @returns 処理結果
 */
async function exclusive<T>(event: IpcMainInvokeEvent, job: () => Promise<T>): Promise<T> {
  if (event.senderFrame !== win.webContents.mainFrame || busy) {
    throw new Error('操作を受け付けられません。');
  }
  busy = true;
  try {
    return await job();
  } finally {
    busy = false;
  }
}

/**
 * 作品を一件だけ選び、パスはメイン側に保持する。
 * @param なし
 * @returns 入力の表示名と内容、取消時はnull
 */
async function chooseInput() {
  const selected = await dialog.showOpenDialog(win, { filters, properties: ['openFile'] });
  if (selected.canceled) {
    return null;
  }
  const path = selected.filePaths[0];
  const { bytes, signature } = await snapshot(path);
  source = { path, signature };
  return { name: basename(path), bytes };
}

/**
 * 開く要求を処理する。
 * @param event 呼び出し元
 * @returns 選択結果
 */
function pick(event: IpcMainInvokeEvent) {
  return exclusive(event, chooseInput);
}

/**
 * 再検証後に保存先の選択から書き込みまでを一度の要求で行う。
 * @param event 呼び出し元
 * @param bytes 出力内容
 * @param scale 変換後の縮尺
 * @param version 出力形式
 * @param repaired 修復済みか
 * @returns 保存先、取消時はnull
 */
function save(event: IpcMainInvokeEvent, bytes: Uint8Array, scale: number, version: string, repaired: boolean) {
  return exclusive(
    event,
    /**
     * 新規ファイルの確定まで他の操作を受け付けない。
     * @param なし
     * @returns 保存先、取消時はnull
     */
    async () => {
      if (
        !source ||
        !(bytes instanceof Uint8Array) ||
        !bytes.length ||
        !Number.isSafeInteger(scale) ||
        !['12.0', '13.0', '13.1', '14.0', '14.1', '15.0', '15.1'].includes(version) ||
        typeof repaired !== 'boolean'
      ) {
        throw new Error('保存内容または出力設定が不正です。');
      }
      const defaultPath =
        source.path.replace(/\.smepkg$/i, '') +
        '-v' +
        version +
        '-' +
        scale +
        'km' +
        (repaired ? '-修復' : '') +
        '.smepkg';
      const selected = await dialog.showSaveDialog(win, { defaultPath, filters });
      if (selected.canceled) {
        return null;
      }
      await saveNew(source, selected.filePath, bytes, journal);
      return selected.filePath;
    },
  );
}

/**
 * 変換アプリの版と形式更新先を表示する。
 * @param なし
 * @returns なし
 */
function showAbout(): void {
  const icon = app.isPackaged
    ? join(process.resourcesPath, 'app-icon.png')
    : join(import.meta.dirname, '../../../src/assets/app-icon.png');
  void showAboutPanel(icon, '変換先フォーマット');
}

/**
 * 両アプリ共通の利用条件と第三者通知を開く。
 * @param なし
 * @returns なし
 */
function showLicenses(): void {
  openHelpPage('licenses.html');
}

/**
 * 変換画面を閉じたときにライセンス画面だけが残るのを防ぐ。
 * @param なし
 * @returns なし
 */
function closeLicenses(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (isHelpWindow(window.webContents.id)) {
      window.close();
    }
  }
}

/**
 * 専用ウィンドウと最小限のメニューを起動する。
 * @param なし
 * @returns 画面の読み込み完了
 */
async function start(): Promise<void> {
  await recoverOutputs(journal);
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          { id: 'about', label: app.name + 'について', click: showAbout },
          { id: 'help-licenses', label: 'ライセンス', click: showLicenses },
          { type: 'separator' },
          { role: 'hide', label: app.name + 'を隠す' },
          { role: 'quit', label: app.name + 'を終了' },
        ],
      },
      // 検証結果のコピーと、保存ダイアログでのファイル名編集に使う。
      {
        label: '編集',
        submenu: [
          { role: 'cut', label: 'カット' },
          { role: 'copy', label: 'コピー' },
          { role: 'paste', label: 'ペースト' },
          { role: 'selectAll', label: 'すべて選択' },
        ],
      },
      {
        label: 'ウィンドウ',
        submenu: [
          { role: 'minimize', label: '最小化' },
          { role: 'close', label: 'ウィンドウを閉じる' },
        ],
      },
    ]),
  );
  ipcMain.handle('converter:open', pick);
  ipcMain.handle('converter:save', save);
  win = new BrowserWindow({
    width: 820,
    height: 680,
    minWidth: 650,
    minHeight: 600,
    backgroundColor: '#202328',
    webPreferences: {
      preload: join(import.meta.dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(
    /**
     * 外部ウィンドウを拒否する。
     * @param なし
     * @returns 拒否
     */
    () => ({ action: 'deny' }),
  );
  win.webContents.on(
    'will-navigate',
    /**
     * 画面遷移を防ぐ。
     * @param event 遷移要求
     * @returns なし
     */
    event => event.preventDefault(),
  );
  win.on(
    'close',
    /**
     * 保存処理を保護する。
     * @param event 終了要求
     * @returns なし
     */
    event => {
      if (busy) {
        event.preventDefault();
      }
    },
  );
  win.on('closed', closeLicenses);
  await win.loadFile(join(import.meta.dirname, '../../dist/index.html'));
}
app.on(
  'window-all-closed',
  /**
   * 変換アプリを終了する。
   * @param なし
   * @returns なし
   */
  () => app.quit(),
);
void app.whenReady().then(start);
