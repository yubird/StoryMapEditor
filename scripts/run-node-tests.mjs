import { spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';
import { matchesGlob } from 'node:path';
import { parseArgs } from 'node:util';

/** スイート・アプリ・レイヤーを選び、対象のNode.jsテストを実行する。@param args スイート名と任意のオプション @returns テストの終了コード */
function run(args) {
  const [suite, ...options] = args;
  if (suite !== 'UT' && suite !== 'ST') throw new Error('テスト種別に UT または ST を指定してください。');
  const { values: { layer, app } } = parseArgs({ args: options, options: { layer: { type: 'string' }, app: { type: 'string' } } });
  if (app !== undefined && app !== 'editor' && app !== 'converter') throw new Error('アプリは editor または converter を指定してください。');
  if (layer !== undefined && !/^L[1-6]$/.test(layer)) throw new Error(`レイヤー「${layer}」は無効です。L1〜L6を指定してください。`);

  const location = `tests/${suite}/${layer ?? 'L[1-6]'}`;
  const files = globSync(`${location}/**/*.test.ts`, { exclude: ['**/fixtures/**'] }).filter(
    /** レイヤー直下のconverterだけを変換専用とする。@param path リポジトリ相対パス @returns 実行対象か */
    path => app === undefined || matchesGlob(path, `${location}/converter/**`) === (app === 'converter')
  ).sort();
  if (!files.length) throw new Error(`${[suite, app, layer].filter(Boolean).join('/')} に実行できるNode.jsテストがありません。`);

  const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.signal) throw new Error(`テストがシグナル ${result.signal} で終了しました。`);
  return result.status ?? 1;
}

try {
  process.exitCode = run(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
