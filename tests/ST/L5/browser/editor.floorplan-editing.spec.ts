import { pngPath } from '../../../helpers/evidence.ts';
import { facilityCells } from '../../../../src/features/map/document.ts';
import { center } from '../../../../src/utils/grid.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { setSwitch } from '../../../helpers/switch.ts';
import { returnToMap, enterFloorplan, requestFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { chooseErase, confirm, clickCell, drag, saved, applyOpeningPreset, begin, setRoom } from '../../../helpers/floorplan-editor.ts';

/** 初回引き継ぎ・壁と建具・縮小取消・保存・パンくず・方位を検証する。@param fixture 画面 @returns 検証完了 */
async function planWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await expect(page.getByRole('dialog').getByLabel(/分割数/)).toHaveCount(0); await confirm(page);
  await expect(page.locator('#map-name')).toContainText('施設'); await expect(page.locator('.level-breadcrumb [slot=trigger], .level-breadcrumb:not(:has(wa-dropdown))')).toHaveText('1階'); await expect(page.locator('#map-info dd').nth(1)).toHaveText('1 m'); await expect(page.locator('#north')).toBeDisabled(); await expect(page.locator('#north')).toHaveValue('right');
  let doc = await saved(page), plan = doc.facilities[0].floorplan!; expect(plan.site).toHaveLength(1024); expect(plan.entrances[0].side).toBe('bottom'); expect(Object.values(plan.paint)).toContain('road'); expect(plan.division).toBe(4); expect(plan.cols).toBe(10); expect(plan.rows).toBe(10);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 8, 8);
  await expect(page.locator('#division')).toHaveCount(0);
  await page.getByRole('button', { name: '壁を描く', exact: true }).click(); await drag(page, [8, 8], [24, 8]);
  doc = await saved(page); plan = doc.facilities[0].floorplan!; expect(plan.walls).toHaveLength(1); expect(plan.walls[0].end.X).toBe(6);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click(); await drag(page, [14, 8], [18, 8]);
  plan = (await saved(page)).facilities[0].floorplan!; expect(plan.fixtures).toHaveLength(1); expect(plan.fixtures[0].parentId).toBe(plan.walls[0].id);
  await expect(page.getByRole('button', { name: '始点・終点を変更' })).toHaveCount(0);
  await page.getByRole('button', { name: '選択', exact: true }).click();
  await clickCell(page, 16, 8);
  await drag(page, [14, 8], [13, 8]); await drag(page, [18, 8], [15, 8]);
  await applyOpeningPreset(page, 'door');
  plan = (await saved(page)).facilities[0].floorplan!; expect(plan.fixtures[0].configuration?.treatment).toBe('opening'); expect(plan.fixtures[0].end.SX).toBe(3);
  await page.getByRole('button', { name: '窓を置く', exact: true }).click(); await drag(page, [19, 8], [23, 8]);
  expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(2);
  await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 32 + 9 * 8, y: 32 + 8 * 8 } }); await drag(page, [24, 8], [12, 8]);
  await expect(page.getByRole('dialog')).toContainText('2個の建具'); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click();
  plan = (await saved(page)).facilities[0].floorplan!; expect(plan.fixtures).toHaveLength(2); expect(plan.walls[0].end.X).toBe(6);
  await drag(page, [24, 8], [12, 8]); await page.getByRole('dialog').getByRole('button', { name: '編集を確定', exact: true }).click();
  expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(0);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(2);
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [4, 4], [4, 20]);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click(); await drag(page, [4, 10], [4, 14]);
  const complete = await saved(page); await page.screenshot({ path: pngPath('floorplan.png') });
  const waiting = page.waitForEvent('download'); await page.getByRole('button', { name: 'PNG出力' }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); const png = await waiting; expect(png.suggestedFilename()).toMatch(/^\d{4}-\d{2}-\d{2}_試験ワールド_新しい地域マップ_施設\.png$/); expect((await readFile((await png.path())!)).readUInt32BE(16)).toBe(320);
  await returnToMap(page); await expect(page.locator('#north')).toBeEnabled(); await selectChoice(page.locator('#north'), 'bottom');
  await page.getByRole('button', { name: '街道', exact: true }).click(); await clickCell(page, 12, 12); await page.getByRole('button', { name: '選択', exact: true }).click(); await clickCell(page, 8, 8);
  await enterFloorplan(page); await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.locator('#north')).toHaveValue('bottom'); expect((await saved(page)).facilities[0].floorplan).toEqual(complete.facilities[0].floorplan);
  const file = await saved(page); await page.locator('#file').setInputFiles({ name: 'project.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(file)) }); await enterRegionFromWorld(page); await expect(page.locator('#loading-dialog')).toBeHidden(); expect(await saved(page)).toEqual(file);
  await clickCell(page, 8, 8); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText('1階');
}

/** 空白作成・作成取消・不適合拒否と再試行を検証する。@param fixture 画面 @returns 検証完了 */
async function blankWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toBeUndefined();
  await requestFloorplan(page); await selectChoice(page.getByRole('dialog').locator('select[name=inherit]'), '引き継がない'); await confirm(page);
  let plan = (await saved(page)).facilities[0].floorplan!; expect(plan.site).toHaveLength(0); expect(plan.cols).toBe(16); expect(plan.rows).toBe(16); expect(plan.entrances[0].x).toBeNull();
  await page.getByRole('button', { name: '敷地を塗る', exact: true }).click(); await clickCell(page, 8, 8); expect((await saved(page)).facilities[0].floorplan!.site).toHaveLength(16);
  await page.locator('#map-canvas').click({ position: { x: 32 + 2.5 * 32, y: 16 } }); await page.keyboard.press('Delete'); await expect(page.locator('#toast')).toContainText('削除できません');
  await chooseErase(page, 'site'); await clickCell(page, 8, 8); await expect(page.locator('#toast')).toContainText('配置できません');
  await setSwitch(page.locator('[data-erase-target=entrances]').getByRole('switch'), true); await clickCell(page, 8, 8); expect((await saved(page)).facilities[0].floorplan!.entrances).toHaveLength(0); await page.locator('#map-canvas').click({ position: { x: 32 + 2.5 * 32, y: 16 } }); await page.keyboard.press('Delete'); await expect(page.locator('#map-info')).toContainText('15 × 16');
  await page.locator('#browser-edit').click(); await page.getByRole('button', { name: '左に列を追加', exact: true }).click(); await confirm(page); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.cols).toBe(16);
}

test('施設の初回引き継ぎ・壁と建具・縮小確認・保存・方位・パンくず', planWorkflow);

test('空白間取り・初回取消・敷地編集・空白列追加削除', blankWorkflow);

/** マップ上で施設の右クリックメニューを開く。@param page 画面 @returns 完了 */
async function facilityMenu(page: Page): Promise<void> {
  await page.locator('#map-canvas').click({ position: { x: 32 + 10 * 8, y: 32 + 10 * 8 }, button: 'right' });
}

/** 全間取り削除の表示条件・取消・他施設保持・履歴・保存・新規再編集を検証する。@param fixture 画面 @returns 検証完了 */
async function deletePlanWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); await facilityMenu(page);
  await expect(page.locator('#context').getByRole('button', { name: '間取りデータを削除', exact: true })).toHaveCount(0);
  await requestFloorplan(page); await confirm(page);
  await page.getByRole('button', { name: '畳', exact: true }).click(); await clickCell(page, 8, 8);
  const project = await saved(page), original = structuredClone(project.facilities[0]), other = structuredClone(original);
  other.id = 'other-facility'; other.name = '別の施設'; other.origin.X = 6; other.label.X = 6; other.floorplan!.id = 'other-plan'; project.facilities.push(other);
  await page.locator('#file').setInputFiles({ name: 'two-plans.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(project)) });
  await enterRegionFromWorld(page); await expect(page.locator('#loading-dialog')).toBeHidden();
  await facilityMenu(page); await page.locator('#context').getByRole('button', { name: '間取りデータを削除', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('1階（1F）だけでなく、この施設の間取りデータをすべて削除します');
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); expect(await saved(page)).toEqual(project);
  await facilityMenu(page); await page.locator('#context').getByRole('button', { name: '間取りデータを削除', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '間取りデータを削除', exact: true }).click();
  const deleted = await saved(page); expect(deleted.facilities[0].floorplan).toBeUndefined(); expect(deleted.facilities[0].name).toBe(original.name); expect(deleted.facilities[0].cells).toEqual(original.cells); expect(deleted.facilities[1]).toEqual(other);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(project);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect(await saved(page)).toEqual(deleted);
  await page.locator('#file').setInputFiles({ name: 'deleted.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(deleted)) }); await enterRegionFromWorld(page); await expect(page.locator('#loading-dialog')).toBeHidden();
  await facilityMenu(page); await expect(page.locator('#context').getByRole('button', { name: '間取りデータを削除', exact: true })).toHaveCount(0);
  await requestFloorplan(page); await expect(page.getByRole('dialog').locator('select[name=inherit]').locator('option')).toContainText(['引き継ぐ', '引き継がない']); await selectChoice(page.getByRole('dialog').locator('select[name=inherit]'), '引き継がない'); await confirm(page);
  const recreated = await saved(page); expect(recreated.facilities[0].floorplan!.id).not.toBe(original.floorplan!.id); expect(recreated.facilities[0].floorplan!.site).toHaveLength(0); expect(recreated.facilities[1]).toEqual(other);
}

test('施設の全間取り削除・確認取消・他施設保持・Undo／Redo・保存・再作成', deletePlanWorkflow);

/** 敷地制限・境界塀・門の両端操作・逆向き配置・Undoを検証する。@param fixture 画面 @returns 検証完了 */
async function constructionWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [4, 4], [40, 4]);
  await expect(page.locator('#toast')).toContainText('敷地外'); expect((await saved(page)).facilities[0].floorplan!.walls).toHaveLength(0);
  await drag(page, [4, 4], [36, 4]);
  await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click(); await drag(page, [36, 4], [40, 4]);
  expect((await saved(page)).facilities[0].floorplan!.walls[0].end.X).toBe(9);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 40, 8); expect(Object.keys((await saved(page)).facilities[0].floorplan!.floors)).toHaveLength(0);
  await page.getByRole('button', { name: '敷地を塗る', exact: true }).click(); await clickCell(page, 36, 4);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 36, 4); expect(Object.keys((await saved(page)).facilities[0].floorplan!.floors)).toHaveLength(16);
  const protectedPlan = (await saved(page)).facilities[0].floorplan!;
  await chooseErase(page, 'site'); await clickCell(page, 36, 4); await expect(page.locator('#toast')).toContainText('消去範囲');
  const partiallyErased = (await saved(page)).facilities[0].floorplan!; expect(partiallyErased.floors).toEqual(protectedPlan.floors);
  // 新規塗りと既存敷地の重複数を固定せず、消去対象の床と敷地が保護されることを確認する。
  for (const at of Object.keys(protectedPlan.floors)) expect(partiallyErased.site).toContain(at);
  expect(partiallyErased.site).toEqual(protectedPlan.site);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click(); await drag(page, [8, 4], [16, 4]);
  let fixture = (await saved(page)).facilities[0].floorplan!.fixtures[0]; expect(fixture.start.X).toBe(1); expect(fixture.end.X).toBe(3);
  await page.getByRole('button', { name: '選択', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 32 + 12 * 8, y: 32 + 4 * 8 } });
  await drag(page, [8, 4], [6, 4]); await drag(page, [16, 4], [18, 4]);
  fixture = (await saved(page)).facilities[0].floorplan!.fixtures[0]; expect(fixture.start.SX).toBe(2); expect(fixture.end.SX).toBe(2);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.fixtures[0].end.X).toBe(3);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click(); await drag(page, [23, 4], [20, 4]);
  expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(2);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click(); await drag(page, [10, 4], [14, 4]);
  await expect(page.locator('#toast')).toContainText('重なる'); expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(2);
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [4, 24], [4, 4]);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click(); await drag(page, [4, 20], [4, 12]);
  await page.getByRole('button', { name: '選択', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 32 + 4 * 8, y: 32 + 16 * 8 } });
  await drag(page, [4, 20], [4, 22]); await drag(page, [4, 12], [4, 10]);
  const plan = (await saved(page)).facilities[0].floorplan!, gate = plan.fixtures[2]; expect(gate.start.Y).toBe(-1); expect(gate.start.SY).toBe(2); expect(gate.end.Y).toBe(-4); expect(gate.end.SY).toBe(2);
  await page.screenshot({ path: pngPath('gate-endpoints.png') });
}

test('敷地外建築を拒否・敷地拡張・消去制限・門の始点終点と両端編集', constructionWorkflow);

/** 両モード共通の地形・線路・駅を敷地外で編集し、保存と履歴を確認する。@param fixture 画面 @returns 検証完了 */
async function environmentWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await selectChoice(page.getByRole('dialog').locator('select[name=inherit]'), '引き継がない'); await confirm(page); const parent = await saved(page);
  for (const [name, x] of [['その他の道', 28], ['街道', 32], ['水域', 36], ['森林・林', 40], ['土', 44], ['石垣', 48]] as [string, number][]) { await page.getByRole('button', { name, exact: true }).click(); await clickCell(page, x, 8); }
  await page.locator('#brush-size').fill('1'); await clickCell(page, 52, 8); await page.locator('#brush-size').fill('2'); await clickCell(page, 54, 8); await page.locator('#brush-size').fill('4');
  let plan = (await saved(page)).facilities[0].floorplan!; expect(plan.paint['28,8']).toBe('street'); expect(plan.paint['32,8']).toBe('road'); expect(plan.paint['36,8']).toBe('water'); expect(plan.paint['40,8']).toBe('forest'); expect(plan.paint['44,8']).toBe('earth'); expect(plan.paint['48,8']).toBe('stone'); expect(plan.paint['53,8']).toBeUndefined(); expect(plan.paint['55,9']).toBe('stone'); expect(plan.paint['56,8']).toBeUndefined(); expect(plan.floors).toEqual({}); expect(plan.site).not.toContain('28,8');
  await page.getByRole('button', { name: '線路を描く', exact: true }).click(); await clickCell(page, 20, 20); await clickCell(page, 24, 20); await page.keyboard.press('Enter');
  plan = (await saved(page)).facilities[0].floorplan!; expect(plan.trackLines).toHaveLength(1);
  await page.getByRole('button', { name: '駅を置く', exact: true }).click(); await clickCell(page, 32, 8); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '表示を設定', exact: true }).click();
  await page.getByRole('dialog').getByLabel('名称', { exact: true }).fill('庭前駅');
  await page.getByRole('dialog').getByLabel('フォントサイズ（4〜72）').fill('20'); await confirm(page);
  await drag(page, [36, 12], [37, 13]); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.stations[0].cells).toHaveLength(36); expect(plan.stations[0].fontSize).toBe(20);
  await page.getByRole('button', { name: '駅を置く', exact: true }).dragTo(page.locator('#map-canvas'), { targetPosition: { x: 32 + 40.5 * 8, y: 32 + 8.5 * 8 } }); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  plan = (await saved(page)).facilities[0].floorplan!; expect(plan.stations).toHaveLength(2); const beforeMove = structuredClone(plan);
  await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click(); await drag(page, [33.5, 9.5], [37.5, 9.5]); await expect(page.locator('#toast')).toContainText('重なる'); expect((await saved(page)).facilities[0].floorplan).toEqual(beforeMove);
  await drag(page, [33.5, 9.5], [34.5, 9.5]); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.stations[0].origin.SX).toBe(1); expect(plan.stations).toHaveLength(2);
  const stationBeforeLabel = structuredClone(plan.stations[0]); await page.keyboard.down('Meta'); await drag(page, [34.5, 9.5], [35.5, 9.5]); await page.keyboard.up('Meta'); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.stations[0].origin).toEqual(stationBeforeLabel.origin); expect(plan.stations[0].label.X * 4 + plan.stations[0].label.SX).toBe(stationBeforeLabel.label.X * 4 + stationBeforeLabel.label.SX + 1);
  const movedLabel = plan.stations[0].label;
  await page.getByRole('button', { name: '名称を中央に戻す', exact: true }).click();
  const resizedCenter = center(facilityCells(stationBeforeLabel, plan.division), plan.division);
  expect(resizedCenter).not.toEqual(stationBeforeLabel.label);
  expect((await saved(page)).facilities[0].floorplan!.stations[0].label).toEqual(resizedCenter);
  await page.locator('#undo').click();
  expect((await saved(page)).facilities[0].floorplan!.stations[0].label).toEqual(movedLabel);
  await clickCell(page, 34, 9);
  await page.getByRole('button', { name: '形状を変更', exact: true }).click(); await expect(page.locator('#brush-size')).toHaveValue('4'); await page.locator('#brush-size').fill('1'); await clickCell(page, 33, 14);
  await page.getByRole('button', { name: '形状を確定', exact: true }).click();
  expect((await saved(page)).facilities[0].floorplan!.stations[0].cells).toHaveLength(37);
  await page.getByRole('button', { name: '形状を変更', exact: true }).click();
  await page.locator('#brush-size').fill('1');
  await page.getByRole('group', { name: '形状変更パレット' }).getByRole('button', { name: '消しゴム', exact: true }).click();
  await clickCell(page, 33, 14);
  await page.getByRole('button', { name: '形状を確定', exact: true }).click();
  expect((await saved(page)).facilities[0].floorplan!.stations[0].cells).toHaveLength(36);
  await chooseErase(page, 'tracks'); await page.locator('#brush-size').fill('4'); await clickCell(page, 22, 20); const beforeErase = (await saved(page)).facilities[0].floorplan!; expect(beforeErase.trackLines).toHaveLength(0); expect(beforeErase.stations).toHaveLength(2);
  await chooseErase(page, 'terrain'); await clickCell(page, 44, 8); expect((await saved(page)).facilities[0].floorplan!.paint['44,8']).toBeUndefined(); await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(beforeErase);
  await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click();
  await clickCell(page, 44, 8);
  const terrainActions = page.locator('#selection-actions');
  await expect(terrainActions.locator('wa-button')).toHaveText(['名称範囲に変換', '地形を削除']);
  await terrainActions.getByRole('button', { name: '地形を削除', exact: true }).click();
  const cleared = (await saved(page)).facilities[0].floorplan!;
  expect(cleared.paint['44,8']).toBeUndefined(); expect(cleared.paint['48,8']).toBe(beforeErase.paint['48,8']);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(beforeErase);
  await page.screenshot({ path: pngPath('floorplan-environment.png') });
  const doc = await saved(page); expect(doc.paint).toEqual(parent.paint); expect(doc.tracks).toEqual(parent.tracks); expect(doc.facilities).toHaveLength(1);
  await page.locator('#file').setInputFiles({ name: 'landscape.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page); await expect(page.locator('#loading-dialog')).toBeHidden(); expect(await saved(page)).toEqual(doc);
}

test('間取りの地形6種・敷地外・分割ブラシ・線路と駅・編集と保存', environmentWorkflow);

/** 部屋中心の3段階と倍率を通常の出力操作で照合する。@param fixture 画面 @returns 完了 */
async function centeredRoomPNG({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '壁を描く', exact: true }).click();
  const corners: [number,number][] = [[8,8],[16,8],[16,16],[8,16]];
  for (let i = 0; i < corners.length; i++) await drag(page,corners[i],corners[(i+1)%4]);
  await setRoom(page,10,10,'客間');
  for (const [size, zoom, width] of [['近傍',100,384],['周辺',100,768],['広域',100,1152],['近傍',200,768]] as const) {
    await page.getByRole('button',{name:'PNG出力',exact:true}).click();
    const dialog = page.getByRole('dialog',{name:'PNG出力'});
    await selectChoice(dialog.locator('select[name=mode]'),'選択物を中央');
    const summary = dialog.getByRole('switch', {name:'描画範囲の概要を含める'});
    await expect(summary).not.toBeChecked();
    await setSwitch(dialog.getByRole('switch', {name:'コンパスを表示する'}), size === '近傍');
    const includeSummary = size === '周辺';
    await setSwitch(summary,includeSummary);
    await selectChoice(dialog.locator('select[name=size]'),size);
    await dialog.getByRole('spinbutton',{name:'倍率（%）'}).fill(String(zoom));
    const waiting = page.waitForEvent('download');
    await confirm(page);
    const bytes = await readFile((await (await waiting).path())!);
    expect(bytes.readUInt32BE(16)).toBe(width);
    expect(bytes.readUInt32BE(20)).toBe(width + (includeSummary ? 48 : 0));
  }
}
test('選択した部屋を中央に近傍・周辺・広域と指定倍率でPNGへ出力',centeredRoomPNG);
