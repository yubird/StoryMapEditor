import { selectChoice } from '../../../helpers/dropdown.ts';
import { test, expect } from '@playwright/test';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { selectFacility, enterFloorplan } from '../../../helpers/canvas.ts';
import { canvasPoint } from '../../../helpers/canvas.ts';
import { sampleWorkFiles, beginWorld, clickWorld } from '../../../helpers/world-editor.ts';

test('Scenario未設定でコメントツールを選ぶと設定画面を開く', /** 設定の取消と確定後の配置を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  const tool = page.locator('[data-world-tool=comment]'), dialog = page.getByRole('dialog');
  await tool.click();
  await expect(dialog.getByRole('heading')).toHaveText('シナリオ構成');
  await page.locator('.extension-panel-rail').getByRole('button', { name: 'シナリオ構成', exact: true }).click();
  await expect(tool).not.toHaveClass(/active/);
  await tool.click();
  await dialog.getByLabel('第1層の名称').fill('章');
  await dialog.getByRole('button', { name: '確定' }).click();
  await expect(tool).toHaveClass(/active/);
  await clickWorld(page, 4, 5);
  await expect(dialog.getByLabel('章（整数）')).toBeVisible();
});

test('コメント一覧は先頭行を省略し展開で全文と補足を表示する', /** コメント一覧の折り返しとアイコンを確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { files } = await sampleWorkFiles(), data = JSON.parse(new TextDecoder().decode(files.get('comments.json'))), original = `${'長い行'.repeat(80)}\n二行目\n三行目`;
  const longTag = '補足'.repeat(32);
  data.comments[0].memo = original; delete data.comments[0].fileName;
  data.comments[0].tags = ['chapter/001.txt', longTag];
  files.set('comments.json', new TextEncoder().encode(JSON.stringify(data))); const blob = await createPackageZip(files);
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'list.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) }); await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  await page.locator('.extension-panel-rail').getByRole('button', { name: 'コメント一覧', exact: true }).click();
  const list = page.locator('.comment-list');
  await expect(list.getByRole('heading', { name: 'コメント一覧' })).toBeVisible();
  const row = list.locator(`.comment-list-row[data-id="${data.comments[0].commentId}"]`), memo = row.locator('.comment-list-memo'), text = row.locator('.comment-list-text'), tags = row.locator('.comment-list-tags'), jump = row.locator('.comment-list-jump');
  /** 表示の計測が可能になり、文字が表示幅を超えるまで待つ。@param field 表示欄 @returns 完了 */
  async function expectOverflow(field: typeof text): Promise<void> {
    await expect.poll(
      /** スクロール幅と表示幅を比較する。@param なし @returns はみ出すか */
      () => field.evaluate(/** レイアウトが確定した表示欄を測る。@param node 表示欄 @returns はみ出すか */ node => node.clientWidth > 0 && node.scrollWidth > node.clientWidth)
    ).toBe(true);
  }
  await expect(text).toHaveText(original.split('\n')[0]); await expect(text).toHaveCSS('text-overflow', 'ellipsis'); await expect(text).toHaveCSS('white-space', 'nowrap');
  await expectOverflow(text); const collapsedHeight = await text.evaluate(/** 折りたたみ時の高さを取る。@param node 表示行 @returns 高さ */ node => node.getBoundingClientRect().height); await expect(tags).toBeHidden();
  await expect(jump).toHaveAttribute('data-icon', 'arrow-forward-up'); await expect(jump.locator('svg')).toBeVisible(); await expect(jump).toHaveCSS('width', '36px'); await expect(jump).toHaveCSS('height', '36px'); await jump.hover(); await expect(page.getByRole('tooltip')).toContainText('位置に移動');
  await memo.click(); await expect(memo).toHaveAttribute('aria-expanded', 'true'); await expect(text).toHaveText(original); await expect(text).toHaveCSS('white-space', 'pre-wrap'); await expect(tags.locator('.comment-list-tag')).toHaveText(['chapter/001.txt', longTag]); await expect(tags).toBeVisible(); await expect(tags).toHaveCSS('border-top-style', 'solid');
  const truncated = tags.locator('.comment-list-tag').last();
  await expect(truncated).toHaveAttribute('title', longTag);
  await expect(truncated).toHaveCSS('text-overflow', 'ellipsis');
  await expectOverflow(truncated);
  const expandedHeight = await text.evaluate(/** 全文の折り返し高さを調べる。@param node 表示欄 @returns 高さ */ node => node.getBoundingClientRect().height); expect(expandedHeight).toBeGreaterThan(collapsedHeight * 3);
  const close = page.locator('.extension-panel-rail').getByRole('button', { name: 'コメント一覧', exact: true });
  await expect(close).toBeInViewport({ ratio: 1 });
  await memo.click(); await expect(tags).toBeHidden(); await expect(text).toHaveText(original.split('\n')[0]);
  const noTags = list.locator(`.comment-list-row[data-id="${data.comments[1].commentId}"]`); await noTags.locator('.comment-list-memo').click(); await expect(noTags.locator('.comment-list-tags')).toHaveCount(0);
  await close.click();
  await expect(list).toBeHidden();
  await expect(page.locator('.extension-panel-rail [data-panel=comments-list]')).toHaveAttribute('aria-pressed', 'false');
});

test('コメントと章のドラッグは差し込みを予告し章を末尾へ移動できる', /** 一覧の並べ替え、折りたたみ、取消を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { files } = await sampleWorkFiles(), data = JSON.parse(new TextDecoder().decode(files.get('comments.json')));
  const first = data.scenarioItems[0].id, last = '30000000-0000-4000-8000-000000000003';
  data.scenarioItems.push({ id: last, parentId: null, value: 2, order: 1 });
  data.comments.push({ ...data.comments[0], commentId: '40000000-0000-4000-8000-000000000004', scenarioItemId: last, position: { X: 9, Y: 12, SX: 0, SY: 0 } });
  files.set('comments.json', new TextEncoder().encode(JSON.stringify(data)));
  const bytes = Buffer.from(await (await createPackageZip(files)).arrayBuffer());
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'drag.smepkg', mimeType: 'application/x-smepkg', buffer: bytes });
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  await page.locator('.extension-panel-rail').getByRole('button', { name: 'コメント一覧', exact: true }).click();
  const list = page.locator('.comment-list'); await expect(list.getByRole('tree')).toBeVisible();
  const tree = list.locator('wa-tree'), gap = list.locator('.comment-list-drop-gap');
  const chapters = tree.locator(':scope > wa-tree-item[data-entry-type=branch]'), source = tree.locator(`wa-tree-item[data-id="${first}"]`), lastGroup = tree.locator(`wa-tree-item[data-id="${last}"]`);
  const chapter = source.locator(':scope > .comment-list-branch'), target = lastGroup.locator(':scope > .comment-list-branch');
  const scene = source.locator(':scope > wa-tree-item[data-entry-type=branch]'), comments = scene.locator(':scope > wa-tree-item[data-entry-type=comment] > .comment-list-row');
  await expect(chapters).toHaveCount(2); await expect(source).toHaveAttribute('aria-expanded', 'true');
  await chapter.hover(); await expect(chapter).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.08)');
  const b = scene.locator(`.comment-list-row[data-id="${data.comments[1].commentId}"]`);
  const aRow = scene.locator(`.comment-list-row[data-id="${data.comments[0].commentId}"]`);

  /** ドラッグを開始し、移動先の行の下側へポインターを置く。@param from 移動元 @param to 移動先 @returns ドロップ直前までの完了 */
  async function previewAfter(from: import('@playwright/test').Locator, to: import('@playwright/test').Locator): Promise<void> {
    await from.hover({ position: { x: 6, y: 8 } }); await page.mouse.down();
    const fromBox = (await from.boundingBox())!;
    await page.mouse.move(fromBox.x + 18, fromBox.y + 8, { steps: 3 });
    await expect(from).toHaveClass(/comment-list-drag-source/);
    const toBox = (await to.boundingBox())!;
    await page.mouse.move(toBox.x + 18, toBox.y + toBox.height - 5);
    await page.mouse.move(toBox.x + 19, toBox.y + toBox.height - 5);
  }

  await previewAfter(aRow, b);
  await expect(aRow).toHaveClass(/comment-list-drag-source/);
  await expect(gap).toHaveCSS('border-top-style', 'dashed');
  await expect(scene.locator('wa-tree-item[data-entry-type=comment] + .comment-list-drop-gap')).toHaveCount(1);
  await page.mouse.up();
  await expect(comments.first()).toHaveAttribute('data-id', data.comments[1].commentId);
  await expect(gap).toHaveCount(0);

  await target.click(); await expect(lastGroup).toHaveAttribute('aria-expanded', 'false');
  await previewAfter(chapter, target);
  await expect(source).toHaveAttribute('aria-expanded', 'false'); await expect(chapter).toHaveClass(/comment-list-drag-source/);
  await expect(tree.locator(':scope > wa-tree-item[data-entry-type=branch] + .comment-list-drop-gap')).toHaveCount(1);
  await page.mouse.move(1, 1); await page.mouse.up();
  await expect(chapters.first()).toHaveAttribute('data-id', first); await expect(source).toHaveAttribute('aria-expanded', 'true');
  await expect(gap).toHaveCount(0);

  await previewAfter(chapter, target);
  await expect(lastGroup.locator('xpath=following-sibling::*[1]')).toHaveClass('comment-list-drop-gap');
  await expect(gap).toBeVisible(); await page.mouse.up();
  await expect(chapters.last()).toHaveAttribute('data-id', first);
  await expect(source).toHaveAttribute('aria-expanded', 'true'); await expect(lastGroup).toHaveAttribute('aria-expanded', 'false');
  await page.locator('.extension-panel-rail [data-panel=comments-list]').click(); await expect(list).toBeHidden();
});

test('間取りから初めてコメントを設定するとシナリオ構成を開く', /** 間取りでの初回設定と取消を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, files } = await sampleWorkFiles(), world = JSON.parse(new TextDecoder().decode(files.get('world.json'))); world.scenarioLayers = [];
  files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); files.set('comments.json', new TextEncoder().encode(JSON.stringify({ scenarioItems: [], comments: [] })));
  const blob = await createPackageZip(files), work = await WorkPackage.open(blob), document = (await work.loadRegion(region)).document, facility = document.facilities.find(/** 間取りを選ぶ。@param item 施設 @returns 間取りありか */ item => !!item.floorplanId)!;
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click(); await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await clickWorld(page, 8, 12); await expect(page.getByRole('button', { name: '地域を編集' })).toBeEnabled(); await page.getByRole('button', { name: '地域を編集' }).click(); await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.locator('#loading-dialog')).toBeHidden(); await selectFacility(page, facility); await enterFloorplan(page);
  const tool = page.locator('#plan-tools [data-action=comment-tool]'); await tool.click(); const dialog = page.getByRole('dialog'); await expect(dialog.getByRole('heading')).toHaveText('シナリオ構成'); await page.locator('.extension-panel-rail').getByRole('button', { name: 'シナリオ構成', exact: true }).click(); await expect(tool).not.toHaveClass(/active/);
  await tool.click(); await dialog.getByLabel('第1層の名称').fill('場面'); await selectChoice(dialog.getByLabel('第1層の型'), '文字列'); await dialog.getByRole('button', { name: '確定' }).click();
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
  const { files, paths } = await sampleWorkFiles(), path = paths.find(/** 間取りを選ぶ。@param value パス @returns 対象か */ value => value.startsWith('regions/') && value.includes('/floorplans/'))!, raw = JSON.parse(new TextDecoder().decode(files.get(path))); raw.floorplan.division = 3; files.set(path, new TextEncoder().encode(JSON.stringify(raw)));
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click(); await (await chooser).setFiles({ name: 'broken.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
  await clickWorld(page, 8, 12); await expect(page.locator('.world-info [data-selection-details]')).toContainText('検証失敗');
  await page.locator('.extension-panel-rail').getByRole('button', { name: 'コメント一覧', exact: true }).click();
  const list = page.locator('.comment-list');
  const data = JSON.parse(new TextDecoder().decode(files.get('comments.json'))) as { comments: { commentId: string; commentTarget: string }[] }; await expect(list.getByRole('button', { name: '位置に移動' })).toHaveCount(data.comments.length);
  for (const comment of data.comments) { const button = list.locator(`[data-id="${comment.commentId}"]`).getByRole('button', { name: '位置に移動' }); if (comment.commentTarget === 'world') await expect(button).toBeEnabled(); else await expect(button).toBeDisabled(); } await page.locator('.extension-panel-rail [data-panel=comments-list]').click(); await expect(list).toBeHidden();
});
