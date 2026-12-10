import { pngPath } from '../../../helpers/evidence.ts';
import { selectFacility, enterFloorplan, enterRegionFromWorld, canvasPoint } from '../../../helpers/canvas.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { OKAYAMA_FIXTURE, approveSave, savedNativeDocument, quitApp } from '../../../helpers/desktop-editor.ts';

/** 製品アプリの両モードで線路を描き、ネイティブ保存と実データ読み込みを確認する。@param なし @returns 完了 */
async function nativeTracksWorkflow(): Promise<void> {
  test.setTimeout(120000);
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(), directory = await mkdtemp(join(tmpdir(), 'storymap-track-')), path = join(directory, 'tracks.smepkg'), doc = createDocument(32, 32), facility = addFacility(doc, 1, 1);
    facility.floorplan = createFloorplan(doc, facility, false);
    await page.locator('#file').setInputFiles({ name: 'tracks.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await expect(page.locator('#status')).toContainText('読み込みました'); await enterRegionFromWorld(page);
    await page.getByRole('button', { name: '線路を描く', exact: true }).click(); await draw();
    await application.evaluate(approveSave, path); let saved = await savedNativeDocument(application, path, 'save-as'); expect(saved.trackLines).toHaveLength(2);
    await selectFacility(page, facility); await enterFloorplan(page); await page.locator('#stage').evaluate(/** 左上へ表示する。@param stage 領域 @returns なし */ (stage, margin) => stage.scrollTo(margin, margin), VIEW_MARGIN);
    await page.getByRole('button', { name: '線路を描く', exact: true }).click(); await draw();
    saved = await savedNativeDocument(application, path); expect(saved.facilities[0].floorplan!.trackLines).toHaveLength(2);
    const work = await WorkPackage.open(new Blob([await readFile(path)])), files = await work.copyFiles(); expect(JSON.parse(new TextDecoder().decode(files.get('manifest.json'))).fileInfo.format).toEqual({ formatVersion: 9, subsetVersion: 2 });
    await page.screenshot({ path: pngPath('desktop-tracks.png') });
    await page.locator('#file').setInputFiles(OKAYAMA_FIXTURE); await enterRegionFromWorld(page); await expect(page.locator('#map-name')).toContainText('岡山城下'); await expect(page.locator('#loading-dialog')).toBeHidden();
    /** 現在の画面で連続する2区間を描く。@param なし @returns 完了 */
    async function draw(): Promise<void> { for (const at of [{ x: 3.125, y: 3.125 }, { x: 7.125, y: 3.125 }, { x: 9.125, y: 5.125 }]) await page.locator('#map-canvas').click({ position: await canvasPoint(page, at) }); await page.keyboard.press('Enter'); }
  } finally { await application.evaluate(quitApp); await application.close(); }
}

test('製品アプリの地域・間取りで線路描画とネイティブ保存・固定セーブの読込を行う', nativeTracksWorkflow);
