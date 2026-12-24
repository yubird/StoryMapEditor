/**
 * @file 部屋の移動とコピーで共有壁や側壁に付随する建具の扱い、移動先との結合や取消を確認する。
 * @see [部屋群の移動・コピー・鏡面](../../../../docs/specs/L5/editor.move-room.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { test, expect, type Page } from '@playwright/test';
import { confirm, clickCell, drag, saved, begin, setRoom } from '../../../helpers/floorplan-editor.ts';

/** 閉塞部屋を修飾キーで移動する。@param page 画面 @returns 完了 */
async function dragRoom(page: Page): Promise<void> {
  await page.keyboard.down('Meta'); await page.keyboard.down('Shift'); await drag(page, [5.5, 5.5], [13.5, 13.5]); await page.keyboard.up('Shift'); await page.keyboard.up('Meta');
}

/** 部屋移動の半透明表示・共有壁選択・マージ・取消・履歴を確認する。@param fixture 画面 @returns 検証完了 */
async function roomWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '壁', exact: true }).click();
  for (const [a, b] of [[[4, 4], [12, 4]], [[12, 4], [12, 8]], [[12, 8], [4, 8]], [[4, 8], [4, 4]], [[8, 8], [8, 4]], [[16, 16], [16, 12]]] as [number[], number[]][]) await drag(page, a as [number, number], b as [number, number]);
  await page.getByRole('button', { name: '戸', exact: true }).click(); await drag(page, [8, 7], [8, 5]);
  await page.getByRole('button', { name: '畳', exact: true }).click(); await clickCell(page, 5, 5, true); await clickCell(page, 9, 5, true);
  await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click();
  await setRoom(page, 5, 5, '左室'); await setRoom(page, 9, 5, '右室');
  const original = (await saved(page)).facilities[0].floorplan!;
  await dragRoom(page); await expect(page.getByRole('dialog')).toContainText('共有壁は1区間');
  await expect(page.getByRole('switch', { name: '共有する壁をコピーする' })).toBeChecked(); await expect(page.getByRole('switch', { name: '設置先の壁にマージする' })).not.toBeChecked();
  await page.screenshot({ path: pngPath('room-preview-dialog.png') });
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  await dragRoom(page); await page.getByRole('dialog').getByRole('button', { name: '配置を確定' }).click(); await expect(page.locator('#toast')).toContainText('マージ'); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  await dragRoom(page); await page.getByRole('switch', { name: '設置先の壁にマージする' }).press('Space'); await page.getByRole('dialog').getByRole('button', { name: '配置を確定' }).click();
  const moved = (await saved(page)).facilities[0].floorplan!; expect(moved.floors['13,13']).toBe('tatami'); expect(moved.floors['5,5']).toBeUndefined(); expect(moved.fixtures).toHaveLength(2); expect(moved.fixtures[0].id).not.toBe(moved.fixtures[1].id);
  await page.screenshot({ path: pngPath('room-moved.png') });
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  await dragRoom(page); await page.getByRole('switch', { name: '共有する壁をコピーする' }).press('Space'); await page.getByRole('switch', { name: '設置先の壁にマージする' }).press('Space'); await page.getByRole('dialog').getByRole('button', { name: '配置を確定' }).click(); expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(1);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  await page.locator('#map-canvas').click({ position: { x: 32 + 18.5 * 8, y: 32 + 18.5 * 8 }, modifiers: ['Meta', 'Shift'] }); await expect(page.locator('#toast')).toHaveText('選択位置に登録済みの部屋がありません。'); await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('閉塞部屋の移動・共有壁コピー・移動先マージ・取消と履歴', roomWorkflow);

/** 閉じた敷地と廊下に接する部屋では、区切り壁のみ残して側壁と建具を移動する。@param fixture 画面 @returns 検証完了 */
async function partitionWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page); await page.getByRole('button', { name: '壁', exact: true }).click();
  for (const [a, b] of [[[4, 4], [24, 4]], [[24, 4], [24, 24]], [[24, 24], [4, 24]], [[4, 24], [4, 4]], [[8, 8], [12, 8]], [[12, 8], [12, 16]], [[12, 16], [8, 16]], [[8, 16], [8, 8]], [[8, 12], [12, 12]], [[4, 8], [8, 8]], [[4, 16], [8, 16]]] as [number[], number[]][]) await drag(page, a as [number, number], b as [number, number]);
  await page.getByRole('button', { name: '畳', exact: true }).click(); await clickCell(page, 9, 9); await clickCell(page, 9, 13);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 5, 9); await clickCell(page, 5, 13);
  await page.getByRole('button', { name: '戸', exact: true }).click(); await drag(page, [8, 13], [8, 15]);
  await page.getByRole('button', { name: '窓', exact: true }).click(); await drag(page, [12, 13], [12, 15]);
  await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click();
  await setRoom(page, 9, 9, '上の部屋'); await setRoom(page, 9, 13, '下の部屋');
  const original = (await saved(page)).facilities[0].floorplan!;
  for (const operation of ['共有壁を残す', '共有壁を移動', '部屋ごとコピー']) {
    await page.keyboard.down('Meta'); await page.keyboard.down('Shift'); await drag(page, [9.5, 13.5], [9.5, 19.5]); await page.keyboard.up('Shift'); await page.keyboard.up('Meta');
    await expect(page.getByRole('dialog')).toContainText('共有壁は1区間');
    const copyWhole = operation === '部屋ごとコピー', copy = operation !== '共有壁を移動';
    if (!copy) { await page.getByRole('switch', { name: '共有する壁をコピーする' }).press('Space'); await expect(page.getByRole('dialog')).toContainText('「上の部屋」は境界が変わるため'); }
    if (copyWhole) { await selectChoice(page.getByRole('dialog').getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), 'コピー'); await expect(page.getByRole('switch', { name: '共有する壁をコピーする' })).toBeHidden(); }
    await page.getByRole('dialog').getByRole('button', { name: '配置を確定' }).click();
    const plan = (await saved(page)).facilities[0].floorplan!; expect(plan.floors['9,13']).toBe(copyWhole ? 'tatami' : undefined); expect(plan.floors['9,19']).toBe('tatami'); expect(plan.floors['9,9']).toBe('tatami'); expect(plan.floors['5,13']).toBe('wood'); expect(plan.fixtures).toHaveLength(copyWhole ? 4 : 2); expect(plan.rooms).toHaveLength(copyWhole ? 3 : copy ? 2 : 1);
    let hasPartition = false;
    for (const w of plan.walls) {
      const ax = w.start.X * 4 + w.start.SX, ay = w.start.Y * 4 + w.start.SY, bx = w.end.X * 4 + w.end.SX, by = w.end.Y * 4 + w.end.SY;
      if (ay === 12 && by === 12 && Math.min(ax, bx) === 8 && Math.max(ax, bx) === 12) hasPartition = true;
      if (!copyWhole && ax === bx && (ax === 8 || ax === 12)) expect(Math.min(ay, by) < 16 && Math.max(ay, by) > 12).toBe(false);
    }
    expect(hasPartition).toBe(copy);
    await page.screenshot({ path: pngPath(`partition-${operation}.png`) });
    await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  }
}

test('部屋間の区切りだけコピー・廊下と敷地に接する連続側壁は建具と移動', partitionWorkflow);
