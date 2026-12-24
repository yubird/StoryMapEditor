/**
 * @file 保存・作業領域への依存候補を処理ごとに比較する。警告の採否は呼出経路をたどって判断する。
 * @see [レイヤーと配置](../docs/test-and-specification.md#レイヤーと配置)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseSync } from 'rolldown/utils';

/** Gitの追跡対象と比較元を読み取る。@param args Git引数 @returns 標準出力 */
function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
}

/** ファイル内の候補を行番号に依存しない単位で集める。@param file パス @param source 本文 @returns 候補と行番号 */
function collect(file, source) {
  const { program, comments, errors } = parseSync(file, source);
  if (errors.length) throw new Error(file + ' ' + errors[0].message);
  const hits = new Map();
  const reportedReceivers = new WeakSet();
  /** 同じ処理内でも参照回数が増えたら区別する。@param start 位置 @param scope 呼出元 @param kind 分類 @param name 対象 @returns なし */
  function record(start, scope, kind, name) {
    const key = [scope || 'ファイル', kind, name].join(' ');
    if (!hits.has(key)) hits.set(key, []);
    hits.get(key).push(source.slice(0, start).split('\n').length);
  }
  /** 参照先と呼出元を抽出する。@param node 構文要素 @param scope 処理名 @returns なし */
  function visit(node, scope) {
    if (!node?.type) return;
    if (['ClassDeclaration', 'FunctionDeclaration', 'MethodDefinition', 'VariableDeclarator'].includes(node.type)) {
      const name = node.key?.name ?? node.id?.name;
      if (name) scope = scope ? scope + '.' + name : name;
    }
    if (node.type === 'ImportDeclaration' && /(?:persistence\/|desktop\/(?:workspace|project-save))/.test(node.source.value)) {
      const types = node.importKind === 'type' || (node.specifiers.length &&
        node.specifiers.every(/** 型だけか調べる。@param item 参照 @returns 型の指定 */ item => item.importKind === 'type'));
      record(node.start, scope, types ? '型' : 'import', node.source.value);
    }
    if (node.type === 'MemberExpression' && !reportedReceivers.has(node) && /^(workspace|preparedFloorplans|draftRegion|readFloorplan|loadRegion|regionStore|saveFile|openFile)$/.test(node.property.name)) {
      record(node.start, scope, '参照', source.slice(node.start, node.end));
    }
    if (node.type === 'CallExpression') {
      const call = source.slice(node.callee.start, node.callee.end);
      // DOMのレイアウト用workspaceとは区別する。直接呼んだ場合は参照元と呼出先を二重に数えない。
      if (/\bworkspace[?!]?\.(?:create|read|write|stage|readPrepared|writePrepared|discard|release|releaseOwner|close|sweep)$/.test(call)) {
        if (node.callee.type === 'MemberExpression') reportedReceivers.add(node.callee.object);
        record(node.start, scope, '呼出', call);
      } else if (/(?:\bdrafts[?!]?\.stage|\bWorkPackage\.open|\bloadPackageFloorplan|\.(?:floorplan|encodeRegion|encodeWorld))$/.test(call)) {
        record(node.start, scope, '呼出', call);
      }
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) { for (const child of value) visit(child, scope); }
      else if (value?.type) visit(value, scope);
    }
  }
  visit(program, '');
  for (const comment of comments) {
    for (const tag of comment.value.matchAll(/@(todo|allowDependency)\b[^\n]*/g)) {
      record(comment.start + 2 + tag.index, '', '要照合', tag[0].trim());
    }
  }
  return hits;
}

const { values, positionals } = parseArgs({ options: { base: { type: 'string', default: 'HEAD' } }, allowPositionals: true });
const base = git('rev-parse', '--verify', '--end-of-options', values.base + '^{commit}').trim();
const old = new Set(git('ls-tree', '-rz', '--name-only', base, '--', 'src').split('\0'));
const changed = new Set(git('diff', '--name-only', '-z', base, '--', 'src').split('\0'));
const paths = new Set([...old, ...git('ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'src').split('\0')]);
for (const file of positionals) if (!paths.has(file)) throw new Error('対象外のパス ' + file);
for (const file of positionals.length ? positionals : paths) {
  if (!/\.[cm]?tsx?$/.test(file)) continue;
  const source = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const current = collect(file, source);
  // 変更がないファイルは比較元の再解析を省く。
  const before = !old.has(file) ? '' : changed.has(file) ? git('show', base + ':' + file) : source;
  const previous = before === source ? current : collect(file, before);
  for (const key of new Set([...current.keys(), ...previous.keys()])) {
    const now = current.get(key) ?? [], then = previous.get(key) ?? [];
    for (let i = 0; i < Math.max(now.length, then.length); i++) {
      const state = !now[i] ? '解消' : !then[i] ? '追加' : '既存';
      console.log(state, file + ':' + (now[i] ?? then[i]), key);
    }
  }
}
