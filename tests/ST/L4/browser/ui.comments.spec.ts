import { test, expect } from '@playwright/test';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { selectFacility, enterFloorplan } from '../../../helpers/canvas.ts';
import { canvasPoint } from '../../../helpers/canvas.ts';
import { sampleWorkFiles, beginWorld, clickWorld } from '../../../helpers/world-editor.ts';

test('Scenario未設定でコメントツールを選ぶと設定画面を開く', /** 設定の取消と確定後の配置を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  const tool = page.getByRole('button', { name: 'コメント', exact: true }), dialog = page.getByRole('dialog');
  await tool.click();
  await expect(dialog.getByRole('heading')).toHaveText('シナリオ構成');
  await dialog.getByRole('button', { name: 'キャンセル' }).click();
  await expect(tool).not.toHaveClass(/active/);
  await tool.click();
  await dialog.getByLabel('第1層の名称').fill('章');
  await dialog.getByRole('button', { name: '確定' }).click();
  await expect(tool).toHaveClass(/active/);
  await clickWorld(page, 4, 5);
  await expect(dialog.getByLabel('章（整数）')).toBeVisible();
});

test('コメント一覧は先頭行を省略し展開で全文とファイル名を表示する', /** コメント一覧の折り返しとアイコンを確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { files } = await sampleWorkFiles(), data = JSON.parse(new TextDecoder().decode(files.get('comments.json'))), original = `${'長い行'.repeat(80)}\n二行目\n三行目`;
  data.comments[0].memo = original; data.comments[0].fileName = 'chapter/001.txt'; data.comments[1].fileName = undefined;
  files.set('comments.json', new TextEncoder().encode(JSON.stringify(data))); const blob = await createPackageZip(files);
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'list.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) }); await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  const pending = page.waitForEvent('popup'); await page.locator('.world-header').getByRole('button', { name: 'コメント一覧', exact: true }).click(); const popup = await pending;
  await expect(popup).toHaveTitle('コメント一覧'); await expect(popup.getByRole('heading', { name: 'コメント一覧' })).toHaveCount(0);
  const row = popup.locator(`[data-id="${data.comments[0].commentId}"]`), memo = row.locator('.comment-list-memo'), text = row.locator('.comment-list-text'), file = row.locator('.comment-list-file'), jump = row.getByRole('button', { name: '位置に移動' });
  await expect(text).toHaveText(original.split('\n')[0]); await expect(text).toHaveCSS('text-overflow', 'ellipsis'); await expect(text).toHaveCSS('white-space', 'nowrap');
  expect(await text.evaluate(/** 先頭行が表示幅を超えるか調べる。@param node 表示行 @returns はみ出すか */ node => node.scrollWidth > node.clientWidth)).toBe(true); const collapsedHeight = await text.evaluate(/** 折りたたみ時の高さを取る。@param node 表示行 @returns 高さ */ node => node.getBoundingClientRect().height); await expect(file).toBeHidden();
  await expect(jump).toHaveAttribute('data-icon', 'arrow-forward-up'); await expect(jump.locator('svg')).toBeVisible(); await expect(jump).toHaveCSS('width', '36px'); await expect(jump).toHaveCSS('height', '36px'); await jump.hover(); await expect(popup.getByRole('tooltip')).toContainText('位置に移動');
  await memo.click(); await expect(memo).toHaveAttribute('aria-expanded', 'true'); await expect(text).toHaveText(original); await expect(text).toHaveCSS('white-space', 'pre-wrap'); await expect(file).toHaveText('chapter/001.txt'); await expect(file).toBeVisible(); await expect(file).toHaveCSS('border-top-style', 'solid');
  const expandedHeight = await text.evaluate(/** 全文の折り返し高さを調べる。@param node 表示欄 @returns 高さ */ node => node.getBoundingClientRect().height); expect(expandedHeight).toBeGreaterThan(collapsedHeight * 3);
  await memo.click(); await expect(file).toBeHidden(); await expect(text).toHaveText(original.split('\n')[0]);
  const noFile = popup.locator(`[data-id="${data.comments[1].commentId}"]`); await noFile.locator('.comment-list-memo').click(); await expect(noFile.locator('.comment-list-file')).toHaveCount(0); await popup.close();
});

test('間取りから初めてコメントを設定するとシナリオ構成を開く', /** 間取りでの初回設定と取消を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, files } = await sampleWorkFiles(), world = JSON.parse(new TextDecoder().decode(files.get('world.json'))); world.scenarioLayers = [];
  files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); files.set('comments.json', new TextEncoder().encode(JSON.stringify({ scenarioItems: [], comments: [] })));
  const blob = await createPackageZip(files), work = await WorkPackage.open(blob), document = (await work.loadRegion(region)).document, facility = document.facilities.find(/** 間取りを選ぶ。@param item 施設 @returns 間取りありか */ item => !!item.floorplanId)!;
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click(); await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await clickWorld(page, 8, 12); await expect(page.getByRole('button', { name: '地域を編集' })).toBeEnabled(); await page.getByRole('button', { name: '地域を編集' }).click(); await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.locator('#loading-dialog')).toBeHidden(); await selectFacility(page, facility); await enterFloorplan(page);
  const tool = page.locator('#plan-tools [data-action=comment-tool]'); await tool.click(); const dialog = page.getByRole('dialog'); await expect(dialog.getByRole('heading')).toHaveText('シナリオ構成'); await dialog.getByRole('button', { name: 'キャンセル' }).click(); await expect(tool).not.toHaveClass(/active/);
  await tool.click(); await dialog.getByLabel('第1層の名称').fill('場面'); await dialog.getByLabel('第1層の型').selectOption('文字列'); await dialog.getByRole('button', { name: '確定' }).click();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2.125, y: 2.125 }) }); await expect(dialog.getByLabel('場面（文字列）')).toHaveAttribute('type', 'text');
  await dialog.getByRole('button', { name: 'キャンセル' }).click();
  const floorBrush = page.locator('#plan-tools [data-plan-tool=floor-tatami]');
  await floorBrush.hover(); await page.mouse.down(); await expect(page.getByRole('menu', { name: 'ブラシの描き方' })).toBeVisible(); await page.mouse.up();
  await page.getByRole('menuitemradio', { name: '塗りつぶし', exact: true }).click();
  await tool.click();
  await expect(tool).toHaveClass(/active/); await expect(floorBrush).not.toHaveClass(/active/); await expect(page.locator('#brush-controls')).toBeHidden();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2.125, y: 2.125 }) });
  await expect(dialog.getByLabel('場面（文字列）')).toBeVisible();
});

test('コメント一覧でも検証失敗した地域と間取りへのジャンプを止める', /** 検証失敗が一覧へ反映されることを確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { files, paths } = await sampleWorkFiles(), path = paths.find(/** 間取りを選ぶ。@param value パス @returns 対象か */ value => value.includes('/floorplans/'))!, raw = JSON.parse(new TextDecoder().decode(files.get(path))); raw.floorplan.division = 3; files.set(path, new TextEncoder().encode(JSON.stringify(raw)));
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click(); await (await chooser).setFiles({ name: 'broken.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
  await clickWorld(page, 8, 12); await expect(page.locator('.world-selection')).toContainText('検証失敗');
  const pending = page.waitForEvent('popup'); await page.locator('.world-header').getByRole('button', { name: 'コメント一覧', exact: true }).click(); const popup = await pending;
  const data = JSON.parse(new TextDecoder().decode(files.get('comments.json'))) as { comments: { commentId: string; commentTarget: string }[] }; await expect(popup.getByRole('button', { name: '位置に移動' })).toHaveCount(data.comments.length);
  for (const comment of data.comments) { const button = popup.locator(`[data-id="${comment.commentId}"]`).getByRole('button', { name: '位置に移動' }); if (comment.commentTarget === 'world') await expect(button).toBeEnabled(); else await expect(button).toBeDisabled(); } await popup.close();
});
