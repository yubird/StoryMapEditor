import { _electron } from '@playwright/test';

/** 選択・取消を差し替えた後に保存ダイアログの呼び出しを記録する。@param electron Electron API @returns 提示した保存先の履歴 */
export function recordSaveDialogs({ dialog }: typeof import('electron')): string[] {
  const paths: string[] = [];
  dialog.showSaveDialog = new Proxy(dialog.showSaveDialog, {
    /** 呼び出しごとに既定名を記録し、テスト用の応答を返す。@param show 元の処理 @param receiver 呼び出し先 @param args 引数 @returns 選択結果 */
    apply(show, receiver, args) {
      paths.push(args.at(-1).defaultPath);
      return Reflect.apply(show, receiver, args);
    },
  });
  return paths;
}

/** 開発用Node.jsの環境指定を除き、独立した変換アプリを起動する。@param なし @returns 起動したアプリ */
export function launchConverter() {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  return _electron.launch({ executablePath: 'release/StoryMapConverter-darwin-arm64/StoryMapConverter.app/Contents/MacOS/StoryMapConverter', env });
}
