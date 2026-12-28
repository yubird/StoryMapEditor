/**
 * @file 地域の駅と線路の配置・消去と保存後の状態を確認する。
 * @see [地域・間取りの線路編集](../../../../docs/specs/L5/editor.track-lines.md)
 */
import { createDocument } from '../../../../src/features/map/document.ts';
import { point } from '../../../../src/utils/grid.ts';
import { downloadWork, openSavedWork, openFixture } from '../../../helpers/editor-workspace.ts';
import { selectFacility, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { chooseErase, startMap, clickCell, confirm, saved, dragCells, readSavedModel } from '../../../helpers/region-editor.ts';

/** 線路線と駅の自由配置・移動・形状・保存を検証する。@param fixture 画面 @returns 検証完了 */
async function railWorkflow({ page }: { page: Page }): Promise<void> {
  await startMap(page); await page.getByRole('button', { name: '駅', exact: true }).click(); await clickCell(page, 8, 8); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  expect((await saved(page)).facilities[0].entrances).toEqual([]);
  await page.getByRole('button', { name: '出入り口の設定', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '出入り口を追加', exact: true }).click(); await confirm(page);
  expect((await saved(page)).facilities[0].entrances).toEqual([{ x: .5, y: 1, side: 'bottom', automatic: true }]);
  await page.getByRole('button', { name: '出入り口の設定', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'メインの出入り口を削除', exact: true }).click(); await confirm(page);
  expect((await saved(page)).facilities[0].entrances).toEqual([]);
  await page.getByRole('button', { name: '表示を設定', exact: true }).click(); await page.getByRole('dialog').locator('input[name=name]').fill('京橋駅'); await confirm(page);
  await dragCells(page, [8, 8], [16, 8]); const moved = await saved(page); expect(moved.facilities[0].kind).toBe('station'); expect(moved.facilities[0].origin.X).toBe(4);
  await page.getByRole('button', { name: '施設', exact: true }).click(); await clickCell(page, 24, 8); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await selectFacility(page, moved.facilities[0]); await dragCells(page, [16, 8], [24, 8]); await expect(page.locator('#toast')).toContainText('他の施設と重なる');
  expect((await saved(page)).facilities[0]).toEqual(moved.facilities[0]);
  await page.getByRole('button', { name: '形状を変更', exact: true }).click(); await clickCell(page, 15, 8); await page.getByRole('button', { name: '形状を確定' }).click();
  const shaped = await saved(page); expect(shaped.facilities[0].cells).toContain('-1,0');
  await page.getByRole('button', { name: '線路', exact: true }).click(); await clickCell(page, 8, 20); await clickCell(page, 28, 20); await page.keyboard.press('Enter');
  const rails = await saved(page); expect(rails.trackLines).toHaveLength(1); expect(rails.facilities[0].name).toBe('京橋駅');
  await chooseErase(page, 'tracks'); await clickCell(page, 20, 20);
  const savedWork = await downloadWork(page);
  const erased = await readSavedModel(savedWork); expect(erased.trackLines).toHaveLength(0); expect(erased.facilities).toEqual(rails.facilities);
  await openSavedWork(page, savedWork, 'rails.smepkg');
  await enterRegionFromWorld(page);
  expect(await saved(page)).toEqual(erased);
}

test('線路線と駅の自由配置・衝突拒否・形状・消去・保存', railWorkflow);
/** 既存の未接続線を再接続し、取消・履歴・保存への反映を確認する。@param fixture 画面 @returns 検証完了 */
async function reconnectWorkflow({page}:{page:Page}):Promise<void>{
  const doc=createDocument(32,32);
  doc.trackLines=[
    {id:'main',start:point(4,12,4),end:point(28,12,4)},
    {id:'branch',start:point(16,12,4),end:point(16,24,4)},
  ];
  await page.goto('/');
  await openFixture(page,doc,'junction.smepkg');
  await enterRegionFromWorld(page);
  const button=page.getByRole('button',{name:'線路の再接続',exact:true});
  await button.click();
  const dialog=page.getByRole('dialog',{name:'線路の再接続'});
  await expect(dialog).toContainText(/端点の接続\s*1か所/);
  await dialog.getByRole('button',{name:'キャンセル'}).click();
  expect((await saved(page)).trackLines).toEqual(doc.trackLines);
  await button.click();
  await confirm(page);
  const updated=(await saved(page)).trackLines!;
  expect(updated[1].startConnection).toEqual({trackId:'main'});
  await button.click();
  await expect(page.locator('#toast')).toContainText('再接続できる端点や統合できる区間はありません');
  await page.getByRole('button',{name:'戻す',exact:true}).click();
  expect((await saved(page)).trackLines).toEqual(doc.trackLines);
  await page.getByRole('button',{name:'やり直す',exact:true}).click();
  expect((await saved(page)).trackLines).toEqual(updated);
}
test('線路の再接続で未接続のT字を確認・取消・確定し、再実行とUndo／Redo後の保存を確認する',reconnectWorkflow);
/** 枝線の先端を横切る本線を後から描く。@param fixture 画面 @returns 検証完了 */
async function branchBeforeMain({page}:{page:Page}):Promise<void>{
  await startMap(page);
  await page.getByRole('button',{name:'線路',exact:true}).click();
  await clickCell(page,16,24);
  await clickCell(page,16,12);
  await page.keyboard.press('Enter');
  await clickCell(page,4,12);
  await clickCell(page,28,12);
  await page.keyboard.press('Enter');
  const lines=(await saved(page)).trackLines!;
  expect(lines).toHaveLength(2);
  expect(lines[0].endConnection).toEqual({trackId:lines[1].id});
  await page.getByRole('button',{name:'戻す',exact:true}).click();
  const undone=(await saved(page)).trackLines!;
  expect(undone).toHaveLength(1);
  expect(undone[0].endConnection).toBeUndefined();
}
test('枝線の後から本線を描くと端点がつながり、Undoで元の枝線だけに戻る',branchBeforeMain);
