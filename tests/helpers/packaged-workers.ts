import { extractFile, listPackage } from '@electron/asar';
import { expect } from '@playwright/test';
import { glob, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import type { Manifest } from 'vite';

/** Worker のソース、Vite の出力、配布アプリの実ファイルを照合する。
 * @param app 検証する配布アプリ
 * @returns 照合完了
 */
export async function expectPackagedWorkers(app: 'StoryMapEditor' | 'StoryMapConverter'): Promise<void> {
  const converter = app === 'StoryMapConverter';
  const root = converter ? 'src/app/converter' : '.';
  const dist = converter ? 'dist-format-conv/dist' : 'dist';
  const archive = `release/${app}-darwin-arm64/${app}.app/Contents/Resources/app.asar`;
  const manifest: Manifest = JSON.parse(await readFile(join(dist, '.vite/manifest.json'), 'utf8'));
  const entries = new Set(listPackage(archive, { isPack: false }));
  expect(entries.has('/dist/.vite/manifest.json')).toBe(false);

  const sources: string[] = [], emitted: string[] = [];
  for await (const path of glob('src/**/*.worker.ts')) {
    if (path.startsWith('src/features/format-converter/') === converter) sources.push(relative(root, path));
  }
  expect(sources.length).toBeGreaterThan(0);
  for (const chunk of Object.values(manifest)) {
    if (!chunk.isWorkerEntry) continue;
    expect(chunk.src).toBeTruthy();
    emitted.push(chunk.src!);
    const path = 'dist/' + chunk.file;
    expect(entries.has('/' + path), path).toBe(true);
    const built = await readFile(join(dist, chunk.file));
    expect(built.byteLength).toBeGreaterThan(0);
    expect(extractFile(archive, path).equals(built), path).toBe(true);
  }
  expect(emitted.sort()).toEqual(sources.sort());
}
