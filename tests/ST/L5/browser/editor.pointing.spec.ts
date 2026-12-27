/**
 * @file ポインティングの位置、上限、取消、履歴と画面切替を3モードで確認する。
 * @see [モード一覧](../../../../docs/specs/L4/ui.modes.md)
 */
import { expect, test, type Page } from '@playwright/test';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { canvasPoint, switchFloor } from '../../../helpers/canvas.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { clickWorld, sampleWorkFiles } from '../../../helpers/world-editor.ts';
import { expectPoint, recordPointLabels } from '../../../helpers/pointing.ts';
import { saved } from '../../../helpers/editor-workspace.ts';
import { canvasOrigin } from '../../../../src/features/canvas/metrics.ts';

/** 同じ作品をワールドから間取りまで開き、一時表示と操作状態を確かめる。@param fixture 画面 @returns 完了 */
async function pointing({ page }: { page: Page }): Promise<void> {
  const { files } = await sampleWorkFiles();
  const work = await createPackageZip(files);
  await page.goto('/');
  await page.evaluate(recordPointLabels);
  await page.locator('#file').setInputFiles({ name: 'points.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await work.arrayBuffer()) });
  const tool = page.getByRole('button', { name: 'ポインティング', exact: true });
  const world = page.getByLabel('ワールド表示キャンバス');
  const local = page.locator('#map-canvas');
  for (const mode of ['world', 'region', 'floorplan']) {
    const isWorld = mode === 'world';
    const canvas = isWorld ? world : local;
    const stage = page.locator(isWorld ? '.world-stage' : '#stage');
    const modified = page.locator(isWorld ? '.world-modified' : '.region-modified');
    const select = page.getByRole('button', { name: '選択', exact: true });
    const undo = page.getByRole('button', { name: '戻す', exact: true });
    await expect(page.locator(isWorld ? '.world-tools' : mode === 'region' ? '#map-tools' : '#plan-tools')).toBeVisible();
    await expect(page.locator('#loading-dialog')).toBeHidden();
    await expect(tool).toBeEnabled();
    if (isWorld) await tool.screenshot({ path: pngPath('tool-pointing.png'), animations: 'disabled', scale: 'css' });
    const before = !isWorld ? await saved(page) : undefined;
    await tool.click();
    await expect(tool).toHaveAttribute('aria-pressed', 'true');
    await expect(select).toHaveAttribute('aria-pressed', 'false');
    await stage.evaluate(/** 図面原点を定規から離す。@param node 表示領域 @returns なし */ node => node.scrollTo(464, 464));
    for (const x of [16, 43]) await canvas.click({ position: { x, y: 76 } });
    const first = { x: 89, y: 91 };
    await canvas.click({ position: first });
    await expectPoint(canvas, first);
    await expect(canvas).toHaveAttribute('data-point-labels', 'A');
    for (let i = 1; i <= 26; i++) {
      await canvas.click({ position: { x: 58 + (i % 6) * 16, y: 58 + Math.floor(i / 6) * 16 } });
    }
    await expect(canvas).toHaveAttribute('data-point-labels', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    await expectPoint(canvas, first);
    await expectPoint(canvas, { x: 90, y: 122 }, false);
    if (isWorld) await canvas.screenshot({ path: pngPath('world-pointing.png') });
    await expect(undo).toBeDisabled();
    await expect(modified).toBeHidden();
    if (before) expect(await saved(page)).toEqual(before);
    await page.keyboard.press('Escape');
    await expectPoint(canvas, first, false);
    await expect(canvas).toBeFocused();
    await expect(tool).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(select).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas).toBeFocused();

    await tool.click();
    await canvas.click({ position: first });
    await expectPoint(canvas, first);
    await page.getByRole('button', { name: '拡大', exact: true }).click();
    await stage.evaluate(/** 拡大後に図面を移動する。@param node 表示領域 @returns なし */ node => node.scrollTo(492, 497));
    const zoom = Number((await page.locator(isWorld ? '.world-zoom input' : '#zoom input').inputValue()).replace('%', '')) / 100;
    expect(zoom).toBeGreaterThan(1);
    const origin = canvasOrigin({ x: 492, y: 497 });
    const moved = { x: origin.x + 41 * zoom, y: origin.y + 43 * zoom };
    await expectPoint(canvas, moved);
    await page.getByRole('button', { name: '計測', exact: true }).click();
    await expectPoint(canvas, moved, false);
    await tool.click();
    await expectPoint(canvas, moved, false);
    await select.click();
    await page.getByRole('button', { name: '縮小', exact: true }).click();
    await stage.evaluate(/** 初期の表示位置に戻す。@param node 表示領域 @returns なし */ node => node.scrollTo(480, 480));
    if (isWorld) {
      await clickWorld(page, 8, 12);
      await page.getByRole('button', { name: '地域を編集', exact: true }).click();
    } else if (mode === 'region') {
      await canvas.click({ position: await canvasPoint(page, { x: 2.5, y: 2.5 }) });
      await page.getByRole('button', { name: '間取りを編集', exact: true }).click();
    } else {
      await tool.click();
      await canvas.click({ position: first });
      await expectPoint(canvas, first);
      await switchFloor(page, '2階');
      await expectPoint(canvas, first, false);
      await switchFloor(page, '1階');
      await tool.click();
      await expectPoint(canvas, first, false);
    }
  }
}
test('3モードのポインティングは26点までで履歴・保存を変えず、倍率とパンに追従しEscape・切替で解除する', pointing);
