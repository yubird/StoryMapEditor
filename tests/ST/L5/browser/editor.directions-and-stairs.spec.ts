/**
 * @file 行き先の設置・移動と、道幅や下地に応じた段差の編集を確認する。
 * @see [文字表示と行き先の設定](../../../../docs/specs/L5/editor.text-settings.md)
 * @see [地形ブラシ](../../../../docs/specs/L5/editor.terrain.md)
 */
import { downloadWork, openSavedWork, openFixture } from '../../../helpers/editor-workspace.ts';
import { dragCells, saved, readSavedModel } from '../../../helpers/region-editor.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { setSwitch } from '../../../helpers/switch.ts';
import { enterFloorplan, enterRegionFromWorld, selectFacility } from "../../../helpers/canvas.ts";
import { test, expect, type Page } from '@playwright/test';
import { addFacility, createDocument } from '../../../../src/features/map/document.ts';
import { standard } from '../../../../src/features/lights/model.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { key, rectangle } from '../../../../src/utils/grid.ts';
import type { MapDocument } from '../../../../src/models/map.ts';

/** テスト用の圧縮文書を開く。@param page 画面 @param doc 文書 @returns 完了 */
async function load(page: Page, doc: MapDocument): Promise<void> {
  await page.goto('/');
  await openFixture(page, doc, 'directions-and-stairs.smepkg');
  await enterRegionFromWorld(page);
}
/** 消しゴムの対象を選ぶ。@param page 画面 @param targets 対象 @returns 完了 */
async function eraser(page: Page, targets: string[]): Promise<void> {
  await page.getByRole('button', { name: '消しゴム', exact: true }).click();
  for (const input of await page.locator('[data-erase-target]').all()) await setSwitch(input.getByRole('switch'), targets.includes((await input.getAttribute('data-erase-target'))!));
}
/** 分割セルの中心をクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function clickCell(page: Page, x: number, y: number): Promise<void> {
  await page.locator('#map-canvas').click({ position: { x: 32 + (x + .5) * 8, y: 32 + (y + .5) * 8 } });
}
/** 行き先をドラッグする。@param page 画面 @param from 元の分割セル @param to 移動先 @returns 完了 */
async function drag(page: Page, from: number[], to: number[]): Promise<void> {
  const box = (await page.locator('#map-canvas').boundingBox())!;
  await page.mouse.move(box.x + 32 + (from[0] + .5) * 8, box.y + 32 + (from[1] + .5) * 8); await page.mouse.down();
  await page.mouse.move(box.x + 32 + (to[0] + .5) * 8, box.y + 32 + (to[1] + .5) * 8, { steps: 5 }); await page.mouse.up();
}
/** 行き先の新規設定を取り消し、再入力した表示属性が一手で確定することを確認する。@param fixture 画面 @returns 完了 */
async function directionSettings({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(16, 16);
  doc.paint['16,16'] = 'street';
  await load(page, doc);
  await page.getByRole('button', { name: '行き先', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const name = dialog.getByLabel('名称', { exact: true });
  const size = dialog.getByLabel('フォントサイズ（8〜72）');
  const writing = dialog.getByLabel('文字方向', { exact: true });
  const toggle = dialog.getByRole('switch', { name: '行き先を常に表示' });
  const side = dialog.getByLabel('表示位置', { exact: true });
  const gap = dialog.getByRole('spinbutton', { name: 'オフセット量' });
  const confirm = dialog.getByRole('button', { name: '確定', exact: true });
  const undo = page.getByRole('button', { name: '戻す', exact: true });

  await clickCell(page, 1, 1);
  await expect(page.locator('#toast')).toContainText('塗りのある場所');
  await expect(dialog).toHaveCount(0);
  await clickCell(page, 16, 16);
  await name.fill('取消');
  await setSwitch(toggle, true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(undo).toBeDisabled();

  await clickCell(page, 16, 16);
  await name.fill('　 ');
  await confirm.click();
  await expect(page.locator('#toast')).toContainText('行き先を入力');
  await expect(undo).toBeDisabled();
  await clickCell(page, 16, 16);
  await expect(name).toHaveValue('');
  await expect(size).toHaveValue('20');
  await expect(writing).toHaveValue('横書き');
  await expect(toggle).not.toBeChecked();
  await expect(side).toHaveValue('右');
  await expect(gap).toHaveValue('0');
  await name.fill('  京へ  ');
  await size.fill('32');
  await selectChoice(writing, '縦書き');
  await setSwitch(toggle, true);
  await selectChoice(side, '左');
  await gap.fill('7');
  await confirm.click();
  const placed = (await saved(page)).directions;
  expect(placed).toHaveLength(1);
  expect(placed[0]).toMatchObject({
    name: '京へ', fontSize: 32, writing: 'vertical', showLabel: true, labelSide: 'left', labelGap: 7,
    position: { X: 4, Y: 4, SX: .5, SY: .5 }, warning: false,
  });
  await undo.click();
  expect((await saved(page)).directions).toEqual([]);
  await page.locator('#redo').click();
  const work = await downloadWork(page);
  expect((await readSavedModel(work)).directions).toEqual(placed);
  await page.goto('/');
  await openSavedWork(page, work, 'directions-and-stairs.smepkg');
  await enterRegionFromWorld(page);
  expect((await saved(page)).directions).toEqual(placed);
}
test('行き先を表示設定と一緒に設置し、取消・空白名・Undo/Redo・保存再読込を確認する', directionSettings);

/** 設置・名称変更・警告・拒否と移動解除・消去・履歴・保存を操作する。@param fixture 画面 @returns 完了 */
async function directionWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(16, 16); for (const at of rectangle({ x: 4, y: 4 }, { x: 23, y: 23 })) doc.paint[at] = 'earth';
  for (const at of rectangle({ x: 19, y: 19 }, { x: 21, y: 21 })) doc.paint[at] = 'water'; addFacility(doc, 4, 1);
  await load(page, doc); await page.getByRole('button', { name: '行き先', exact: true }).click();
  for (const at of [[1, 1], [20, 20], [17, 5]]) { await clickCell(page, ...at as [number, number]); await expect(page.locator('#toast')).toContainText('塗りのある場所'); await expect(page.getByRole('dialog')).toHaveCount(0); }
  await clickCell(page, 8, 8); await page.getByRole('dialog').locator('input[name=name]').fill('藤井宿へ'); await page.getByRole('button', { name: '確定', exact: true }).click();
  let result = await saved(page); expect(result.directions).toHaveLength(1); expect(result.directions[0].position).toEqual({ X: 2, Y: 2, SX: .5, SY: .5 });
  await clickCell(page, 8, 8); await page.getByRole('dialog').locator('input[name=name]').fill('西大寺へ'); await page.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: 'その他の道', exact: true }).click(); await clickCell(page, 8, 8); expect((await saved(page)).directions[0].warning).toBe(true);
  await page.locator('#undo').click(); expect((await saved(page)).directions[0].warning).toBe(false); await page.locator('#redo').click();
  await page.getByRole('button', { name: '選択', exact: true }).click();
  const canvas = page.locator('#map-canvas'); await canvas.hover({ position: { x: 100, y: 100 } }); await expect(page.locator('#direction-tooltip')).toContainText('西大寺へ'); await expect(page.locator('#direction-tooltip')).toContainText('⚠️');
  await drag(page, [8, 8], [20, 20]); result = await saved(page); expect(result.directions[0].warning).toBe(true); expect(result.directions[0].position.X).toBe(2);
  await drag(page, [8, 8], [12, 12]); result = await saved(page); expect(result.directions[0].warning).toBe(false); expect(result.directions[0].position).toEqual({ X: 3, Y: 3, SX: .5, SY: .5 });
  await drag(page, [12, 12], [8, 12]);
  const savedWork = await downloadWork(page);
  result = await readSavedModel(savedWork); expect(result.directions[0].position.X).toBe(2);
  await page.goto('/');
  await openSavedWork(page, savedWork, 'directions-and-stairs.smepkg');
  await enterRegionFromWorld(page);
  expect((await saved(page)).directions).toEqual(result.directions);
  await page.screenshot({ path: pngPath('region-directions.png') });
  await page.getByRole('button', { name: '施設', exact: true }).click(); await clickCell(page, 8, 12); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  const covered = await saved(page); expect(covered.directions[0].warning).toBe(false); expect(covered.directions[0].position).toEqual(result.directions[0].position);
  await page.locator('#undo').click(); expect((await saved(page)).directions).toEqual(result.directions);
  await eraser(page, ['directions']); await clickCell(page, 8, 12); expect((await saved(page)).directions).toEqual([]);
  await page.locator('#undo').click(); expect((await saved(page)).directions).toEqual(result.directions);
  await page.locator('#redo').click(); expect((await saved(page)).directions).toEqual([]);
}
test('行き先の設置・改名・警告・ドラッグ・拒否・消しゴム・保存とUndo/Redo', directionWorkflow);

/** 小数ポインタ位置から辺中央へ設置し、交差点へ移動して保存と履歴を確認する。@param fixture 画面 @returns 完了 */
async function snapWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(16, 16);
  for (const at of rectangle({ x: 4, y: 4 }, { x: 23, y: 23 })) doc.paint[at] = 'road';
  await load(page, doc); await page.getByRole('button', { name: '行き先', exact: true }).click();
  for (const at of [[3, 12], [25, 12], [12, 3], [12, 25]]) {
    await page.locator('#map-canvas').click({ position: { x: 32 + at[0] * 8, y: 32 + at[1] * 8 } });
    await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.locator('#toast')).toContainText('塗りのある場所');
  }
  await page.locator('#map-canvas').click({ position: { x: 32 + 8.07 * 8, y: 32 + 8.48 * 8 } });
  await page.getByRole('dialog').locator('input[name=name]').fill('中央へ'); await page.getByRole('button', { name: '確定', exact: true }).click();
  const edge = { X: 2, Y: 2, SX: 0, SY: .5 }; expect((await saved(page)).directions[0].position).toEqual(edge);
  await page.getByRole('button', { name: '選択', exact: true }).click();
  const box = (await page.locator('#map-canvas').boundingBox())!;
  await page.mouse.move(box.x + 32 + 8 * 8, box.y + 32 + 8.5 * 8); await page.mouse.down();
  await page.mouse.move(box.x + 32 + 12.05 * 8, box.y + 32 + 12.03 * 8, { steps: 5 }); await page.mouse.up();
  const intersection = { X: 3, Y: 3, SX: 0, SY: 0 }; expect((await saved(page)).directions[0].position).toEqual(intersection);
  await page.locator('#undo').click(); expect((await saved(page)).directions[0].position).toEqual(edge);
  await page.locator('#redo').click(); expect((await saved(page)).directions[0].position).toEqual(intersection);
  await expect(page.locator('#division')).toHaveCount(0);
  const savedWork = await downloadWork(page);
  expect((await readSavedModel(savedWork)).directions[0].position).toEqual(intersection);
  await page.goto('/');
  await openSavedWork(page, savedWork, 'directions-and-stairs.smepkg');
  await enterRegionFromWorld(page);
  expect((await saved(page)).directions[0].position).toEqual(intersection);
}
test('行き先を辺中央へ設置し交差点へドラッグ・Undo/Redo・4分割と保存', snapWorkflow);

/** 2m幅の街道と道に丸を重ね、左右へのはみ出しと保存を確認する。@param fixture 画面 @returns 完了 */
async function narrowRoadWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(16, 16);
  for (let y = 4; y <= 20; y++) doc.paint[key(8, y)] = 'road';
  for (let x = 4; x <= 20; x++) doc.paint[key(x, 24)] = 'street';
  await load(page, doc); await page.getByRole('button', { name: '行き先', exact: true }).click();
  await clickCell(page, 8, 8); await page.getByRole('dialog').locator('input[name=name]').fill('細い街道'); await page.getByRole('button', { name: '確定', exact: true }).click();
  await clickCell(page, 12, 24); await page.getByRole('dialog').locator('input[name=name]').fill('細い道'); await page.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '選択', exact: true }).click();
  const box = (await page.locator('#map-canvas').boundingBox())!;
  for (const [from, to] of [[[8.5, 8.5], [9, 12]], [[9, 12], [8, 16]]]) {
    await page.mouse.move(box.x + 32 + from[0] * 8, box.y + 32 + from[1] * 8); await page.mouse.down();
    await page.mouse.move(box.x + 32 + to[0] * 8, box.y + 32 + to[1] * 8, { steps: 5 }); await page.mouse.up();
    const result = await saved(page); expect(result.directions[0].warning).toBe(false);
    expect(result.directions[0].position).toEqual({ X: Math.floor(to[0] / 4), Y: Math.floor(to[1] / 4), SX: to[0] % 4, SY: to[1] % 4 });
  }
  const savedWork = await downloadWork(page);
  const result = await readSavedModel(savedWork); expect(result.directions).toHaveLength(2); expect(result.directions[1].warning).toBe(false);
  await page.goto('/');
  await openSavedWork(page, savedWork, 'directions-and-stairs.smepkg');
  await enterRegionFromWorld(page);
  expect((await saved(page)).directions).toEqual(result.directions);
}
test('2m幅の街道・道への設置と左右にはみ出す移動・保存', narrowRoadWorkflow);

/** 廃止した上塗り操作を表示せず、新しい線路と駅を独立して扱う。@param fixture 画面 @returns 完了 */
async function pointWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(16, 16); addFacility(doc, 1, 1, 'station');
  await load(page, doc); await expect(page.getByRole('button', { name: 'ポイントを上塗り', exact: true })).toHaveCount(0); await expect(page.getByRole('button', { name: '複線を上塗り', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '線路', exact: true }).click(); await clickCell(page, 12, 12); await clickCell(page, 24, 16); await page.keyboard.press('Enter');
  await page.locator('[data-action=tracks-apply]').click();
  const result = await saved(page); expect(result.trackLines).toHaveLength(1); expect(result.facilities[0].kind).toBe('station');
  await eraser(page, ['terrain']); await clickCell(page, 12, 12); expect((await saved(page)).trackLines).toEqual(result.trackLines);
}
test('複線・ポイント上塗りを廃止し、地形消去で線路を残す', pointWorkflow);

/** 両モードの段差ツールと間取りでの保存・履歴・消去を確認する。@param fixture 画面 @returns 完了 */
async function terrainStepsWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(16, 16), facility = addFacility(doc, 3, 3);
  facility.floorplan = createFloorplan(doc, facility, false);
  for (const at of rectangle({ x: 4, y: 4 }, { x: 7, y: 7 })) facility.floorplan.paint[at] = 'street';
  await load(page, doc);
  await expect(page.locator('#map-tools').getByRole('button', { name: '段差', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '選択', exact: true }).click();
  await page.locator('#map-canvas').click({ position: { x: 140, y: 140 }, button: 'right' });
  await page.locator('#context').getByRole('button', { name: '間取りを編集', exact: true }).click();
  await page.locator('#plan-tools [data-plan-tool="stairs"]').click();
  await selectChoice(page.locator('#stairs-direction'), 'vertical'); await drag(page, [4, 4], [7, 7]);
  let result = await saved(page); expect(Object.keys(result.facilities[0].floorplan!.stairs!)).toHaveLength(16);
  expect(result.facilities[0].floorplan!.stairs!['5,5']).toBe('vertical');
  await page.locator('#undo').click(); expect((await saved(page)).facilities[0].floorplan!.stairs ?? {}).toEqual({});
  await page.locator('#redo').click(); expect((await saved(page)).facilities[0].floorplan!.stairs!['5,5']).toBe('vertical');
  await eraser(page, ['stairs']); await clickCell(page, 5, 5);
  result = await saved(page); expect(result.facilities[0].floorplan!.stairs?.['5,5']).toBeUndefined();
  expect(result.facilities[0].floorplan!.paint['5,5']).toBe('street');
}
test('間取りの段差の上塗り・履歴・個別消去', terrainStepsWorkflow);

for (const mode of ['地域', '間取り1階']) {
  for (const terrain of ['street', 'forest'] as const) {
    const outcome = terrain === 'street' ? '街道上の光源と重なる範囲全体を拒否する' : '森の光源を除いて街道に段差を描く';
    test(mode + 'の段差操作：' + outcome, /** 光源の下地に応じた段差の判定と保存結果を検証する。@param fixture 画面 @returns 完了 */
      async ({ page }) => {
        const doc = createDocument(16, 16, 4);
        const facility = mode === '間取り1階' ? addFacility(doc, 3, 3) : undefined;
        if (facility) facility.floorplan = createFloorplan(doc, facility, false);
        const view = facility?.floorplan ?? doc;
        const cells = rectangle({ x: 4, y: 4 }, { x: 7, y: 7 });
        for (const at of cells) view.paint[at] = 'street';
        view.paint['5,5'] = terrain;
        view.lights = [{ ...standard, id: crypto.randomUUID(), cell: { x: 5, y: 5 }, edges: [], insets: {} }];
        await load(page, doc);
        if (facility) {
          await selectFacility(page, facility, doc.division);
          await enterFloorplan(page);
          await page.locator('#plan-tools [data-plan-tool="stairs"]').click();
          await drag(page, [4, 4], [7, 7]);
        } else {
          await page.getByRole('button', { name: '段差', exact: true }).click();
          await dragCells(page, [4, 4], [7, 7]);
        }
        if (terrain === 'street') await expect(page.locator('#status')).toHaveText('光源に重なる位置には段差を配置できません。');
        const result = await saved(page);
        const actual = facility ? result.facilities[0].floorplan! : result;
        expect(actual.paint).toEqual(view.paint);
        expect(actual.lights).toEqual(view.lights);
        const expected = new Set(cells);
        if (terrain === 'street') expected.clear();
        else expected.delete('5,5');
        expect(new Set(Object.keys(actual.stairs ?? {}))).toEqual(expected);
      });
  }
}
