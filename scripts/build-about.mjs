/**
 * @file 本体と変換アプリの「このアプリについて」に同梱する版情報を作る。
 * @see [バージョン表示](../docs/specs/L4/ui.application-menu.md)
 * @see [変換アプリの画面](../docs/specs/L4/converter/converter.application.md)
 */
import manifest from '../package.json' with { type: 'json' };
import { mkdir, writeFile } from 'node:fs/promises';
import { PackageZip } from '../src/features/persistence/package-zip.ts';
import { encodeNewWork } from '../src/features/persistence/work-package.ts';
import { worldState } from '../src/features/world/editing.ts';
import { WORLD_MIN } from '../src/features/world/model.ts';

/** 現在の読み書き処理で扱う保存形式番号をAbout用の同梱情報へ出力する。@param なし @returns 出力完了 */
async function buildAbout() {
  const state = worldState({ name: 'about', cols: WORLD_MIN, rows: WORLD_MIN, cellKilometers: 2, wideWorldApproved: false, north: 'top' });
  const zip = await PackageZip.open(await encodeNewWork(state, new Date().toISOString()));
  const { fileInfo: { format } } = JSON.parse(new TextDecoder().decode(await zip.read('manifest.json')));
  const dir = new URL(process.argv[2] === 'converter' ? '../dist-format-conv/dist/' : '../dist/', import.meta.url);
  await mkdir(dir, { recursive: true });
  await writeFile(new URL('about.json', dir), `${JSON.stringify({ applicationVersion: manifest.version, dataFormat: format }, null, 2)}\n`);
}

await buildAbout();
