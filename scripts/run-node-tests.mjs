import { spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';
import { parseArgs } from 'node:util';

/** スイートとレイヤーを選び、対象のNode.jsテストを実行する。@param args スイート名と任意のオプション @returns テストの終了コード */
function run(args) {
  const [suite, ...options] = args;
  if (suite !== 'UT' && suite !== 'ST') throw new Error('テスト種別に UT または ST を指定してください。');
  const { values: { layer } } = parseArgs({ args: options, options: { layer: { type: 'string' } } });
  if (layer !== undefined && !/^L[1-5]$/.test(layer)) throw new Error(`レイヤー「${layer}」は無効です。L1〜L5を指定してください。`);

  const location = `tests/${suite}/${layer ?? 'L[1-5]'}`;
  const files = globSync(`${location}/**/*.test.ts`, { exclude: ['**/fixtures/**'] }).sort();
  if (!files.length) throw new Error(`${suite}${layer ? ` の ${layer}` : ''} に実行できるNode.jsテストがありません。`);

  const types = suite === 'ST' ? '--experimental-transform-types' : '--experimental-strip-types';
  const result = spawnSync(process.execPath, [types, '--test', ...files], { stdio: 'inherit' });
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
