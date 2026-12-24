/**
 * @file アプリのTypeScriptを解析し、コーディング規約の違反を全件または比較元からの増分で報告する。
 * @see [コーディング規約](../docs/coding-standards.md#書式の検査)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseSync } from 'rolldown/utils';

/** 引数名を型注釈、初期値、コンストラクタの修飾子から分ける。@param param 引数 @returns 名前。分割代入は未定義 */
function parameterName(param) {
  if (param.type === 'TSParameterProperty') return parameterName(param.parameter);
  if (param.type === 'RestElement') return parameterName(param.argument);
  if (param.type === 'AssignmentPattern') return parameterName(param.left);
  return param.name;
}

/** 実装のある関数と文を検査する。@param file ファイル名 @param source コード @returns 行番号、規則、該当行の一覧 */
function check(file, source) {
  const { program, comments, errors } = parseSync(file, source);
  if (errors.length) throw new Error(file + ' ' + errors[0].message);
  const lines = source.split('\n');
  const starts = [0];
  for (const text of lines) starts.push(starts.at(-1) + text.length + 1);
  const findings = [];
  const docs = new Map();
  let code = '';
  let offset = 0;
  // コメントの後の最初のトークンに結び付け、文字列内のコメント風の記述は扱わない。
  for (const comment of comments) {
    // 引数の前後にあるコメント中の括弧やカンマを区切りと誤認しない。
    code += source.slice(offset, comment.start) + ' '.repeat(comment.end - comment.start);
    offset = comment.end;
    if (comment.type !== 'Block' || !comment.value.startsWith('*') || /@file\b/.test(comment.value)) continue;
    let pos = comment.end;
    while (pos < source.length && /\s/.test(source[pos])) pos++;
    docs.set(pos, comment);
  }
  code += source.slice(offset);

  /** 文字位置に対応する0始まりの行を探す。@param pos 文字位置 @returns 行の添字 */
  function line(pos) {
    let low = 0, high = lines.length;
    while (low + 1 < high) {
      const mid = (low + high) >>> 1;
      if (starts[mid] <= pos) low = mid;
      else high = mid;
    }
    return low;
  }

  /** 行が移動しても比較できる形で記録する。@param pos 該当位置 @param rule 違反内容 @returns なし */
  function report(pos, rule) {
    const index = line(pos);
    findings.push({ line: index + 1, column: pos - starts[index] + 1, rule, key: rule + '\n' + lines[index].trimEnd() });
  }

  /** コメントの改行と引数の対応を調べる。@param node 関数 @param start 宣言開始位置 @returns なし */
  function checkDoc(node, start) {
    const doc = docs.get(node.start) ?? docs.get(start);
    if (!doc) return report(start, '関数のJSDocがない');
    const body = doc.value.slice(1).replace(/^[ \t]*\*[ \t]?/gm, '').trim();
    const tags = [...body.matchAll(/@(param|returns)\b([^@\n]*)/g)];
    if (lines[line(doc.start)].trim() !== '/**' || lines[line(doc.end - 1)].trim() !== '*/' ||
        /[^\s][ \t]*@(?:param|returns)\b/.test(body)) {
      report(doc.start, 'JSDocの開始・概要・各タグ・終了を別の行にする');
    }
    if (!body || body.startsWith('@')) report(doc.start, '関数の概要がない');
    const params = [];
    let returns = false;
    for (const [, tag, value] of tags) {
      if (tag === 'returns') returns = !!value.trim();
      else params.push(value.trim());
    }
    if (!returns) report(doc.start, '@returnsの説明がない');
    if (!node.params.length) {
      if ((!params.length && !/引数(?:は|が)?(?:なし|ない|ありません)/.test(body)) || params.length > 1 || params[0] === '') {
        report(doc.start, '引数がない旨を記載する');
      }
      return;
    }
    // 分割代入に任意の説明名が付く場合は、名前の一致を要求しない。
    if (params.length !== node.params.length || node.params.some(
      /** 名前と説明を照合する。@param param 引数 @param index 定義順 @returns 不一致か */
      (param, index) => {
        const name = parameterName(param);
        const [label, ...description] = params[index].split(/\s+/);
        return !label || !description.length || (name && label !== name);
      }
    )) report(doc.start, '@paramの数・定義順・説明を確認する');
  }

  /** 指定行の先頭の空白を取得する。@param index 行の添字 @returns 字下げ */
  function indent(index) {
    return lines[index].match(/^[ \t]*/)[0];
  }

  /** 複数行に折り返した引数の配置を調べる。@param node 関数 @returns なし */
  function checkParams(node) {
    const args = node.params;
    if (!args.length) return;
    const open = code.lastIndexOf('(', args[0].start - 1);
    const close = code.indexOf(')', args.at(-1).end);
    if (open < node.start || close > (node.returnType?.start ?? node.body.start) || close < 0 || line(open) === line(close)) return;
    let previous = open;
    for (const arg of args) {
      if (line(previous) === line(arg.start)) report(arg.start, '折り返した引数は1行1引数にする');
      else if (indent(line(arg.start)) !== indent(line(open)) + '  ') report(arg.start, '引数を半角スペース2つで字下げする');
      previous = arg.end - 1;
    }
    if (line(previous) === line(close)) report(close, '引数の閉じ括弧の前で改行する');
    if (args.at(-1).type !== 'RestElement' && !code.slice(previous + 1, close).includes(',')) {
      report(previous, '折り返した最後の引数にカンマを付ける');
    }
  }

  /** ブロックの改行と宣言からの字下げを確認する。@param block 本体 @param kind 種別 @param start 宣言の先頭 @returns なし */
  function checkBlock(block, kind, start) {
    const first = block.body[0]?.start ?? block.end - 1;
    const last = block.body.at(-1)?.end ?? block.start + 1;
    if (line(block.start) === line(first) || line(last - 1) === line(block.end - 1)) {
      report(block.start, kind + 'の本体を改行する');
    }
    const expected = indent(line(start)) + '  ';
    for (const statement of block.body) {
      const index = line(statement.start);
      if (statement.start === starts[index] + indent(index).length && indent(index) !== expected) {
        report(statement.start, kind + 'の本体を半角スペース2つで字下げする');
      }
    }
  }

  /** 入れ子を含め宣言と文を走査する。@param node 構文要素 @param start コメントが付く宣言位置 @returns なし */
  function visit(node, start = node.start) {
    if (['FunctionDeclaration', 'ArrowFunctionExpression', 'FunctionExpression'].includes(node.type) && node.body) {
      checkDoc(node, start);
      checkParams(node);
      if (node.body.type === 'BlockStatement') checkBlock(node.body, '関数', node.start);
    }
    if (node.type === 'IfStatement') {
      if (node.consequent.type !== 'BlockStatement') report(node.start, 'ifの本体を波括弧で囲む');
      else checkBlock(node.consequent, 'if', node.start);
      if (node.alternate?.type === 'BlockStatement') checkBlock(node.alternate, 'else', node.start);
      else if (node.alternate && node.alternate.type !== 'IfStatement') report(node.alternate.start, 'elseの本体を波括弧で囲む');
    }
    if (node.type === 'VariableDeclaration' && node.declarations.length > 1) report(node.start, '変数を1つずつ宣言する');
    const statements = node.type === 'SwitchCase' ? node.consequent : node.body;
    if (['Program', 'BlockStatement', 'SwitchCase', 'StaticBlock'].includes(node.type)) {
      for (let i = 1; i < statements.length; i++) {
        if (line(statements[i - 1].end - 1) === line(statements[i].start)) report(statements[i].start, '文ごとに改行する');
      }
    }
    for (const [key, value] of Object.entries(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (child?.type) visit(child, key === 'declarations' && value.length === 1 ? start : child.start);
      } else if (value?.type) {
        // export、変数、プロパティ、メソッドでは関数の手前の宣言にJSDocが付く。
        const wrap = key === 'declaration' || key === 'init' || key === 'value' ||
          (key === 'right' && node.type === 'AssignmentExpression') || (key === 'argument' && node.type === 'ReturnStatement');
        visit(value, wrap ? start : value.start);
      }
    }
  }

  visit(program);
  return findings;
}

/** Gitから対象ファイルと比較元を読む。@param args Git引数 @returns 標準出力 */
function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
}

/** 比較元で見つかった同じ行・規則を出現回数分だけ除く。@param current 現在 @param before 比較元 @returns 追加分 */
function added(current, before) {
  const counts = new Map();
  for (const { key } of before) counts.set(key, (counts.get(key) ?? 0) + 1);
  return current.filter(/** 同じ記述を一度ずつ対応させる。@param item 現在の指摘 @returns 新たな指摘か */ item => {
    const count = counts.get(item.key) ?? 0;
    if (!count) return true;
    counts.set(item.key, count - 1);
    return false;
  });
}

/** 全体、指定ファイル、または作業差分を検査する。@param なし @returns 違反ありなら1、なしなら0 */
function run() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    all: { type: 'boolean' }, base: { type: 'string' }, details: { type: 'boolean' },
  } });
  if (values.all && values.base !== undefined) throw new Error('--all と --base は併用できません。');
  const full = values.all || (positionals.length && values.base === undefined);
  const paths = new Set();
  for (const file of git('ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'src').split('\0')) {
    if (!/\.[cm]?tsx?$/.test(file) || /\.(?:d|spec|test|e2e)\.[cm]?tsx?$/.test(file)) continue;
    if (!/\/(?:tests|__tests__|scripts)\//.test(file) && existsSync(file)) paths.add(file);
  }
  for (const file of positionals) if (!paths.has(file)) throw new Error('対象外のパス ' + file);
  const base = full ? null : git('rev-parse', '--verify', '--end-of-options', (values.base ?? 'HEAD') + '^{commit}').trim();
  const changed = base && new Set(git('diff', '--name-only', '-z', '--no-renames', base, '--', 'src').split('\0'));
  const old = base && new Set(git('ls-tree', '-rz', '--name-only', base, '--', 'src').split('\0'));
  const totals = new Map();
  let count = 0, files = 0;
  for (const file of positionals.length ? new Set(positionals) : paths) {
    if (base && old.has(file) && !changed.has(file)) continue;
    files++;
    let hits = check(file, readFileSync(file, 'utf8'));
    if (base && old.has(file)) hits = added(hits, check(file, git('show', base + ':' + file)));
    for (const hit of hits) {
      totals.set(hit.rule, (totals.get(hit.rule) ?? 0) + 1);
      count++;
      if (count <= 20 || values.details) console.log(file + ':' + hit.line + ':' + hit.column, hit.rule);
    }
  }
  if (!values.details && count > 20) console.log('先頭20件を表示。全件の表示には --details を指定してください。');
  for (const [rule, total] of totals) console.log(total, rule);
  console.log(full ? '全件' : '差分', files, 'ファイル、指摘', count, '件');
  return count ? 1 : 0;
}

try {
  process.exitCode = run();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
