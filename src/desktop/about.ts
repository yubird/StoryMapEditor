import { app, dialog } from 'electron';
import { readFile } from 'node:fs/promises';

/**
 * アプリ番号と実際の保存形式番号をOS標準のAbout画面へ表示する。
 * @param iconPath アプリアイコンのパス
 * @returns 表示要求の完了
 */
export async function showAboutPanel(iconPath: string): Promise<void> {
  try {
    const { dataFormat } = JSON.parse(await readFile(new URL('../dist/about.json', import.meta.url), 'utf8')) as {
      dataFormat: { formatVersion: number; subsetVersion: number };
    };
    app.setAboutPanelOptions({
      applicationName: 'StoryMapEditor',
      applicationVersion: `${app.getVersion()}\nデータフォーマット v${dataFormat.formatVersion}.${dataFormat.subsetVersion}`,
      version: '',
      iconPath,
      credits: '',
    });
    app.showAboutPanel();
  } catch {
    dialog.showErrorBox(
      'バージョン情報を表示できません',
      'アプリのバージョン情報を読み込めませんでした。アプリを入れ直してから、もう一度お試しください。',
    );
  }
}
