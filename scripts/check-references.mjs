/**
 * @file 保存・履歴・地域編集で導入済みのファイル概要、仕様への参照と逆方向のリンクを点検する。
 * @see [レイヤーと配置](../docs/test-and-specification.md#レイヤーと配置)
 */
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

// 概要ごと消えた場合も検出できるように対象を明示する。
const pilot = [
  'scripts/check-dependencies.mjs',
  'scripts/check-references.mjs',
  'scripts/run-test-route.mjs',
  'src/app/document-session.ts',
  'src/app/editor.ts',
  'src/app/editor-feedback.ts',
  'src/app/placement-clipboard.ts',
  'src/app/work-history.ts',
  'src/desktop/main.ts',
  'src/desktop/preload.cts',
  'src/desktop/project-save.ts',
  'src/desktop/workspace-ipc.ts',
  'src/desktop/workspace.ts',
  'src/features/canvas/shape-paths.ts',
  'src/features/persistence/package-store.ts',
  'src/features/persistence/prepared-work.ts',
  'src/features/persistence/region-read.ts',
  'src/features/persistence/serialization.ts',
  'src/features/persistence/work-package.ts',
  'src/features/persistence/work-session.ts',
  'src/features/world/region-validation.worker.ts',
  'src/models/commands.ts',
  'src/modes/world/editor.ts',
  'src/modes/world/region-validation.ts',
  'src/modes/world/view.ts',
  'src/modes/world/work-storage.ts',
  'tests/ST/L2/desktop/io.workspace.e2e.ts',
  'tests/ST/L2/io.workspace.test.ts',
  'tests/ST/L4/browser/ui.region-entry.spec.ts',
  'tests/ST/L4/browser/ui.shape-paths.spec.ts',
  'tests/ST/L4/ui.region-validation.test.ts',
  'tests/ST/L4/ui.workspace-stop.test.ts',
  'tests/ST/L5/browser/editor.brush-line.spec.ts',
  'tests/ST/L5/browser/editor.brush-navigation.region.spec.ts',
  'tests/ST/L5/browser/editor.connection-layout.spec.ts',
  'tests/ST/L5/browser/editor.copy-room-between-levels.spec.ts',
  'tests/ST/L5/browser/editor.directions-and-stairs.spec.ts',
  'tests/ST/L4/browser/ui.text-settings.minimum.spec.ts',
  'tests/ST/L5/browser/editor.facility-resize.spec.ts',
  'tests/ST/L5/browser/editor.fill-palette.spec.ts',
  'tests/ST/L5/browser/editor.floorplan-editing.spec.ts',
  'tests/ST/L5/browser/editor.levels.spec.ts',
  'tests/ST/L5/browser/editor.move-room.spec.ts',
  'tests/ST/L5/browser/editor.name-to-facility.spec.ts',
  'tests/ST/L5/browser/editor.objects.spec.ts',
  'tests/ST/L5/browser/editor.package-open.spec.ts',
  'tests/ST/L5/browser/editor.pillars.spec.ts',
  'tests/ST/L5/browser/editor.range-appearance.spec.ts',
  'tests/ST/L5/browser/editor.region-document.spec.ts',
  'tests/ST/L5/browser/editor.region-facilities.spec.ts',
  'tests/ST/L5/browser/editor.room-editing.spec.ts',
  'tests/ST/L5/browser/editor.room-labels.spec.ts',
  'tests/ST/L5/browser/editor.structure.spec.ts',
  'tests/ST/L5/browser/editor.text-settings.spec.ts',
  'tests/ST/L5/browser/editor.track-lines.region.spec.ts',
  'tests/ST/L5/browser/editor.track-lines.spec.ts',
  'tests/ST/L5/browser/editor.upper-floors.spec.ts',
  'tests/ST/L5/browser/editor.walkability.spec.ts',
  'tests/ST/L5/browser/editor.walls.spec.ts',
  'tests/ST/L5/browser/editor.world.spec.ts',
  'tests/ST/L5/browser/editor.writing.spec.ts',
  'tests/ST/L5/desktop/editor.draft-images.e2e.ts',
  'tests/ST/L5/desktop/editor.palette.e2e.ts',
  'tests/ST/L5/desktop/editor.region-document.e2e.ts',
  'tests/ST/L5/desktop/editor.work-history.e2e.ts',
  'tests/UT/L1/io.package-file.overwrite.test.ts',
  'tests/UT/L2/io.region-read.test.ts',
  'tests/UT/L3/model.world.test.ts',
  'tests/helpers/canvas.ts',
  'tests/helpers/desktop-editor.ts',
  'tests/helpers/editor-workspace.ts',
  'tests/helpers/floorplan-editor.ts',
  'tests/helpers/region-editor.ts',
];
const files = process.argv.length > 2 ? process.argv.slice(2) : pilot;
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
  let linked = false;
  for (const [, link] of refs) {
    const spec = resolveLink(file, link);
    if (!/^docs\/(?:specs\/.+|test-and-specification)\.md$/.test(spec)) fail(file, '参照範囲外 ' + link);
    else if (statSync(spec, { throwIfNoEntry: false })?.isFile() && backlinks(spec).has(normalize(file))) linked = true;
  }
  if (refs.length && !linked) console.warn('片方向', file);
}
console.log('概要・参照の対象', files.length, 'ファイル、参照先', specs.size, '文書');
