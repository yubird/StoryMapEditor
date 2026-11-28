import { selectChoice } from '../../../helpers/dropdown.ts';
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { scenarioPath } from '../../../../src/features/comments/editing.ts';
import { switchFloor, selectFacility, enterFloorplan } from '../../../helpers/canvas.ts';
import { canvasPoint } from '../../../helpers/canvas.ts';
import { sampleWorkFiles, beginWorld, clickWorld } from '../../../helpers/world-editor.ts';

/** 各階のコメントを含む試験作品を開く。@param page 画面 @param twoPlans 間取りを二つ用意するか @returns 対象地域と間取りの情報 */
async function openCommentFixture(page: import('@playwright/test').Page, twoPlans = false): Promise<{ region: string; plan: string; facility: import('../../../../src/models/map.ts').Facility }> {
  const { region, files } = await sampleWorkFiles(), comments = JSON.parse(new TextDecoder().decode(files.get('comments.json')));
  comments.comments[2].position = { X: 0, Y: 0, SX: 0, SY: 0 };
  comments.comments.push({ ...comments.comments[1], commentId: '40000000-0000-4000-8000-000000000004', floorId: 2, memo: '2階コメント', order: 2 });
  if (twoPlans) {
    const plan = '10000000-0000-4000-8000-000000000001', otherPlan = '10000000-0000-4000-8000-000000000002', otherFacility = '00000000-0000-4000-8000-000000000002', regionPath = `regions/${region}/region.json`, planPath = `regions/${region}/floorplans/${plan}.json`;
    const manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json'))), world = JSON.parse(new TextDecoder().decode(files.get('world.json'))), map = JSON.parse(new TextDecoder().decode(files.get(regionPath))), floor = JSON.parse(new TextDecoder().decode(files.get(planPath)));
    const facility = structuredClone(map.drawingData.facilities[0]); facility.id = otherFacility; facility.floorplanId = otherPlan; facility.origin.X = 10; facility.label.X = 10; map.drawingData.facilities.push(facility);
    floor.id = otherPlan; floor.facilityId = otherFacility; manifest.regions[0].floorplans.push(otherPlan); world.indexes.furnitureNames[otherPlan] = world.indexes.furnitureNames[plan];
    const tiles = `tiles/regions/${region}/floorplans/`;
    for (const [path, bytes] of files) if (path.startsWith(tiles + plan + '/')) files.set(tiles + otherPlan + path.slice(tiles.length + plan.length), bytes);
    comments.comments.push({ ...comments.comments[1], commentId: '40000000-0000-4000-8000-000000000005', floorplanId: otherPlan, memo: '別の間取り', order: 3 });
    for (const [path, value] of [['manifest.json', manifest], ['world.json', world], [regionPath, map], [`regions/${region}/floorplans/${otherPlan}.json`, floor]] as const) files.set(path, new TextEncoder().encode(JSON.stringify(value)));
  }
  files.set('comments.json', new TextEncoder().encode(JSON.stringify(comments)));
  const blob = await createPackageZip(files), work = await WorkPackage.open(blob), facility = (await work.loadRegion(region)).document.facilities.find(/** 間取りを持つ施設を選ぶ。@param item 施設 @returns 対象か */ item => !!item.floorplanId)!;
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'comments.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await clickWorld(page, 8, 12); await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeEnabled();
  return { region, plan: facility.floorplanId!, facility };
}

/** 現在の画面から作品を保存して読み直す。@param page 画面 @param world ワールド画面か @returns 保存作品 */
async function saveCommentFixture(page: import('@playwright/test').Page, world = false): Promise<WorkPackage> {
  const pending = page.waitForEvent('download'); await page.locator(world ? '.world-header [data-world-command=save]' : '.shell .header [data-action=save]').click();
  if (world && await page.getByRole('dialog').getByRole('button', { name: '削除して保存' }).isVisible()) await page.getByRole('dialog').getByRole('button', { name: '削除して保存' }).click();
  return WorkPackage.open(new Blob([new Uint8Array(await readFile((await (await pending).path())!))]));
}

test('間取りの各階のコメント移動は階IDを変えず、2階削除時はその階だけ消える', /** 階ごとの移動と削除の保存結果を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, plan, facility } = await openCommentFixture(page); await page.getByRole('button', { name: '地域を編集', exact: true }).click(); await expect(page.locator('#loading-dialog')).toBeHidden(); await expect(page.locator('#map-tools')).toBeVisible(); await selectFacility(page, facility); await enterFloorplan(page);
  for (const floor of [1, 2]) {
    if (floor === 2) { await page.locator('#plan-tools [data-plan-tool=select]').click(); await switchFloor(page, '2階'); }
    await page.locator('#plan-tools [data-plan-tool=select]').click();
    const from = await canvasPoint(page, { x: 2.125, y: 3.125 }), to = await canvasPoint(page, { x: 2.625, y: 3.625 }), box = (await page.locator('#map-canvas').boundingBox())!;
    await page.mouse.move(box.x + from.x, box.y + from.y); await page.mouse.down(); await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 3 }); await page.mouse.up();
    const work = await saveCommentFixture(page), comment = work.commentData.comments.find(/** 対象の階を探す。@param item コメント @returns 一致するか */ item => item.floorId === floor)!;
    expect(comment).toMatchObject({ regionId: region, floorplanId: plan, floorId: floor, position: { X: 2, Y: 3, SX: 2, SY: 2 } });
    await page.locator('#undo').click();
    const undone = await saveCommentFixture(page);
    expect(undone.commentData.comments.find(/** 対象の階を探す。@param item コメント @returns 一致するか */ item => item.floorId === floor)).toMatchObject({ position: { X: 2, Y: 3, SX: 0, SY: 0 } });
    await page.locator('#redo').click();
    const redone = await saveCommentFixture(page);
    expect(redone.commentData.comments.find(/** 対象の階を探す。@param item コメント @returns 一致するか */ item => item.floorId === floor)).toMatchObject({ position: { X: 2, Y: 3, SX: 2, SY: 2 } });
  }
  await page.locator('#plan-tools [data-plan-tool=select]').click(); await switchFloor(page, '1階');
  const select = page.locator('#plan-tools [data-plan-tool=select]'), box = (await select.boundingBox())!; await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await expect(page.getByRole('menu', { name: '選択モード' })).toBeVisible(); await page.mouse.up(); await page.getByRole('menuitem', { name: '構造を選択', exact: true }).click();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 4.125, y: 3.125 }) }); await page.getByRole('dialog').getByRole('button', { name: '操作を開始', exact: true }).click(); await page.getByRole('dialog').getByLabel('建物名').fill('試験建物'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await switchFloor(page, '2階'); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await expect(page.getByRole('menu', { name: '選択モード' })).toBeVisible(); await page.mouse.up(); await page.getByRole('menuitem', { name: '構造を選択', exact: true }).click();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 4.125, y: 3.125 }) }); await selectChoice(page.getByRole('dialog').getByRole('combobox', { includeHidden: true, name: '操作', exact: true }), 'この階の構造を削除'); await page.getByRole('dialog').getByRole('button', { name: '操作を開始', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: 'この階の構造を削除', exact: true }).click();
  const deleted = await saveCommentFixture(page), savedPlan = JSON.parse(new TextDecoder().decode(await deleted.floorplanBytes(region, plan))); expect(savedPlan.floorplan.upperFloors).toHaveLength(0); expect(deleted.commentData.comments.map(/** 残ったIDを返す。@param item コメント @returns ID */ item => item.commentId).sort()).toEqual(['40000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000003']);
});

test('施設の削除は間取りの全階のコメントを削除し、地域とワールドは残す', /** 施設削除後の作品を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { facility, region, plan } = await openCommentFixture(page); await page.getByRole('button', { name: '地域を編集', exact: true }).click(); await expect(page.locator('#loading-dialog')).toBeHidden(); await expect(page.locator('#map-tools')).toBeVisible(); await selectFacility(page, facility);
  await page.getByRole('button', { name: '選択した対象を削除', exact: true }).click();
  const dialog = page.getByRole('dialog'); if (await dialog.isVisible()) await dialog.getByRole('button', { name: /削除/ }).last().click();
  const saved = await saveCommentFixture(page); expect(saved.floorplans.get(region)).not.toContain(plan); expect(saved.commentData.comments.map(/** 対象を得る。@param item コメント @returns 対象種別 */ item => item.commentTarget).sort()).toEqual(['region', 'world']);
});

test('地域の削除は地域と全間取りのコメントを削除しワールドを残す', /** 地域削除後とUndo後の保存内容を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await openCommentFixture(page, true); await page.getByRole('button', { name: '選択した対象を削除', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '地域を削除' }).click();
  const saved = await saveCommentFixture(page, true); expect(saved.regions).toHaveLength(0); expect(saved.commentData.comments.map(/** 対象を得る。@param item コメント @returns 対象種別 */ item => item.commentTarget)).toEqual(['world']);
  await page.locator('.world-header [data-world-command=undo]').click(); const restored = await saveCommentFixture(page, true); expect(restored.commentData.comments).toHaveLength(5);
});

test('シナリオ構成で最大3層を一覧から設定する', /** 必須名称と複数層の一括設定を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  await page.getByRole('button', { name: 'シナリオ構成' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('第1層の名称')).toBeVisible();
  await expect(dialog.getByRole('switch', { name: '第2層を追加', exact: true })).toBeVisible();
  await expect(dialog.getByRole('switch', { name: '第3層を追加', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '確定' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'キャンセル' })).toBeHidden();
  const addSecond = dialog.getByRole('switch', { name: '第2層を追加', exact: true });
  await addSecond.press('Space');
  const secondName = dialog.getByLabel('第2層の名称');
  await expect(secondName).toBeVisible();
  const nameBox = (await secondName.boundingBox())!;
  const optionalBox = (await dialog.locator('wa-switch[name=optional1] [part=control]').boundingBox())!;
  expect(Math.abs(nameBox.y + nameBox.height / 2 - optionalBox.y - optionalBox.height / 2)).toBeLessThanOrEqual(3);
  await addSecond.press('Space');
  await expect(dialog.getByLabel('第2層の名称')).toBeHidden();
  await expect(dialog.getByRole('button', { name: '確定' })).toBeDisabled();
  await dialog.getByLabel('第1層の名称').fill('章');
  await dialog.getByRole('switch', { name: '第2層を追加', exact: true }).press('Space');
  await dialog.getByRole('switch', { name: '第3層を追加', exact: true }).press('Space');
  await dialog.getByRole('button', { name: '確定' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('第2層の名称').fill('話');
  await dialog.getByLabel('第3層の名称').fill('場面');
  await selectChoice(dialog.getByLabel('第3層の型'), '文字列');
  await dialog.getByRole('button', { name: '確定' }).click();
  await expect(dialog.getByRole('button', { name: '確定' })).toBeDisabled();
  await expect(dialog.getByLabel('第2層の名称', { exact: true })).toHaveValue('話');
  await expect(dialog.getByLabel('第3層の名称', { exact: true })).toHaveValue('場面');
  await expect(dialog.getByLabel('第3層の型（変更不可）', { exact: true })).toHaveValue('文字列');
  await dialog.getByRole('switch', { name: '第3層を削除', exact: true }).press('Space'); await dialog.getByRole('button', { name: '確定' }).click();
  await expect(dialog.getByRole('switch', { name: '第3層を追加', exact: true })).toBeVisible();
  await dialog.getByLabel('第1層の名称').fill('仮の名称');
  await dialog.getByRole('button', { name: 'キャンセル' }).click();
  await expect(dialog.getByLabel('第1層の名称', { exact: true })).toHaveValue('章');
  await expect(dialog.getByRole('button', { name: '確定' })).toBeDisabled();
  await page.locator('.extension-panel-rail [data-panel=scenario-settings]').click();
  await expect(dialog).toBeHidden();
});

test('任意入力のコメントは入力した最下層に所属し保存される', /** 任意欄、一覧と保存往復を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); await page.getByRole('button', { name: 'コメント', exact: true }).click();
  const dialog = page.getByRole('dialog'); await dialog.getByLabel('第1層の名称').fill('章');
  await dialog.getByRole('switch', { name: '第2層を追加', exact: true }).press('Space'); await dialog.getByLabel('第2層の名称').fill('話');
  await expect(dialog.getByRole('switch', { name: '第2層は任意入力', exact: true })).not.toBeChecked();
  await dialog.getByRole('switch', { name: '第3層を追加', exact: true }).press('Space'); await dialog.getByLabel('第3層の名称').fill('シーン'); await selectChoice(dialog.getByLabel('第3層の型'), '文字列');
  await dialog.getByRole('switch', { name: '第3層は任意入力', exact: true }).press('Space'); await dialog.getByRole('button', { name: '確定' }).click();
  await page.locator('.extension-panel-rail [data-panel=scenario-settings]').click();
  await clickWorld(page, 4, 5); await dialog.getByLabel('章（整数）').fill('1'); await dialog.getByLabel('話（整数）').fill('2'); await dialog.getByLabel('メモ').fill('場面なし'); await dialog.getByRole('button', { name: '確定' }).click();
  await clickWorld(page, 6, 5); await dialog.getByLabel('章（整数）').fill('1'); await dialog.getByLabel('話（整数）').fill('2'); await dialog.getByLabel('シーン（文字列）（任意）').fill('出会い'); await dialog.getByLabel('メモ').fill('場面あり'); await dialog.getByRole('button', { name: '確定' }).click();
  await page.locator('.extension-panel-rail').getByRole('button', { name: 'コメント一覧', exact: true }).click();
  const list = page.locator('.comment-list');
  const episode = list.getByText('話：2', { exact: true }).locator('..');
  await expect(episode.locator(':scope > wa-tree-item[data-entry-type=comment] > .comment-list-row')).toContainText('場面なし'); await expect(episode.locator(':scope > wa-tree-item[data-entry-type=branch] > wa-tree-item[data-entry-type=comment] > .comment-list-row')).toContainText('場面あり');
  const pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click(); const saved = await pending;
  const work = await WorkPackage.open(new Blob([new Uint8Array(await readFile((await saved.path())!))]));
  expect(work.drawingBase().scenarioLayers).toEqual([{ name: '章', type: 'integer' }, { name: '話', type: 'integer', optional: false }, { name: 'シーン', type: 'string', optional: true }]);
  const data = work.drawingBase().commentData; expect(scenarioPath(data, data.comments[0].scenarioItemId)).toEqual([1, 2]); expect(scenarioPath(data, data.comments[1].scenarioItemId)).toEqual([1, 2, '出会い']);
});

test('コメントには設定済みの全層を型に応じて入力する', /** 必須欄と型、メモの表示行数を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  await page.getByRole('button', { name: 'コメント', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('第1層の名称').fill('章');
  await dialog.getByRole('switch', { name: '第2層を追加', exact: true }).press('Space');
  await dialog.getByLabel('第2層の名称').fill('場面');
  await selectChoice(dialog.getByLabel('第2層の型'), '文字列');
  await dialog.getByRole('button', { name: '確定' }).click();
  await page.locator('.extension-panel-rail [data-panel=scenario-settings]').click();
  await clickWorld(page, 4, 5);
  const chapter = dialog.getByLabel('章（整数）'), scene = dialog.getByLabel('場面（文字列）');
  await expect(chapter).toHaveAttribute('type', 'number');
  await expect(scene).toHaveAttribute('type', 'text');
  await expect(dialog.getByLabel('メモ')).toHaveAttribute('rows', '5');
  await chapter.fill('1');
  await dialog.getByRole('button', { name: '確定' }).click();
  await expect(dialog).toBeVisible();
  expect(await scene.evaluate(/** 必須欄が未入力か確認する。@param input 入力欄 @returns 未入力か */ (input: HTMLInputElement) => input.validity.valueMissing)).toBe(true);
  await scene.fill('出会い');
  await dialog.getByLabel('メモ').fill(`  短い\nメモ  `);
  await dialog.getByRole('button', { name: '確定' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: '選択', exact: true }).click(); await clickWorld(page, 4, 5);
  await expect(page.locator('.world-selection')).toContainText('コメント：1/出会い');
  const lines = page.locator('.world-comment-preview-line');
  await expect(lines).toHaveText(['短い', 'メモ']);
  expect(await lines.nth(0).evaluate(/** 短い行が省略されないか確認する。@param node 表示行 @returns はみ出すか */ node => node.scrollWidth > node.clientWidth)).toBe(false);
  expect(await lines.nth(1).evaluate(/** 短い行が省略されないか確認する。@param node 表示行 @returns はみ出すか */ node => node.scrollWidth > node.clientWidth)).toBe(false);
  await page.locator('[data-world-command=settings]').click();
  await expect(dialog.getByLabel('章（整数）', { exact: true })).toHaveValue('1');
  await expect(dialog.getByLabel('場面（文字列）', { exact: true })).toHaveValue('出会い');
  await dialog.getByLabel('メモ').fill(`${'あああ'.repeat(20)}\nいいい\n\nうううう`);
  await dialog.getByRole('button', { name: '確定' }).click();
  await expect(lines).toHaveText(['あああ'.repeat(20), 'いいい']);
  await expect(lines.nth(0)).toHaveCSS('text-overflow', 'ellipsis');
  expect(await lines.nth(0).evaluate(/** 長い1行目だけ省略されるか確認する。@param node 表示行 @returns はみ出すか */ node => node.scrollWidth > node.clientWidth)).toBe(true);
  expect(await lines.nth(1).evaluate(/** 収まる2行目が省略されないか確認する。@param node 表示行 @returns はみ出すか */ node => node.scrollWidth > node.clientWidth)).toBe(false);
  await page.getByRole('button', { name: 'シナリオ構成' }).click();
  await expect(dialog.getByRole('switch', { name: '第2層を削除', exact: true })).toHaveCount(0);
  await page.locator('.extension-panel-rail [data-panel=scenario-settings]').click();
});

test('ワールドでScenarioとコメントを作成し保存して読み直す', /** 画面操作と保存内容を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  await page.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true }).click();
  await page.getByRole('dialog').getByLabel('作品名').fill('コメント試験');
  await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
  await page.getByRole('button', { name: 'シナリオ構成' }).click();
  await page.getByRole('dialog').getByLabel('第1層の名称').fill('章');
  await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await page.locator('.extension-panel-rail [data-panel=scenario-settings]').click();
  await page.getByRole('button', { name: 'コメント', exact: true }).click();
  await clickWorld(page, 4, 5);
  await page.getByRole('dialog').getByLabel('章（整数）').fill('3');
  await page.getByRole('dialog').getByLabel('メモ').fill('一行目\n二行目');
  const editor = page.getByRole('dialog'), supplements = editor.getByRole('group', { name: '補足', exact: true });
  await expect(supplements).toBeVisible();
  const add = supplements.getByRole('button', { name: '補足を追加' });
  for (const [index, value] of ['chapter/3.txt', '第12話でも言及', '削除する', '扉の近く', '人物の反応'].entries()) {
    await add.click(); await editor.getByRole('textbox', { name: `補足 ${index + 1}`, exact: true }).fill(value);
  }
  const textBox = (await supplements.getByRole('textbox', { name: '補足 1', exact: true }).boundingBox())!;
  const removeBox = (await supplements.getByRole('button', { name: '補足 1を削除', exact: true }).boundingBox())!;
  expect(Math.abs(textBox.y + textBox.height / 2 - removeBox.y - removeBox.height / 2)).toBeLessThan(2);
  await expect(add).toBeDisabled();
  await editor.getByRole('button', { name: '補足 3を削除' }).click();
  await expect(add).toBeEnabled();
  await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await page.getByRole('button', { name: '選択', exact: true }).click(); await clickWorld(page, 4, 5);
  await expect(page.locator('.world-selection')).toContainText('一行目');
  await page.locator('.world-header [data-world-command=undo]').click();
  await clickWorld(page, 4, 5);
  await expect(page.locator('.world-selection')).not.toContainText('一行目');
  await page.locator('.world-header [data-world-command=undo]').click();
  await page.getByRole('button', { name: 'シナリオ構成' }).click();
  await expect(page.getByRole('dialog').getByLabel('第1層の名称', { exact: true })).toHaveValue('');
  await page.locator('.extension-panel-rail [data-panel=scenario-settings]').click();
  await page.locator('.world-header [data-world-command=redo]').click();
  await page.locator('.world-header [data-world-command=redo]').click();
  await clickWorld(page, 4, 5);
  await expect(page.locator('.world-selection')).toContainText('一行目');
  await page.locator('.extension-panel-rail').getByRole('button', { name: 'コメント一覧', exact: true }).click();
  const list = page.locator('.comment-list'), chapter = list.locator('.comment-list-branch').filter({ hasText: '章：3' });
  await expect(chapter).toBeVisible();
  await clickWorld(page, 4, 5);
  await page.locator('.world-info [data-world-command=delete]').click();
  await expect(chapter).toHaveCount(0);
  await page.locator('.world-header [data-world-command=undo]').click();
  await expect(chapter).toBeVisible();
  await page.locator('.world-header [data-world-command=redo]').click();
  await expect(chapter).toHaveCount(0);
  await page.locator('.world-header [data-world-command=undo]').click();
  await expect(chapter).toBeVisible();
  await page.locator('.extension-panel-rail [data-panel=comments-list]').click(); await expect(list).toBeHidden();
  const pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click();
  const saved = await pending, bytes = await readFile((await saved.path())!);
  await expect(page.locator('.world-status')).toHaveText('作品を保存しました。');
  await page.locator('.extension-panel-rail [data-panel=comments-list]').click();
  await list.getByRole('button', { name: '位置に移動', exact: true }).click();
  await expect(page.locator('.world-selection')).toContainText('一行目');
  await expect(page.locator('.world-status')).toBeEmpty();
  const work = await WorkPackage.open(new Blob([new Uint8Array(bytes)]));
  expect(work.drawingBase().scenarioLayers).toEqual([{ name: '章', type: 'integer' }]);
  expect(work.drawingBase().commentData.comments[0]).toMatchObject({ commentTarget: 'world', position: { X: 4, Y: 5, SX: 0, SY: 0 }, memo: '一行目\n二行目', tags: ['chapter/3.txt', '第12話でも言及', '扉の近く', '人物の反応'] });
});

test('地域と間取りで初回シナリオ構成・コメント保存・一覧ジャンプを行う', /** 三モードの所属と保存往復を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  test.setTimeout(60_000);
  const { region, files } = await sampleWorkFiles();
  const world = JSON.parse(new TextDecoder().decode(files.get('world.json'))); world.scenarioLayers = [];
  files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); files.set('comments.json', new TextEncoder().encode(JSON.stringify({ scenarioItems: [], comments: [] })));
  const blob = await createPackageZip(files), work = await WorkPackage.open(blob), document = (await work.loadRegion(region)).document;
  const facility = document.facilities.find(/** 間取りを持つ施設を選ぶ。@param item 施設 @returns 間取りがあるか */ item => !!item.floorplanId)!;
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click(); await (await chooser).setFiles({ name: 'comments.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await clickWorld(page, 8, 12); await expect(page.getByRole('button', { name: '地域を編集' })).toBeEnabled(); await page.getByRole('button', { name: '地域を編集' }).click();
  await page.locator('#map-tools [data-action=comment-tool]').click(); const dialog = page.getByRole('dialog'); await expect(dialog.getByRole('heading')).toHaveText('シナリオ構成'); await dialog.getByLabel('第1層の名称').fill('話'); await dialog.getByRole('button', { name: '確定' }).click();
  await page.locator('.extension-panel-rail [data-panel=scenario-settings]').click();
  await expect(page.locator('#map-tools [data-action=comment-tool]')).toHaveClass(/active/); await expect(page.locator('#map-tools [data-tool=select]')).not.toHaveClass(/active/);
  const p = await canvasPoint(page, { x: 1.125, y: 1.125 }); await page.locator('#map-canvas').click({ position: p }); await dialog.getByLabel('話（整数）').fill('1'); await dialog.getByLabel('メモ').fill('地域コメント'); await dialog.getByRole('button', { name: '確定' }).click();
  await expect(page.locator('#selection-info')).toContainText('コメント：1');
  const progress = page.locator('#loading-dialog');
  let saved = await saveCommentFixture(page);
  await expect(progress).toBeHidden();
  expect(saved.commentData.comments[0]).toMatchObject({ commentTarget: 'region', regionId: region, position: { X: 1, Y: 1, SX: 0, SY: 0 }, memo: '地域コメント' });
  await page.locator('#map-tools [data-tool=select]').click();
  const moved = await canvasPoint(page, { x: 1.625, y: 1.625 }); await page.locator('#map-canvas').click({ position: p });
  const deleteComment = page.getByRole('button', { name: 'コメントを削除' });
  await deleteComment.click();
  await expect(deleteComment).toBeHidden();
  await page.locator('#undo').click(); await page.locator('#map-canvas').click({ position: p });
  await expect(page.locator('#selection-info')).toContainText('地域コメント');
  const canvasBox = (await page.locator('#map-canvas').boundingBox())!; await page.mouse.move(canvasBox.x + p.x, canvasBox.y + p.y); await page.mouse.down(); await page.mouse.move(canvasBox.x + moved.x, canvasBox.y + moved.y, { steps: 3 }); await page.mouse.up();
  await expect(page.locator('#selection-info')).toContainText('地域コメント');
  await selectFacility(page, facility); await enterFloorplan(page);
  await page.locator('#plan-tools [data-action=comment-tool]').click();
  await expect(page.locator('#plan-tools [data-action=comment-tool]')).toHaveClass(/active/); await expect(page.locator('#plan-tools [data-plan-tool=select]')).not.toHaveClass(/active/);
  const q = await canvasPoint(page, { x: 2.125, y: 2.125 }); await page.locator('#map-canvas').click({ position: q }); await dialog.getByLabel('話（整数）').fill('2'); await dialog.getByLabel('メモ').fill('間取りコメント'); await dialog.getByRole('button', { name: '確定' }).click();
  saved = await saveCommentFixture(page);
  await expect(progress).toBeHidden();
  expect(saved.commentData.comments[1]).toMatchObject({ commentTarget: 'floorplan', regionId: region, floorplanId: facility.floorplanId, floorId: 1, memo: '間取りコメント' });
  await page.locator('.extension-panel-rail [data-panel=comments-list]').click();
  const list = page.locator('.comment-list'); await expect(list.getByText('間取りコメント', { exact: true })).toBeVisible();
  await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  await list.locator('.comment-list-row').filter({ hasText: '間取りコメント' }).getByRole('button', { name: '位置に移動' }).click(); await expect(page.locator('#selection-info')).toContainText('コメント：2');
  await expect(page.locator('#status')).toBeEmpty();
  await list.locator('.comment-list-row').filter({ hasText: '地域コメント' }).getByRole('button', { name: '位置に移動' }).click(); await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.locator('#selection-info')).toContainText('コメント：1');
  await list.locator('.comment-list-row').filter({ hasText: '間取りコメント' }).getByRole('button', { name: '位置に移動' }).click(); await expect(page.locator('#plan-tools')).toBeVisible(); await expect(page.locator('#selection-info')).toContainText('コメント：2');
  expect(saved.commentData.comments[0].position).toEqual({ X: 1, Y: 1, SX: 2, SY: 2 });
  await page.locator('.extension-panel-rail [data-panel=comments-list]').click(); await expect(list).toBeHidden();
});
