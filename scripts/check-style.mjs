/**
 * @file アプリのTypeScriptをBiomeと関数コメントの規約に沿って検査・整形する。
 * @see [コーディング規約](../docs/coding-standards.md#書式の検査)
 */
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { matchesGlob } from 'node:path';
import { fileURLToPath } from 'node:url';
import { diff, parseArgs } from 'node:util';
import { parseSync } from 'rolldown/utils';

/** 引数名を型注釈、初期値、コンストラクタの修飾子から分ける。@param param 引数 @returns 名前。分割代入は未定義 */
function parameterName(param) {
  if (param.type === 'TSParameterProperty') return parameterName(param.parameter);
  if (param.type === 'RestElement') return parameterName(param.argument);
  if (param.type === 'AssignmentPattern') return parameterName(param.left);
  return param.name;
}

/** 関数コメントを検査する。@param file ファイル名 @param source コード @param edits 改行候補の記録先 @param bindings 関数ごとのコメント記録先 @returns 指摘一覧 */
function checkDocs(file, source, edits, bindings) {
  const { program, comments, errors } = parseSync(file, source);
  if (errors.length) throw new Error(file + ' ' + errors[0].message);
  const lines = source.split('\n');
  const starts = [0];
  for (const text of lines) starts.push(starts.at(-1) + text.length + 1);
  const findings = [];
  const docs = new Map();
  // コメントの後の最初のトークンに結び付け、文字列内のコメント風の記述は扱わない。
  for (const comment of comments) {
    if (comment.type !== 'Block' || !comment.value.startsWith('*') || /@file\b/.test(comment.value)) continue;
    let pos = comment.end;
    while (pos < source.length && /\s/.test(source[pos])) pos++;
    docs.set(pos, comment);
  }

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
    // 関数の出現順で照合し、件数が変わらないコメントの移動も検出する。
    bindings?.push(doc?.value.slice(1).replace(/^[ \t]*\*[ \t]?/gm, '').replace(/\s/g, '') ?? null);
    if (!doc) return report(start, '関数のJSDocがない');
    const body = doc.value.slice(1).replace(/^[ \t]*\*[ \t]?/gm, '').trim();
    const tags = [...body.matchAll(/@(param|returns)\b([^@\n]*)/g)];
    // 条件演算子内のコールバックでは、Biomeが「? /**」を同じ行に置く。
    if (!/^\*[ \t]*\r?\n/.test(doc.value) || lines[line(doc.end - 1)].trim() !== '*/' ||
        /[^\s][ \t]*@(?:param|returns)\b/.test(body)) {
      report(doc.start, 'JSDocの開始・概要・各タグ・終了を別の行にする');
      // 既存の説明とタグをそのまま残す。コード例の改行は手で確認する。
      if (edits && !/@example\b|```/.test(body)) {
        const parts = body.split(/\s*(?=@(?:param|returns|throws)\b)|\r?\n/);
        const prefix = source.slice(starts[line(doc.start)], doc.start).trim() ? '\n' : '';
        const suffix = source.slice(doc.end, starts[line(doc.end) + 1]).trim() ? '\n' : '';
        edits.push({ start: doc.start, end: doc.end, text: prefix + '/**\n * ' + parts.join('\n * ') + '\n */' + suffix });
      }
    } else if (edits && source.slice(starts[line(doc.start)], doc.start).trimEnd().endsWith(',')) {
      // 引数の区切り直後のJSDocは改行を補わないと、再整形で前の引数へ移ることがある。
      edits.push({ start: doc.start, end: doc.start, text: '\n' });
    }
    if (!body || body.startsWith('@')) report(doc.start, '関数の概要がない');
    const params = [];
    let returns = false;
    for (const [, tag, value] of tags) {
      if (tag === 'returns') returns = !!value.trim();
      else params.push(value.trim());
    }
    if (!returns) report(doc.start, '@returnsの説明がない');
    // 先頭のthisは関数内のthisの型を指定するため、呼び出し時の引数には数えない。
    const args = node.params[0]?.name === 'this' ? node.params.slice(1) : node.params;
    if (!args.length) {
      if ((!params.length && !/引数(?:は|が)?(?:なし|ない|ありません)/.test(body)) || params.length > 1 || params[0] === '') {
        report(doc.start, '引数がない旨を記載する');
      }
      return;
    }
    // 分割代入に任意の説明名が付く場合は、名前の一致を要求しない。
    if (params.length !== args.length || args.some(
      /** 名前と説明を照合する。@param param 引数 @param index 定義順 @returns 不一致か */
      (param, index) => {
        const name = parameterName(param);
        const [label, ...description] = params[index].split(/\s+/);
        return !label || !description.length || (name && label !== name);
      }
    )) report(doc.start, '@paramの数・定義順・説明を確認する');
  }

  /** 入れ子を含め宣言と文を走査する。@param node 構文要素 @param start コメントが付く宣言位置 @returns なし */
  function visit(node, start = node.start) {
    if (['FunctionDeclaration', 'ArrowFunctionExpression', 'FunctionExpression'].includes(node.type) && node.body) {
      checkDoc(node, start);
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

const cli = fileURLToPath(import.meta.resolve('@biomejs/biome/bin/biome'));
const { files: { includes } } = JSON.parse(readFileSync(new URL('../biome.json', import.meta.url), 'utf8'));

/** Biomeと同じ対象をGitの一覧から選ぶ。@param file 相対パス @returns 検査対象か */
function included(file) {
  let include = false;
  for (const pattern of includes) {
    if (matchesGlob(file, pattern.replace(/^!/, ''))) include = !pattern.startsWith('!');
  }
  return include && lstatSync(file, { throwIfNoEntry: false })?.isFile();
}

/** 標準入力のコピーだけを整形する。@param file 相対パス @param source 入力 @param unsafe 規則の修正も試すか @returns 整形結果 */
function transform(file, source, unsafe) {
  const args = unsafe ? ['check', '--unsafe'] : ['format'];
  return execFileSync(process.execPath, [cli, ...args, '--write', '--stdin-file-path', file], {
    input: source, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  });
}

/** 整形後に置き換わる行を比較する。@param file 相対パス @param source 入力 @returns コメントとBiomeの指摘 */
function inspectChanges(file, source) {
  const hits = checkDocs(file, source);
  const formatted = transform(file, source, true);
  const lines = source.split('\n');
  let index = 0;
  for (const [kind, text] of diff(lines, formatted.split('\n'))) {
    if (kind === 1) hits.push({ line: index + 1, column: 1, rule: 'Biome', key: 'Biome\n' + text });
    if (kind !== -1) index++;
  }
  if (formatted !== source && !hits.some(/** 置換行があるか調べる。@param hit 指摘 @returns Biomeの指摘か */ hit => hit.rule === 'Biome')) {
    hits.push({ line: 1, column: 1, rule: 'Biome', key: 'Biome\n追加行' });
  }
  return hits;
}

/** ファイル全体の検査ではBiomeが返す規則名と位置を使う。@param paths 対象一覧 @returns ファイル別の指摘 */
function inspectFiles(paths) {
  const results = new Map();
  if (!paths.length) return results;
  let output;
  try {
    output = execFileSync(process.execPath, [cli, 'check', '--reporter=json', '--max-diagnostics=none', ...paths],
      { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    if (error.status !== 1 || !error.stdout) throw error;
    output = error.stdout;
  }
  const { diagnostics, summary } = JSON.parse(output);
  if (summary.skipped || summary.diagnosticsNotPrinted || summary.unchanged !== paths.length) throw new Error('Biomeの検査対象を確認してください。');
  for (const { category, location, message } of diagnostics) {
    if (category !== 'format' && !category.startsWith('lint/')) throw new Error(location.path + ' ' + message);
    if (!results.has(location.path)) results.set(location.path, []);
    results.get(location.path).push({ ...location.start, rule: category });
  }
  return results;
}

/** コメントの位置変更による改行の副作用を検出する。@param file パス @param source コード @returns 位置を除いた構文木 */
function syntax(file, source) {
  const { program, errors } = parseSync(file, source);
  if (errors.length) throw new Error(file + ' ' + errors[0].message);
  return JSON.stringify(program, /** 位置情報を除外する。@param key キー @param value 値 @returns 比較値 */
    (key, value) => key === 'start' || key === 'end' ? undefined : typeof value === 'bigint' ? String(value) : value);
}

/** JSDocを分けてからBiomeを適用し、コメントの対応が崩れたら止める。@param file パス @param source コード @param unsafe 規則の修正も含めるか @returns 整形結果 */
function format(file, source, unsafe) {
  const edits = [];
  const before = [], after = [];
  checkDocs(file, source, edits, before);
  let input = source;
  for (const { start, end, text } of edits.reverse()) input = input.slice(0, start) + text + input.slice(end);
  if (edits.length && syntax(file, source) !== syntax(file, input)) throw new Error(file + ' コメントの改行で構文が変わりました。');
  const output = transform(file, input, unsafe);
  checkDocs(file, output, undefined, after);
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error(file + ' 整形で関数とコメントの対応が変わりました。');
  return output;
}

/** 対象を選択し検査または整形する。@param なし @returns 指摘ありなら1、なしなら0 */
function run() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    all: { type: 'boolean' }, base: { type: 'string' }, details: { type: 'boolean' },
    write: { type: 'boolean' }, unsafe: { type: 'boolean' },
  } });
  if (values.all && values.base !== undefined) throw new Error('--all と --base は併用できません。');
  if (values.unsafe && !values.write) throw new Error('--unsafe は整形時のみ指定できます。');
  const full = values.all || (positionals.length && values.base === undefined);
  const paths = new Set(git('ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'src').split('\0').filter(included));
  for (const file of positionals) if (!paths.has(file)) throw new Error('対象外のパス ' + file);
  const base = full ? null : git('rev-parse', '--verify', '--end-of-options', (values.base ?? 'HEAD') + '^{commit}').trim();
  const changed = base && new Set(git('diff', '--name-only', '-z', '--no-renames', base, '--', 'src').split('\0'));
  const old = base && new Set(git('ls-tree', '-rz', '--name-only', base, '--', 'src').split('\0'));
  const selected = [];
  for (const file of positionals.length ? new Set(positionals) : paths) {
    if (!base || !old.has(file) || changed.has(file)) selected.push(file);
  }
  if (values.write) {
    const updates = new Map();
    for (const file of selected) {
      const source = readFileSync(file, 'utf8');
      const result = format(file, source, values.unsafe);
      if (result !== source) updates.set(file, { source, result });
    }
    for (const [file, { source, result }] of updates) {
      if (readFileSync(file, 'utf8') !== source) throw new Error(file + ' 整形中にファイルが変更されました。');
      writeFileSync(file, result);
    }
    console.log('整形対象', selected.length, 'ファイル、変更', updates.size, 'ファイル');
    return 0;
  }
  const diagnostics = full && inspectFiles(selected);
  const totals = new Map();
  let count = 0;
  for (const file of selected) {
    const source = readFileSync(file, 'utf8');
    let hits = full ? [...(diagnostics.get(file) ?? []), ...checkDocs(file, source)] : inspectChanges(file, source);
    if (base && old.has(file)) hits = added(hits, inspectChanges(file, git('show', base + ':' + file)));
    for (const hit of hits) {
      totals.set(hit.rule, (totals.get(hit.rule) ?? 0) + 1);
      count++;
      const path = hit.line ? file + ':' + hit.line + ':' + hit.column : file;
      if (count <= 20 || values.details) console.log(path, hit.rule);
    }
  }
  if (!values.details && count > 20) console.log('先頭20件を表示。全件の表示には --details を指定してください。');
  for (const [rule, total] of totals) console.log(total, rule);
  console.log(full ? '全件' : '差分', selected.length, 'ファイル、指摘', count, '件');
  return count ? 1 : 0;
}

try {
  process.exitCode = run();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
