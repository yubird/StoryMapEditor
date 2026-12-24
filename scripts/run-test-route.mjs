/**
 * @file tests/routes の選定を検証し、独立した試験を実行環境ごとにまとめて起動する。
 * @see [実装中の試験範囲](../docs/test-and-specification.md#実装中の試験範囲)
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { list: { type: 'boolean' } } });
const [name] = positionals;
if (positionals.length !== 1 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new Error('試験の組み合わせ名を1つ指定してください。');
const definition = JSON.parse(readFileSync('tests/routes/' + name + '.json', 'utf8'));
if (!Array.isArray(definition.files) || !definition.files.length) throw new Error('実行対象がありません。');

/** 実ファイルの配置と拡張子から実行環境を決める。@param file testsからの相対パス @returns 実行環境 */
function suite(file) {
  if (typeof file !== 'string' || !/^(UT|ST)\/L[1-6]\/(?:[\w-]+\/)*[\w.-]+\.ts$/.test(file)
      || file.includes('/fixtures/') || !statSync('tests/' + file, { throwIfNoEntry: false })?.isFile())
    throw new Error('試験ファイルを確認してください。' + file);
  if (file.endsWith('.test.ts')) return file.startsWith('UT/') ? 'UT' : 'ST';
  if (file.startsWith('ST/')) {
    if (file.includes('/browser/') && file.endsWith('.spec.ts')) return 'ui';
    if (file.includes('/desktop/') && file.endsWith('.e2e.ts')) return 'desktop';
    if (file.includes('/mcp/') && file.endsWith('.e2e.ts')) return 'mcp';
  }
  throw new Error('実行環境を判断できません。' + file);
}

const groups = Map.groupBy(new Set(definition.files), suite);
console.log(definition.description);
for (const key of ['UT', 'ST', 'ui', 'desktop', 'mcp']) {
  const files = groups.get(key);
  if (!files) continue;
  console.log(key, ...files);
  if (values.list) continue;
  const node = key === 'UT' || key === 'ST';
  const paths = files.map(/** Playwrightはファイル名の末尾まで一致させる。@param file 相対パス @returns 実行引数 */
    file => node ? 'tests/' + file : '/tests/' + file.replaceAll('.', '\\.') + '$');
  const result = node ? spawnSync(process.execPath, ['--test', ...paths], { stdio: 'inherit' })
    : spawnSync('npm', ['run', 'test:' + key, '--', ...paths], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
