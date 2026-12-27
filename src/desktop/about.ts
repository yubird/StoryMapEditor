/**
 * @file 両アプリの版と保存・変換先の形式を表示する。
 * @see [本体のメニュー](../../docs/specs/L4/ui.application-menu.md)
 * @see [変換アプリのメニュー](../../docs/specs/L4/converter/converter.application.md)
 */
import { app, dialog } from 'electron';
import { readFile } from 'node:fs/promises';

/**
 * アプリ番号と実際の保存形式番号をOS標準のAbout画面へ表示する。
 * @param iconPath アプリアイコンのパス
 * @param formatLabel 形式番号の見出し
 * @returns 表示要求の完了
 */
export async function showAboutPanel(iconPath: string, formatLabel = 'データフォーマット'): Promise<void> {
  try {
    const { applicationVersion, dataFormat } = JSON.parse(
      await readFile(new URL('../dist/about.json', import.meta.url), 'utf8'),
    ) as {
      applicationVersion: string;
      dataFormat: { formatVersion: number; subsetVersion: number };
    };
    // 変換アプリの開発起動時はElectronにエントリーファイルを直接渡す。
    const version = app.isPackaged ? app.getVersion() : applicationVersion;
    app.setAboutPanelOptions({
      applicationName: app.name,
      applicationVersion: `${version}\n${formatLabel} v${dataFormat.formatVersion}.${dataFormat.subsetVersion}`,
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
