/**
 * @file 対象ファイルの概要、仕様への参照と逆方向のリンクを点検する。
 * @see [レイヤーと配置](../docs/test-and-specification.md#レイヤーと配置)
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

// 実装と補助処理は整備済みの範囲を指定する。UT・STは新規ファイルも含めて検査する。
const pilot = [
  'scripts/check-dependencies.mjs',
  'scripts/check-references.mjs',
  'scripts/check-style.mjs',
  'scripts/run-test-route.mjs',
  'src/app/document-session.ts',
  'src/app/editor-feedback.ts',
  'src/app/editor.ts',
  'src/app/env.d.ts',
  'src/app/placement-clipboard.ts',
  'src/app/track-tunnel-tools.ts',
  'src/app/work-history.ts',
  'src/desktop/converter/files.ts',
  'src/desktop/main.ts',
  'src/desktop/preload.cts',
  'src/desktop/project-save.ts',
  'src/desktop/workspace-ipc.ts',
  'src/desktop/workspace.ts',
  'src/features/brush/drawing-tool.ts',
  'src/features/brush/terrain-brush.ts',
  'src/features/brush/tracks.ts',
  'src/features/canvas/resize-indicator.ts',
  'src/features/canvas/row-column-selection.ts',
  'src/features/canvas/shape-paths.ts',
  'src/features/fixture-presets/floorplan-serialization.ts',
  'src/features/fixture-presets/floorplan.ts',
  'src/features/floorplan/fixture-materials.ts',
  'src/features/floorplan/floor-material-edit.ts',
  'src/features/floorplan/limits.ts',
  'src/features/floorplan/persistence.ts',
  'src/features/floorplan/wall-erase.ts',
  'src/features/floorplan/wall-join.ts',
  'src/features/history/work-history.ts',
  'src/features/map/floorplan-status-layout.ts',
  'src/features/map/floorplan-status-overlay.ts',
  'src/features/map/limits.ts',
  'src/features/map/region-route-search.ts',
  'src/features/map/row-column-edit.ts',
  'src/features/mcp/place-geometry.ts',
  'src/features/mcp/place-query.ts',
  'src/features/persistence/files.ts',
  'src/features/persistence/map-reader.ts',
  'src/features/persistence/package-store.ts',
  'src/features/persistence/prepared-work.ts',
  'src/features/persistence/region-read.ts',
  'src/features/persistence/serialization.ts',
  'src/features/persistence/work-package.ts',
  'src/features/persistence/work-session.ts',
  'src/features/placed-assets/facility-placement.ts',
  'src/features/placed-assets/furniture-name-history.ts',
  'src/features/routing/network.ts',
  'src/features/routing/search-session.ts',
  'src/features/routing/travel-mode.ts',
  'src/features/track/connection-edit.ts',
  'src/features/track/geometry.ts',
  'src/features/world/limits.ts',
  'src/features/world/region-validation.worker.ts',
  'src/features/world/terrain/plan-editor.ts',
  'src/models/commands.ts',
  'src/modes/world/editor.ts',
  'src/modes/world/region-validation.ts',
  'src/modes/world/view.ts',
  'src/modes/world/work-storage.ts',
  'tests/helpers/canvas.ts',
  'tests/helpers/desktop-editor.ts',
  'tests/helpers/editor-workspace.ts',
  'tests/helpers/floorplan-editor.ts',
  'tests/helpers/package-open.ts',
  'tests/helpers/package-sample.ts',
  'tests/helpers/region-editor.ts',
  'tests/helpers/route-network.ts',
];

/** 試験の実行定義に依存せず全試験ファイルを列挙する。@param なし @returns UT・STの相対パス */
function testFiles() {
  const paths = [];
  for (const root of ['tests/UT', 'tests/ST']) {
    for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.ts')) paths.push(join(entry.parentPath, entry.name));
    }
  }
  return paths.sort();
}

const files = process.argv.length > 2 ? process.argv.slice(2) : [...pilot, ...testFiles()];
const specs = new Map();

/** 壊れた参照を全て報告する。@param file 発生元 @param detail 内容 @returns なし */
function fail(file, detail) {
  console.error(file, detail);
  process.exitCode = 1;
}

/** 相対パスのファイルと章を確認する。@param from 参照元 @param link リンク先 @returns リポジトリ内のパス */
function resolveLink(from, link) {
  const [path, anchor] = link.split('#');
  const target = join(dirname(from), path);
  let line = 1;
  if (!statSync(target, { throwIfNoEntry: false })?.isFile()) fail(from, 'リンク切れ ' + link);
  else if (anchor) {
    const body = readFileSync(target, 'utf8');
    const headings = [...body.matchAll(/^#+ (.+)$/gm)];
    const slugs = headings.map(
      /** Markdownの章名を照合用に整える。@param match 見出し @returns 章ID */
      match => match[1].toLowerCase().replace(/[^\p{L}\p{N}_\s-]/gu, '').replaceAll(' ', '-'));
    const id = decodeURIComponent(anchor);
    const offset = target.endsWith('.html') ? body.indexOf('id="' + id + '"') : headings[slugs.indexOf(id)]?.index;
    if (offset === undefined || offset < 0) fail(from, '章が見つからない ' + link);
    else line = body.slice(0, offset).split('\n').length;
  }
  if (process.argv.length > 2 && files.includes(from)) console.log(target + ':' + line + ':1');
  return target;
}

/** 仕様から実装・試験へ戻るリンクを点検する。@param spec 仕様パス @returns 参照されたファイル */
function backlinks(spec) {
  if (specs.has(spec)) return specs.get(spec);
  const targets = new Set();
  for (const [, link] of readFileSync(spec, 'utf8').matchAll(/\]\(((?:\.\.\/)+(?:src|tests|scripts)\/[^)]+)\)/g)) {
    targets.add(resolveLink(spec, link));
  }
  specs.set(spec, targets);
  return targets;
}

for (const file of files) {
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) { fail(file, '対象なし'); continue; }
  const header = readFileSync(file, 'utf8').match(/^\/\*\*[\s\S]*?\*\//)?.[0] ?? '';
  if (!/@file[ \t]+[^*\s]/.test(header)) fail(file, '@file の概要なし');
  const refs = [...header.matchAll(/@see[ \t]+\[[^\]\n]+\]\(([^)]+)\)/g)];
  if (refs.length !== (header.match(/@see\b/g) ?? []).length || (!refs.length && !file.startsWith('tests/helpers/'))) {
    fail(file, '@see の相対リンクを確認');
  }
  const test = /^tests\/(UT|ST)\//.test(normalize(file));
  let hasSpec = false;
  let linked = false;
  for (const [, link] of refs) {
    const spec = resolveLink(file, link);
    if (spec.startsWith('docs/specs/') && spec.endsWith('.md')) hasSpec = true;
    const codingRule = spec === 'docs/coding-standards.md' && /^(?:scripts|tests\/helpers)\//.test(normalize(file));
    if (!codingRule && !/^docs\/(?:specs\/.+|test-and-specification)\.md$/.test(spec)) fail(file, '参照範囲外 ' + link);
    else if (statSync(spec, { throwIfNoEntry: false })?.isFile() && backlinks(spec).has(normalize(file))) linked = true;
  }
  if (test && refs.length && !hasSpec) fail(file, '試験が保証する動作の仕様への参照なし');
  if (refs.length && !linked) console.warn('片方向', file);
}
console.log('概要・参照の対象', files.length, 'ファイル、参照先', specs.size, '文書');
