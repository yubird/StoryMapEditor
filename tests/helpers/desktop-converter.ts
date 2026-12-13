import { _electron } from '@playwright/test';

/** 開発用Node.jsの環境指定を除き、独立した変換アプリを起動する。@param なし @returns 起動したアプリ */
export function launchConverter() {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  return _electron.launch({ executablePath: 'release/StoryMapConverter-darwin-arm64/StoryMapConverter.app/Contents/MacOS/StoryMapConverter', env });
}
