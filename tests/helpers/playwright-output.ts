import { existsSync, lstatSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import type { FullConfig } from '@playwright/test';

export const resultsRoot = resolve('test-results');
const comparisonName = /^\d{8}-(?:0[1-9]|[1-9]\d)$/;

/** Playwrightの自動消去より前に比較先を検証し、通常実行用の出力先を返す。
 * @param suite 実行スイート名
 * @returns スイート専用の通常出力先
 */
export function suiteOutput(suite: 'ui' | 'desktop' | 'mcp'): string {
  const args = process.argv.slice(2);
  let destination = resolve(resultsRoot, '.' + suite);
  for (const [index, arg] of args.entries()) {
    if (arg !== '--output' && !arg.startsWith('--output=')) continue;
    const path = arg === '--output' ? args[index + 1] : arg.slice('--output='.length);
    const name = basename(path || '');
    const date = name.slice(0, 4) + '-' + name.slice(4, 6) + '-' + name.slice(6, 8);
    const timestamp = Date.parse(date);
    if (path !== 'test-results/' + name || !comparisonName.test(name) ||
        !Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date)
      throw new Error('--output は前後比較用の test-results/YYYYMMDD-NN（01〜99）を指定してください。');
    destination = resolve(resultsRoot, name);
  }
  for (const dir of [resultsRoot, destination]) {
    if (lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink())
      throw new Error('テスト出力先にシンボリックリンクは指定できません。');
  }
  return resolve(resultsRoot, '.' + suite);
}

/** 通常のUI・デスクトップ実行時、直下の前回PNGだけを掃除する。
 * @param config Playwrightの実行設定
 * @returns なし
 */
export default function prepareEvidence(config: FullConfig): void {
  const output = config.projects[0].outputDir;
  if (comparisonName.test(basename(output)) || basename(output) === '.mcp' || !existsSync(resultsRoot)) return;
  for (const entry of readdirSync(resultsRoot, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.png')) unlinkSync(resolve(resultsRoot, entry.name));
  }
}

/** 実行中の比較先または通常の証跡ディレクトリにPNGの保存先を作る。
 * @param output Playwrightが解決したプロジェクト出力先
 * @param filename PNGファイル名
 * @returns 証跡PNGの絶対パス
 */
export function evidencePath(output: string, filename: string): string {
  const directory = comparisonName.test(basename(output)) ? output : resultsRoot;
  mkdirSync(directory, { recursive: true });
  return resolve(directory, filename);
}
