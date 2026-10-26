import { planShape } from '../src/features/floorplan/render-cache.ts';
import { gunzipSync, gzipSync } from 'node:zlib';
import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { VIEW_MARGIN } from '../src/features/canvas/viewport.ts';
import type { MapDocument } from '../src/models/map.ts';

/** 共通消しゴムの対象を一つだけ選ぶ。@param page 画面 @param target 消去対象 @returns 設定完了 */
async function chooseErase(page: Page, target: string): Promise<void> {
  await page.getByRole('button', { name: '消しゴム', exact: true }).click();
  for (const input of await page.locator('[data-erase-target]').all()) await input.setChecked((await input.getAttribute('data-erase-target')) === target);
}

/** 入力を確定する。@param page 画面 @returns 完了 */
async function confirm(page: Page): Promise<void> {
  await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  if (await page.locator('#plan-tools').isVisible()) await page.locator('#stage').evaluate(
    /** 座標指定の操作に合わせて間取りの左上を表示する。@param stage スクロール領域 @param margin 表示余白 @returns なし */
    (stage, margin) => { stage.scrollTo(margin, margin); }, VIEW_MARGIN);
}
/** 分割セルをクリックする。@param page 画面 @param x 列 @param y 行 @param shift 細かい編集 @returns 完了 */
async function clickCell(page: Page, x: number, y: number, shift = false): Promise<void> {
  await page.locator('#map-canvas').click({ position: { x: 32 + (x + .5) * 8, y: 32 + (y + .5) * 8 }, modifiers: shift ? ['Shift'] : [] });
}
/** グリッド交点間をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page: Page, a: [number, number], b: [number, number]): Promise<void> {
  const box = (await page.locator('#map-canvas').boundingBox())!;
  await page.mouse.move(box.x + 32 + a[0] * 8, box.y + 32 + a[1] * 8); await page.mouse.down(); await page.mouse.move(box.x + 32 + b[0] * 8, box.y + 32 + b[1] * 8, { steps: 8 }); await page.mouse.up();
}
/** プロジェクト全体を保存して読む。@param page 画面 @returns 保存文書 */
async function saved(page: Page): Promise<MapDocument> {
  const waiting = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const download = await waiting; return JSON.parse(gunzipSync(await readFile((await download.path())!)).toString('utf8')) as MapDocument;
}
/** 新規マップを作り施設から初回間取りダイアログを開く。@param page 画面 @returns 完了 */
async function begin(page: Page): Promise<void> {
  await page.goto('/'); await page.getByRole('button', { name: '新規マップ', exact: true }).click(); await confirm(page);
  await page.locator('#north').selectOption('right');
  await page.getByRole('button', { name: '街道', exact: true }).click(); await clickCell(page, 8, 12);
  await page.getByRole('button', { name: '施設を置く／ドラッグ' }).click(); await clickCell(page, 8, 8);
  await page.locator('#map-canvas').click({ position: { x: 32 + 10 * 8, y: 32 + 10 * 8 }, button: 'right' });
  await page.locator('#context').getByRole('button', { name: '間取りの編集', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '履歴を破棄して切り替える', exact: true }).click();
}
/** 未作成状態は編集できず、キャンセルでも領域を生成しない。@param fixture 画面 @returns 検証完了 */
async function emptyWorkflow({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await expect(page.locator('#map-canvas')).toBeHidden(); await page.screenshot({ path: 'test-results/empty-map.png' }); await expect(page.getByRole('button', { name: '保存', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '新規マップ', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); await expect(page.locator('#map-canvas')).toBeHidden();
  await page.getByRole('button', { name: '新規マップを作成', exact: true }).click(); await confirm(page); await expect(page.locator('#map-info')).toContainText('8m / 基準セル'); await expect(page.locator('#map-canvas')).toBeVisible();
  await page.screenshot({ path: 'test-results/phase2-map.png' });
}
/** 初回引き継ぎ・壁と建具・縮小取消・保存・パンくず・方位を検証する。@param fixture 画面 @returns 検証完了 */
async function planWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await expect(page.locator('#map-name')).toContainText('新しい地域マップ > 施設 > 1階'); await expect(page.locator('#map-info')).toContainText('1m / 基準セル'); await expect(page.locator('#north')).toBeDisabled(); await expect(page.locator('#north')).toHaveValue('right');
  let doc = await saved(page), plan = doc.facilities[0].floorplan!; expect(plan.site).toHaveLength(1024); expect(plan.entrances[0].side).toBe('bottom'); expect(Object.values(plan.paint)).toContain('road'); expect(plan.division).toBe(4); expect(plan.cols).toBe(10); expect(plan.rows).toBe(10);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 8, 8, true);
  await page.locator('#division').selectOption('2'); await expect(page.locator('#toast')).toContainText('再配置不可'); await expect(page.locator('#division')).toHaveValue('4');
  await page.getByRole('button', { name: '壁を描く', exact: true }).click(); await drag(page, [8, 8], [24, 8]);
  doc = await saved(page); plan = doc.facilities[0].floorplan!; expect(plan.walls).toHaveLength(1); expect(plan.walls[0].end.X).toBe(6);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click(); await drag(page, [14, 8], [18, 8]);
  plan = (await saved(page)).facilities[0].floorplan!; expect(plan.fixtures).toHaveLength(1); expect(plan.fixtures[0].parentId).toBe(plan.walls[0].id);
  await page.getByRole('button', { name: '始点・終点・素材を変更', exact: true }).click();
  await page.getByRole('dialog').locator('input[name=start]').fill('1.25'); await page.getByRole('dialog').locator('input[name=end]').fill('1.75'); await page.getByRole('dialog').locator('select[name=material]').selectOption('襖'); await confirm(page);
  plan = (await saved(page)).facilities[0].floorplan!; expect(plan.fixtures[0].material).toBe('襖'); expect(plan.fixtures[0].end.SX).toBe(3);
  await page.getByRole('button', { name: '窓を置く', exact: true }).click(); await drag(page, [19, 8], [23, 8]);
  expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(2);
  await page.locator('#plan-tools').getByRole('button', { name: '選択・編集', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 32 + 9 * 8, y: 32 + 8 * 8 } }); await drag(page, [24, 8], [12, 8]);
  await expect(page.getByRole('dialog')).toContainText('2個の建具'); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click();
  plan = (await saved(page)).facilities[0].floorplan!; expect(plan.fixtures).toHaveLength(2); expect(plan.walls[0].end.X).toBe(6);
  await drag(page, [24, 8], [12, 8]); await page.getByRole('dialog').getByRole('button', { name: '編集を確定', exact: true }).click();
  expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(0);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(2);
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [4, 4], [4, 20]);
  await page.getByRole('button', { name: '門を置く', exact: true }).click(); await drag(page, [4, 10], [4, 14]);
  const complete = await saved(page); await page.screenshot({ path: 'test-results/floorplan.png' });
  const waiting = page.waitForEvent('download'); await page.getByRole('button', { name: 'PNG出力' }).click(); const png = await waiting; expect(png.suggestedFilename()).toContain('施設-1階.png'); expect((await readFile((await png.path())!)).readUInt32BE(16)).toBe(320);
  await page.locator('#map-name').getByRole('button', { name: '新しい地域マップ', exact: true }).click(); await expect(page.locator('#north')).toBeEnabled(); await page.locator('#north').selectOption('bottom');
  await page.getByRole('button', { name: '街道', exact: true }).click(); await clickCell(page, 12, 12); await page.getByRole('button', { name: '選択・編集', exact: true }).click(); await clickCell(page, 8, 8);
  await page.getByRole('button', { name: '間取りの編集', exact: true }).click(); await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.locator('#north')).toHaveValue('bottom'); expect((await saved(page)).facilities[0].floorplan).toEqual(complete.facilities[0].floorplan);
  const file = await saved(page); await page.locator('#file').setInputFiles({ name: 'project.storymap', mimeType: 'application/x-storymap', buffer: gzipSync(JSON.stringify(file)) }); await expect(page.locator('#status')).toContainText('読み込みました'); expect(await saved(page)).toEqual(file);
  await clickCell(page, 8, 8); await page.getByRole('button', { name: '間取りの編集', exact: true }).click(); await expect(page.locator('#map-name')).toContainText('1階');
}
/** 空白作成・作成取消・不適合拒否と再試行を検証する。@param fixture 画面 @returns 検証完了 */
async function blankWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toBeUndefined();
  await page.getByRole('button', { name: '間取りの編集', exact: true }).click(); await page.getByRole('dialog').locator('select[name=inherit]').selectOption('引き継がない'); await confirm(page);
  let plan = (await saved(page)).facilities[0].floorplan!; expect(plan.site).toHaveLength(0); expect(plan.cols).toBe(16); expect(plan.rows).toBe(16); expect(plan.entrances[0].x).toBeNull();
  await page.getByRole('button', { name: '敷地を塗る', exact: true }).click(); await clickCell(page, 8, 8); expect((await saved(page)).facilities[0].floorplan!.site).toHaveLength(16);
  await page.locator('#map-canvas').click({ position: { x: 32 + 2.5 * 32, y: 16 } }); await page.keyboard.press('Delete'); await expect(page.locator('#toast')).toContainText('削除できません');
  await chooseErase(page, 'site'); await clickCell(page, 8, 8); await expect(page.locator('#toast')).toContainText('配置できません');
  await page.locator('[data-erase-target=entrance-main]').check(); await clickCell(page, 8, 8); expect((await saved(page)).facilities[0].floorplan!.entrances).toHaveLength(0); await page.locator('#map-canvas').click({ position: { x: 32 + 2.5 * 32, y: 16 } }); await page.keyboard.press('Delete'); await expect(page.locator('#map-info')).toContainText('15列');
  await page.locator('#browser-edit').click(); await page.getByRole('button', { name: '左に列を追加', exact: true }).click(); await confirm(page); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.cols).toBe(16);
}
test('起動時はマップ未作成、作成取消と縮尺選択', emptyWorkflow);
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
  await page.locator('#context').getByRole('button', { name: '間取りの編集', exact: true }).click(); await confirm(page);
  await page.getByRole('button', { name: '畳', exact: true }).click(); await clickCell(page, 8, 8);
  const project = await saved(page), original = structuredClone(project.facilities[0]), other = structuredClone(original);
  other.id = 'other-facility'; other.name = '別の施設'; other.origin.X = 6; other.label.X = 6; other.floorplan!.id = 'other-plan'; project.facilities.push(other);
  await page.locator('#file').setInputFiles({ name: 'two-plans.storymap', mimeType: 'application/x-storymap', buffer: gzipSync(JSON.stringify(project)) });
  await expect(page.locator('#status')).toContainText('読み込みました');
  await facilityMenu(page); await page.locator('#context').getByRole('button', { name: '間取りデータを削除', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('1階（1F）だけでなく、この施設の間取りデータをすべて削除します');
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); expect(await saved(page)).toEqual(project);
  await facilityMenu(page); await page.locator('#context').getByRole('button', { name: '間取りデータを削除', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '間取りデータを削除', exact: true }).click();
  const deleted = await saved(page); expect(deleted.facilities[0].floorplan).toBeUndefined(); expect(deleted.facilities[0].name).toBe(original.name); expect(deleted.facilities[0].cells).toEqual(original.cells); expect(deleted.facilities[1]).toEqual(other);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(project);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect(await saved(page)).toEqual(deleted);
  await page.locator('#file').setInputFiles({ name: 'deleted.storymap', mimeType: 'application/x-storymap', buffer: gzipSync(JSON.stringify(deleted)) }); await expect(page.locator('#status')).toContainText('読み込みました');
  await facilityMenu(page); await expect(page.locator('#context').getByRole('button', { name: '間取りデータを削除', exact: true })).toHaveCount(0);
  await page.locator('#context').getByRole('button', { name: '間取りの編集', exact: true }).click(); await expect(page.getByRole('dialog')).toContainText('施設の形状・道への接続'); await page.getByRole('dialog').locator('select[name=inherit]').selectOption('引き継がない'); await confirm(page);
  const recreated = await saved(page); expect(recreated.facilities[0].floorplan!.id).not.toBe(original.floorplan!.id); expect(recreated.facilities[0].floorplan!.site).toHaveLength(0); expect(recreated.facilities[1]).toEqual(other);
}
test('施設の全間取り削除・確認取消・他施設保持・Undo／Redo・保存・再作成', deletePlanWorkflow);

/** 敷地制限・境界塀・門の両端操作・逆向き配置・Undoを検証する。@param fixture 画面 @returns 検証完了 */
async function constructionWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [4, 4], [40, 4]);
  await expect(page.locator('#toast')).toContainText('敷地外'); expect((await saved(page)).facilities[0].floorplan!.walls).toHaveLength(0);
  await drag(page, [4, 4], [36, 4]);
  await page.locator('#plan-tools').getByRole('button', { name: '選択・編集', exact: true }).click(); await drag(page, [36, 4], [40, 4]);
  expect((await saved(page)).facilities[0].floorplan!.walls[0].end.X).toBe(9);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 40, 8); expect(Object.keys((await saved(page)).facilities[0].floorplan!.floors)).toHaveLength(0);
  await page.getByRole('button', { name: '敷地を塗る', exact: true }).click(); await clickCell(page, 36, 4);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 36, 4); expect(Object.keys((await saved(page)).facilities[0].floorplan!.floors)).toHaveLength(16);
  await chooseErase(page, 'site'); await clickCell(page, 36, 4); await expect(page.locator('#toast')).toContainText('消去範囲'); expect((await saved(page)).facilities[0].floorplan!.site).toHaveLength(1040);
  await page.getByRole('button', { name: '門を置く', exact: true }).click(); await drag(page, [8, 4], [16, 4]);
  let fixture = (await saved(page)).facilities[0].floorplan!.fixtures[0]; expect(fixture.start.X).toBe(1); expect(fixture.end.X).toBe(3);
  await page.getByRole('button', { name: '選択・編集', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 32 + 12 * 8, y: 32 + 4 * 8 } });
  await drag(page, [8, 4], [6, 4]); await drag(page, [16, 4], [18, 4]);
  fixture = (await saved(page)).facilities[0].floorplan!.fixtures[0]; expect(fixture.start.SX).toBe(2); expect(fixture.end.SX).toBe(2);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.fixtures[0].end.X).toBe(3);
  await page.getByRole('button', { name: '門を置く', exact: true }).click(); await drag(page, [23, 4], [20, 4]);
  expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(2);
  await page.getByRole('button', { name: '門を置く', exact: true }).click(); await drag(page, [10, 4], [14, 4]);
  await expect(page.locator('#toast')).toContainText('重なる'); expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(2);
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [4, 24], [4, 4]);
  await page.getByRole('button', { name: '門を置く', exact: true }).click(); await drag(page, [4, 20], [4, 12]);
  await page.getByRole('button', { name: '選択・編集', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 32 + 4 * 8, y: 32 + 16 * 8 } });
  await drag(page, [4, 20], [4, 22]); await drag(page, [4, 12], [4, 10]);
  const plan = (await saved(page)).facilities[0].floorplan!, gate = plan.fixtures[2]; expect(gate.start.Y).toBe(-1); expect(gate.start.SY).toBe(2); expect(gate.end.Y).toBe(-4); expect(gate.end.SY).toBe(2);
  await page.screenshot({ path: 'test-results/gate-endpoints.png' });
}
test('敷地外建築を拒否・敷地拡張・消去制限・門の始点終点と両端編集', constructionWorkflow);

/** 壁上の分割区間の中央をShiftクリックする。@param page 画面 @param x 列位置 @param y 行位置 @returns 完了 */
async function eraseSegment(page: Page, x: number, y: number): Promise<void> {
  await page.locator('#map-canvas').click({ position: { x: 32 + x * 8, y: 32 + y * 8 }, modifiers: ['Shift'] });
}
/** 旧データのはみ出し消去・建具位置維持・途中分割・確認取消と履歴を検証する。@param fixture 画面 @returns 検証完了 */
async function eraseWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page); const doc = await saved(page), plan = doc.facilities[0].floorplan!;
  plan.walls.push({ id: 'old-fence', kind: 'fence', start: { X: 0, SX: 3, Y: 1, SY: 0 }, end: { X: 6, SX: 1, Y: 1, SY: 0 } });
  plan.fixtures.push({ id: 'gate', parentId: 'old-fence', kind: 'gate', start: { X: 1, SX: 1, Y: 0, SY: 0 }, end: { X: 2, SX: 1, Y: 0, SY: 0 }, materialId: 'wood-gate', material: '木門', transparency: 0 });
  await page.locator('#file').setInputFiles({ name: 'overhanging.storymap', mimeType: 'application/x-storymap', buffer: gzipSync(JSON.stringify(doc)) }); await expect(page.locator('#status')).toContainText('読み込みました');
  await clickCell(page, 8, 8); await page.getByRole('button', { name: '間取りの編集', exact: true }).click();
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await eraseSegment(page, 3.5, 4);
  let edited = (await saved(page)).facilities[0].floorplan!; expect(edited.walls[0].start).toEqual({ X: 1, SX: 0, Y: 1, SY: 0 }); expect(edited.fixtures[0].start).toEqual({ X: 1, SX: 0, Y: 0, SY: 0 });
  await eraseSegment(page, 24.5, 4); edited = (await saved(page)).facilities[0].floorplan!; expect(edited.walls[0].end).toEqual({ X: 6, SX: 0, Y: 1, SY: 0 });
  await eraseSegment(page, 6.5, 4); edited = (await saved(page)).facilities[0].floorplan!; expect(edited.walls).toHaveLength(2); expect(edited.fixtures[0].parentId).toBe(edited.walls[1].id); expect(edited.fixtures[0].start).toEqual({ X: 0, SX: 1, Y: 0, SY: 0 });
  await eraseSegment(page, 8.5, 4); await expect(page.getByRole('dialog')).toContainText('1個の建具'); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(edited);
  await eraseSegment(page, 8.5, 4); await page.getByRole('dialog').getByRole('button', { name: '削除', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(0);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(edited);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.walls).toHaveLength(1);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(edited);
}
test('Shiftクリックで塀・壁を1区間消去・建具位置保持・途中分割・確認・Undo／Redo', eraseWorkflow);

/** PNG出力を読み取る。@param page 画面 @returns PNGバイト列 */
async function pngBytes(page: Page): Promise<Buffer> {
  const waiting = page.waitForEvent('download'); await page.getByRole('button', { name: 'PNG出力' }).click(); const download = await waiting; return readFile((await download.path())!);
}
/** 圧縮方式によらずPNGの画素を比較する。@param page 画面 @param before 前画像 @param after 後画像 @returns 画素差の数と最初の位置 */
async function pixelDifference(page: Page, before: Buffer, after: Buffer): Promise<{ count: number; first: number; maxDelta: number }> {
  return page.evaluate(compareImages, [before.toString('base64'), after.toString('base64')]);
  /** PNGを復号してRGBA画素を比較する。@param images Base64画像2枚 @returns 差分画素数と先頭位置 */
  async function compareImages(images: string[]): Promise<{ count: number; first: number; maxDelta: number }> {
    const data: Uint8ClampedArray[] = [];
    for (const image of images) {
      const binary = atob(image), bytes = new Uint8Array(binary.length); for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' })), canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); data.push(ctx.getImageData(0, 0, canvas.width, canvas.height).data); bitmap.close();
    }
    let count = 0, first = -1, maxDelta = 0;
    for (let i = 0; i < data[0].length; i += 4) if (data[0][i] !== data[1][i] || data[0][i + 1] !== data[1][i + 1] || data[0][i + 2] !== data[1][i + 2] || data[0][i + 3] !== data[1][i + 3]) { if (first < 0) first = i / 4; count++; for (let c = 0; c < 4; c++) maxDelta = Math.max(maxDelta, Math.abs(data[0][i + c] - data[1][i + c])); }
    return { count, first, maxDelta };
  }
}
/** ユーザ操作による接続・確認取消・見た目維持・再カット・履歴を検証する。@param fixture 画面 @returns 検証完了 */
async function extensionWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [4, 4], [12, 4]);
  await page.getByRole('button', { name: '門を置く', exact: true }).click(); await drag(page, [6, 4], [10, 4]);
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [12, 4], [20, 4]);
  let before = (await saved(page)).facilities[0].floorplan!; expect(before.walls).toHaveLength(2);
  await page.getByRole('button', { name: '門を置く', exact: true }).click(); await drag(page, [14, 4], [18, 4]); before = (await saved(page)).facilities[0].floorplan!;
  const image = await pngBytes(page);
  await page.getByRole('button', { name: '塀・壁を接続', exact: true }).click(); await expect(page.getByRole('dialog')).toContainText('2面の連続する塀・壁が存在します。接続しますか？'); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(before);
  await page.getByRole('button', { name: '塀・壁を接続', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '接続', exact: true }).click();
  const after = (await saved(page)).facilities[0].floorplan!; expect(after.walls).toHaveLength(1); expect(after.walls[0].id).toBe(before.walls[0].id); expect(after.walls[0].end.X).toBe(5); expect(after.fixtures[0]).toEqual(before.fixtures[0]); expect(after.fixtures[1].parentId).toBe(after.walls[0].id); expect(after.fixtures[1].start.X).toBe(2); expect(after.fixtures[1].start.SX).toBe(2); expect(await pixelDifference(page, image, await pngBytes(page))).toEqual({ count: 0, first: -1, maxDelta: 0 });
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(before);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(after);
  await page.getByRole('button', { name: 'カット', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 32 + 12 * 8, y: 32 + 4 * 8 } }); expect((await saved(page)).facilities[0].floorplan!.walls).toHaveLength(2);
  await page.getByRole('button', { name: '塀・壁を接続', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '接続', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(after);
}
test('壁・塀をボタンで接続・確認取消・PNG見た目維持・建具保持・カット再接続・Undo／Redo', extensionWorkflow);

/** Commandを押して建具上からも壁をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function moveWall(page: Page, a: [number, number], b: [number, number]): Promise<void> {
  await page.keyboard.down('Meta'); await drag(page, a, b); await page.keyboard.up('Meta');
}
/** 壁移動・全建具追従・交差取消・平行間隔制限・カットと素材選択を検証する。@param fixture 画面 @returns 検証完了 */
async function wallEditingWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '壁を描く', exact: true }).click(); await drag(page, [4, 8], [20, 8]);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click(); await drag(page, [6, 8], [10, 8]);
  await page.getByRole('button', { name: '窓を置く', exact: true }).click(); await drag(page, [14, 8], [18, 8]);
  await page.locator('#plan-tools').getByRole('button', { name: '選択・編集', exact: true }).click(); const before = (await saved(page)).facilities[0].floorplan!;
  await drag(page, [12, 8], [12, 12]); let plan = (await saved(page)).facilities[0].floorplan!; expect(plan.walls[0].start.Y).toBe(3); expect(plan.fixtures).toEqual(before.fixtures);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(before); await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [4, 20], [20, 20]);
  await page.getByRole('button', { name: '門を置く', exact: true }).click(); await drag(page, [6, 20], [10, 20]);
  await page.locator('#plan-tools').getByRole('button', { name: '選択・編集', exact: true }).click(); const gate = (await saved(page)).facilities[0].floorplan!.fixtures[2]; await drag(page, [12, 20], [12, 18]); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.walls[1].start.SY).toBe(2); expect(plan.fixtures[2]).toEqual(gate);
  await page.getByRole('button', { name: '壁を描く', exact: true }).click(); await drag(page, [12, 14], [12, 22]);
  const crossed = (await saved(page)).facilities[0].floorplan!; await page.locator('#plan-tools').getByRole('button', { name: '選択・編集', exact: true }).click(); await moveWall(page, [8, 12], [8, 16]);
  await expect(page.locator('#toast')).toContainText('横切る'); expect((await saved(page)).facilities[0].floorplan).toEqual(crossed);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await moveWall(page, [12, 12], [12, 20]); await expect(page.locator('#toast')).toContainText('1セル'); plan = (await saved(page)).facilities[0].floorplan!;
  const movingId = before.walls[0].id; const moving = plan.walls.find(matchesMoving)!; expect(moving.start.Y).toBe(4); expect(moving.start.SY).toBe(1); expect(plan.fixtures.slice(0, 2)).toEqual(before.fixtures);
  /** 最初の壁を照合する。@param wall 壁 @returns 対象か */
  function matchesMoving(wall: { id: string }): boolean { return wall.id === movingId; }
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [6, 17], [10, 17]); await expect(page.locator('#toast')).toContainText('1セル'); expect((await saved(page)).facilities[0].floorplan).toEqual(plan);
  await page.locator('#plan-tools').getByRole('button', { name: '選択・編集', exact: true }).click();
  await page.locator('#map-canvas').click({ position: { x: 32 + 8 * 8, y: 32 + 17 * 8 } }); await page.getByRole('button', { name: '始点・終点・素材を変更', exact: true }).click();
  await expect(page.getByRole('dialog').locator('input[name=material]')).toHaveCount(0); await page.getByRole('dialog').locator('select[name=material]').selectOption('襖'); await confirm(page);
  plan = (await saved(page)).facilities[0].floorplan!; expect(plan.fixtures[0].materialId).toBe('fusuma');
  await page.getByRole('button', { name: 'カット', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 32 + 8 * 8, y: 32 + 17 * 8 } }); await expect(page.locator('#toast')).toContainText('建具の途中');
  await page.locator('#map-canvas').click({ position: { x: 32 + 12 * 8, y: 32 + 17 * 8 } }); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.walls).toHaveLength(3);
  const right = plan.walls[2], cutWindow = plan.fixtures[1]; expect(cutWindow.parentId).toBe(right.id); expect(cutWindow.start.SX).toBe(2);
  await page.locator('#plan-tools').getByRole('button', { name: '選択・編集', exact: true }).click(); await moveWall(page, [16, 17], [16, 14]); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.walls[2].start.Y).toBe(3); expect(plan.walls[2].start.SY).toBe(2); expect(plan.fixtures[1]).toEqual(cutWindow); expect(plan.walls[1].start.SY).toBe(1);
  await moveWall(page, [16, 14], [8, 14]); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.walls[2].start.X).toBe(1); expect(plan.fixtures[1]).toEqual(cutWindow); await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('#map-canvas').click({ position: { x: 32 + 8 * 8, y: 32 + 14 * 8 } }); await page.getByRole('button', { name: '始点・終点・素材を変更', exact: true }).click(); await page.getByRole('dialog').locator('select[name=material]').selectOption('格子窓'); await confirm(page);
  plan = (await saved(page)).facilities[0].floorplan!; expect(plan.fixtures[1].materialId).toBe('lattice-window');
  await page.screenshot({ path: 'test-results/wall-move-cut.png' });
  const file = await saved(page); await page.locator('#file').setInputFiles({ name: 'moved-cut.storymap', mimeType: 'application/x-storymap', buffer: gzipSync(JSON.stringify(file)) }); await expect(page.locator('#status')).toContainText('読み込みました'); expect(await saved(page)).toEqual(file);
}
test('壁・塀の通常ドラッグ移動・建具追従・交差取消・間隔制限・カット・素材選択・保存', wallEditingWorkflow);

/** 閉塞した領域を部屋として登録する。@param page 画面 @param x セルX @param y セルY @param name 部屋名 @returns 完了 */
async function setRoom(page: Page, x: number, y: number, name: string): Promise<void> {
  await page.getByRole('button', { name: '部屋を設定', exact: true }).click(); await clickCell(page, x, y);
  await page.getByRole('dialog').locator('input[name=name]').fill(name); await confirm(page);
}
/** 閉塞部屋を修飾キーで移動する。@param page 画面 @returns 完了 */
async function dragRoom(page: Page): Promise<void> {
  await page.keyboard.down('Meta'); await page.keyboard.down('Shift'); await drag(page, [5.5, 5.5], [13.5, 13.5]); await page.keyboard.up('Shift'); await page.keyboard.up('Meta');
}
/** 部屋移動の半透明表示・共有壁選択・マージ・取消・履歴を確認する。@param fixture 画面 @returns 検証完了 */
async function roomWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '壁を描く', exact: true }).click();
  for (const [a, b] of [[[4, 4], [12, 4]], [[12, 4], [12, 8]], [[12, 8], [4, 8]], [[4, 8], [4, 4]], [[8, 8], [8, 4]], [[16, 16], [16, 12]]] as [number[], number[]][]) await drag(page, a as [number, number], b as [number, number]);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click(); await drag(page, [8, 7], [8, 5]);
  await page.getByRole('button', { name: '畳', exact: true }).click(); await clickCell(page, 5, 5, true); await clickCell(page, 9, 5, true);
  await page.locator('#plan-tools').getByRole('button', { name: '選択・編集', exact: true }).click();
  await setRoom(page, 5, 5, '左室'); await setRoom(page, 9, 5, '右室');
  const original = (await saved(page)).facilities[0].floorplan!;
  await dragRoom(page); await expect(page.getByRole('dialog')).toContainText('共有壁は1区間');
  await expect(page.getByRole('checkbox', { name: '共有する壁をコピーする' })).toBeChecked(); await expect(page.getByRole('checkbox', { name: '設置先の壁にマージする' })).not.toBeChecked();
  await page.screenshot({ path: 'test-results/room-preview-dialog.png' });
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  await dragRoom(page); await page.getByRole('dialog').getByRole('button', { name: '配置を確定' }).click(); await expect(page.locator('#toast')).toContainText('マージ'); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  await dragRoom(page); await page.getByRole('checkbox', { name: '設置先の壁にマージする' }).check(); await page.getByRole('dialog').getByRole('button', { name: '配置を確定' }).click();
  const moved = (await saved(page)).facilities[0].floorplan!; expect(moved.floors['13,13']).toBe('tatami'); expect(moved.floors['5,5']).toBeUndefined(); expect(moved.fixtures).toHaveLength(2); expect(moved.fixtures[0].id).not.toBe(moved.fixtures[1].id);
  await page.screenshot({ path: 'test-results/room-moved.png' });
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  await dragRoom(page); await page.getByRole('checkbox', { name: '共有する壁をコピーする' }).uncheck(); await page.getByRole('checkbox', { name: '設置先の壁にマージする' }).check(); await page.getByRole('dialog').getByRole('button', { name: '配置を確定' }).click(); expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(1);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  await page.locator('#map-canvas').click({ position: { x: 32 + 18.5 * 8, y: 32 + 18.5 * 8 }, modifiers: ['Meta', 'Shift'] }); await expect(page.locator('#toast')).toContainText('部屋を設定'); await expect(page.getByRole('dialog')).toHaveCount(0);
}
test('閉塞部屋の移動・共有壁コピー・移動先マージ・取消と履歴', roomWorkflow);

/** 閉じた敷地と廊下に接する部屋では、区切り壁のみ残して側壁と建具を移動する。@param fixture 画面 @returns 検証完了 */
async function partitionWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page); await page.getByRole('button', { name: '壁を描く', exact: true }).click();
  for (const [a, b] of [[[4, 4], [24, 4]], [[24, 4], [24, 24]], [[24, 24], [4, 24]], [[4, 24], [4, 4]], [[8, 8], [12, 8]], [[12, 8], [12, 16]], [[12, 16], [8, 16]], [[8, 16], [8, 8]], [[8, 12], [12, 12]], [[4, 8], [8, 8]], [[4, 16], [8, 16]]] as [number[], number[]][]) await drag(page, a as [number, number], b as [number, number]);
  await page.getByRole('button', { name: '畳', exact: true }).click(); await clickCell(page, 9, 9); await clickCell(page, 9, 13);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 5, 9); await clickCell(page, 5, 13);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click(); await drag(page, [8, 13], [8, 15]);
  await page.getByRole('button', { name: '窓を置く', exact: true }).click(); await drag(page, [12, 13], [12, 15]);
  await page.locator('#plan-tools').getByRole('button', { name: '選択・編集', exact: true }).click();
  await setRoom(page, 9, 9, '上の部屋'); await setRoom(page, 9, 13, '下の部屋');
  const original = (await saved(page)).facilities[0].floorplan!;
  for (const operation of ['共有壁を残す', '共有壁を移動', '部屋ごとコピー']) {
    await page.keyboard.down('Meta'); await page.keyboard.down('Shift'); await drag(page, [9.5, 13.5], [9.5, 19.5]); await page.keyboard.up('Shift'); await page.keyboard.up('Meta');
    await expect(page.getByRole('dialog')).toContainText('共有壁は1区間');
    const copyWhole = operation === '部屋ごとコピー', copy = operation !== '共有壁を移動';
    if (!copy) { await page.getByRole('checkbox', { name: '共有する壁をコピーする' }).uncheck(); await expect(page.getByRole('dialog')).toContainText('「上の部屋」は境界が変わるため'); }
    if (copyWhole) { await page.getByRole('dialog').locator('select[name=mode]').selectOption('部屋ごとコピー'); await expect(page.getByRole('checkbox', { name: '共有する壁をコピーする' })).toBeHidden(); }
    await page.getByRole('dialog').getByRole('button', { name: '配置を確定' }).click();
    const plan = (await saved(page)).facilities[0].floorplan!; expect(plan.floors['9,13']).toBe(copyWhole ? 'tatami' : undefined); expect(plan.floors['9,19']).toBe('tatami'); expect(plan.floors['9,9']).toBe('tatami'); expect(plan.floors['5,13']).toBe('wood'); expect(plan.fixtures).toHaveLength(copyWhole ? 4 : 2); expect(plan.rooms).toHaveLength(copyWhole ? 3 : copy ? 2 : 1);
    let hasPartition = false;
    for (const w of plan.walls) {
      const ax = w.start.X * 4 + w.start.SX, ay = w.start.Y * 4 + w.start.SY, bx = w.end.X * 4 + w.end.SX, by = w.end.Y * 4 + w.end.SY;
      if (ay === 12 && by === 12 && Math.min(ax, bx) === 8 && Math.max(ax, bx) === 12) hasPartition = true;
      if (!copyWhole && ax === bx && (ax === 8 || ax === 12)) expect(Math.min(ay, by) < 16 && Math.max(ay, by) > 12).toBe(false);
    }
    expect(hasPartition).toBe(copy);
    await page.screenshot({ path: `test-results/partition-${operation}.png` });
    await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  }
}
test('部屋間の区切りだけコピー・廊下と敷地に接する連続側壁は建具と移動', partitionWorkflow);

/** 床なしで登録・取消・改名・解除・コピー・保存再読込が可能か確認する。@param fixture 画面 @returns 検証完了 */
async function registrationWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page); await page.getByRole('button', { name: '壁を描く', exact: true }).click();
  for (const [a, b] of [[[8, 8], [12, 8]], [[12, 8], [12, 12]], [[12, 12], [8, 12]], [[8, 12], [8, 8]]] as [number[], number[]][]) await drag(page, a as [number, number], b as [number, number]);
  await page.getByRole('button', { name: '部屋を設定', exact: true }).click(); await clickCell(page, 9, 9); await page.screenshot({ path: 'test-results/room-registration.png' }); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click(); expect((await saved(page)).facilities[0].floorplan!.rooms).toHaveLength(0);
  await setRoom(page, 9, 9, '床なしの部屋'); await page.getByRole('button', { name: '部屋名を変更', exact: true }).click(); await page.getByRole('dialog').locator('input[name=name]').fill('客間'); await confirm(page);
  const original = (await saved(page)).facilities[0].floorplan!; expect(original.floors).toEqual({}); expect(original.rooms[0].name).toBe('客間');
  await expect(page.locator('#selection-info')).toContainText('1㎡\n江戸間なら おおよそ0.6畳\n京間なら おおよそ0.5畳');
  expect((await saved(page)).facilities[0].floorplan).toEqual(original);

  await page.getByRole('button', { name: '部屋の設定を解除', exact: true }).click(); const released = (await saved(page)).facilities[0].floorplan!; expect(released.rooms).toHaveLength(0); expect(released.walls).toEqual(original.walls);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  await page.keyboard.down('Meta'); await page.keyboard.down('Shift'); await drag(page, [9.5, 9.5], [17.5, 9.5]); await page.keyboard.up('Shift'); await page.keyboard.up('Meta');
  await page.getByRole('dialog').locator('select[name=mode]').selectOption('部屋ごとコピー'); await page.getByRole('dialog').getByRole('button', { name: '配置を確定' }).click();
  const doc = await saved(page), copied = doc.facilities[0].floorplan!; expect(copied.rooms).toHaveLength(2); expect(copied.rooms[0]).toEqual(original.rooms[0]); expect(copied.rooms[1].name).toBe('客間（コピー）'); expect(copied.rooms[1].id).not.toBe(copied.rooms[0].id); expect(copied.walls).toHaveLength(8);
  await page.locator('#file').setInputFiles({ name: 'rooms.storymap', mimeType: 'application/x-storymap', buffer: gzipSync(JSON.stringify(doc)) }); await expect(page.locator('#status')).toContainText('読み込みました'); expect(await saved(page)).toEqual(doc);
  await clickCell(page, 8, 8); await page.getByRole('button', { name: '間取りの編集', exact: true }).click(); await expect(page.locator('#map-name')).toContainText('1階'); expect((await saved(page)).facilities[0].floorplan!.rooms).toEqual(copied.rooms);
}
test('床なし部屋の登録取消・改名・解除・コピー・保存再読込', registrationWorkflow);

/** 両モード共通の地形・軌道・駅を敷地外で編集し、保存と履歴を確認する。@param fixture 画面 @returns 検証完了 */
async function environmentWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await page.getByRole('dialog').locator('select[name=inherit]').selectOption('引き継がない'); await confirm(page); const parent = await saved(page);
  for (const [name, x] of [['その他の道', 28], ['街道', 32], ['水域', 36], ['森林・林', 40], ['土', 44], ['石垣', 48]] as [string, number][]) { await page.getByRole('button', { name, exact: true }).click(); await clickCell(page, x, 8); }
  await clickCell(page, 52, 8, true); await page.locator('#brush-size').fill('2'); await clickCell(page, 54, 8); await page.locator('#brush-size').fill('4');
  let plan = (await saved(page)).facilities[0].floorplan!; expect(plan.paint['28,8']).toBe('street'); expect(plan.paint['32,8']).toBe('road'); expect(plan.paint['36,8']).toBe('water'); expect(plan.paint['40,8']).toBe('forest'); expect(plan.paint['44,8']).toBe('earth'); expect(plan.paint['48,8']).toBe('stone'); expect(plan.paint['53,8']).toBeUndefined(); expect(plan.paint['55,9']).toBe('stone'); expect(plan.paint['56,8']).toBeUndefined(); expect(plan.floors).toEqual({}); expect(plan.site).not.toContain('28,8');
  await page.getByRole('button', { name: '単線を塗る', exact: true }).click(); await clickCell(page, 32, 8); await expect(page.locator('#plan-track-crossing')).toHaveCount(0); await clickCell(page, 32, 8);
  await page.getByRole('button', { name: '複線を上塗り', exact: true }).click(); await clickCell(page, 32, 8); await clickCell(page, 36, 8); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.tracks['32,8']).toEqual({ kind: 'double' }); expect(plan.tracks['36,8']).toBeUndefined();
  await page.getByRole('button', { name: '駅を置く／ドラッグ', exact: true }).click(); await clickCell(page, 32, 8);
  await page.getByRole('button', { name: '名称を設定', exact: true }).click(); await page.getByRole('dialog').locator('input[name=value]').fill('庭前駅'); await confirm(page);
  await page.getByRole('button', { name: 'フォントサイズ', exact: true }).click(); await page.getByRole('dialog').locator('input[name=value]').fill('20'); await confirm(page);
  await drag(page, [36, 12], [37, 13]); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.stations[0].cells).toHaveLength(36); expect(plan.stations[0].fontSize).toBe(20);
  await page.getByRole('button', { name: '単線を塗る', exact: true }).click(); await clickCell(page, 40, 8);
  await page.getByRole('button', { name: '駅を置く／ドラッグ', exact: true }).dragTo(page.locator('#map-canvas'), { targetPosition: { x: 32 + 40.5 * 8, y: 32 + 8.5 * 8 } });
  plan = (await saved(page)).facilities[0].floorplan!; expect(plan.stations).toHaveLength(2); const beforeMove = structuredClone(plan);
  await page.locator('#plan-tools').getByRole('button', { name: '選択・編集', exact: true }).click(); await drag(page, [33.5, 9.5], [37.5, 9.5]); await expect(page.locator('#toast')).toContainText('重なる'); expect((await saved(page)).facilities[0].floorplan).toEqual(beforeMove);
  await page.keyboard.down('Shift'); await drag(page, [33.5, 9.5], [34.5, 9.5]); await page.keyboard.up('Shift'); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.stations[0].origin.SX).toBe(1); expect(plan.stations).toHaveLength(2);
  const stationBeforeLabel = structuredClone(plan.stations[0]); await page.keyboard.down('Meta'); await drag(page, [34.5, 9.5], [35.5, 9.5]); await page.keyboard.up('Meta'); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.stations[0].origin).toEqual(stationBeforeLabel.origin); expect(plan.stations[0].label.X * 4 + plan.stations[0].label.SX).toBe(stationBeforeLabel.label.X * 4 + stationBeforeLabel.label.SX + 1);
  await page.getByRole('button', { name: 'ブラシで形状を変更', exact: true }).click(); await expect(page.locator('#brush-size')).toHaveValue('4'); await page.locator('#brush-size').fill('1'); await clickCell(page, 33, 14); expect((await saved(page)).facilities[0].floorplan!.stations[0].cells).toHaveLength(37); await clickCell(page, 33, 14, true); expect((await saved(page)).facilities[0].floorplan!.stations[0].cells).toHaveLength(36); await page.getByRole('button', { name: '形状編集を終了', exact: true }).click();
  const beforeErase = (await saved(page)).facilities[0].floorplan!; await chooseErase(page, 'tracks'); await page.locator('#brush-size').fill('4'); await clickCell(page, 32, 8); await expect(page.locator('#toast')).toContainText('軌道'); expect((await saved(page)).facilities[0].floorplan).toEqual(beforeErase);
  await chooseErase(page, 'terrain'); await clickCell(page, 44, 8); expect((await saved(page)).facilities[0].floorplan!.paint['44,8']).toBeUndefined(); await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(beforeErase);
  await page.screenshot({ path: 'test-results/floorplan-environment.png' });
  const doc = await saved(page); expect(doc.paint).toEqual(parent.paint); expect(doc.tracks).toEqual(parent.tracks); expect(doc.facilities).toHaveLength(1);
  await page.locator('#file').setInputFiles({ name: 'landscape.storymap', mimeType: 'application/x-storymap', buffer: gzipSync(JSON.stringify(doc)) }); await expect(page.locator('#status')).toContainText('読み込みました'); expect(await saved(page)).toEqual(doc);
}
test('間取りの地形6種・敷地外・分割ブラシ・軌道と駅・編集と保存', environmentWorkflow);

/** 建具ツールを切り替えず連続配置し、失敗・履歴操作でも維持する。@param fixture 画面 @returns 検証完了 */
async function continuousFixtures({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '壁を描く', exact: true }).click(); await drag(page, [4, 8], [24, 8]);
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [4, 20], [24, 20]);
  for (const [tool, name, y] of [['door', '戸を置く', 8], ['window', '窓を置く', 8], ['gate', '門を置く', 20]] as const) {
    const button = page.getByRole('button', { name, exact: true }); await button.click();
    const start = tool === 'window' ? 14 : 6;
    await drag(page, [start, y], [start + 2, y]); await expect(button).toHaveClass(/active/);
    await drag(page, [start, y], [start + 2, y]); await expect(page.locator('#toast')).toContainText('重なる'); await expect(button).toHaveClass(/active/);
    await drag(page, [start + 4, y], [start + 6, y]); await expect(button).toHaveClass(/active/);
    const plan = (await saved(page)).facilities[0].floorplan!; expect(plan.fixtures.filter(matches)).toHaveLength(2);
    /** 配置した種類を選ぶ。@param fixture 建具 @returns 同種か */
    function matches(fixture: { kind: string }): boolean { return fixture.kind === tool; }
    await page.getByRole('button', { name: '戻す', exact: true }).click(); await expect(button).toHaveClass(/active/);
    await page.getByRole('button', { name: 'やり直す', exact: true }).click(); await expect(button).toHaveClass(/active/);
  }
  expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(6);
}
test('戸・窓・門は連続配置でき、重複拒否とUndo／Redo後もツールを維持', continuousFixtures);

/** 長押し・キーボードで素材を選び、連続配置と種類別の記憶・取消を確認する。@param fixture 画面 @returns 検証完了 */
async function fixtureSubtools({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '壁を描く', exact: true }).click(); await drag(page, [4, 8], [24, 8]);
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [4, 20], [24, 20]);
  const windowTool = page.getByRole('button', { name: '窓を置く', exact: true }), doorTool = page.getByRole('button', { name: '戸を置く', exact: true }), gateTool = page.getByRole('button', { name: '門を置く', exact: true }), menu = page.getByRole('menu', { name: '窓の素材' });
  await windowTool.hover(); await expect(page.locator('#tool-tooltip')).toContainText('窓：明障子（全面）'); await expect(page.locator('#tool-tooltip')).toContainText('長押し');
  await windowTool.click(); await expect(page.locator('#fixture-material-menu')).toBeHidden(); await expect(windowTool).toHaveClass(/has-subtools.*active|active.*has-subtools/);
  const box = (await windowTool.boundingBox())!; await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await expect(menu).toBeVisible(); await page.mouse.up(); await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitemradio', { name: '木戸', exact: true })).toHaveCount(0); await expect(menu.getByRole('menuitemradio', { name: '明障子（全面）', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.screenshot({ path: 'test-results/fixture-subtools.png' });
  await menu.getByRole('menuitemradio', { name: '格子窓', exact: true }).click(); await expect(menu).toBeHidden(); await expect(windowTool).toHaveAttribute('data-material', 'lattice-window');
  await drag(page, [6, 8], [8, 8]); await drag(page, [10, 8], [12, 8]);
  let plan = (await saved(page)).facilities[0].floorplan!; expect(plan.fixtures).toHaveLength(2); for (const fixture of plan.fixtures) { expect(fixture.materialId).toBe('lattice-window'); expect(fixture.transparency).toBe(.5); }
  await doorTool.focus(); await page.keyboard.press('ArrowDown'); await expect(page.getByRole('menu', { name: '戸の素材' })).toBeVisible(); await page.getByRole('menuitemradio', { name: '襖', exact: true }).click();
  await drag(page, [14, 8], [16, 8]); await drag(page, [18, 8], [20, 8]); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.fixtures[2].materialId).toBe('fusuma'); expect(plan.fixtures[3].materialId).toBe('fusuma'); expect(plan.fixtures[2].transparency).toBe(0);
  await gateTool.focus(); await page.keyboard.press('ArrowDown'); await expect(page.getByRole('menuitemradio', { name: '木門', exact: true })).toHaveAttribute('aria-checked', 'true'); await page.getByRole('menuitemradio', { name: '木門', exact: true }).press('Enter'); await drag(page, [6, 20], [8, 20]); expect((await saved(page)).facilities[0].floorplan!.fixtures[4].materialId).toBe('wood-gate');
  await windowTool.click(); await expect(windowTool).toHaveAttribute('data-tooltip', '窓：格子窓'); await drag(page, [22, 8], [24, 8]); expect((await saved(page)).facilities[0].floorplan!.fixtures[5].materialId).toBe('lattice-window');
  await windowTool.focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Escape'); await expect(menu).toBeHidden(); await expect(windowTool).toHaveAttribute('data-material', 'lattice-window');
  await windowTool.press('ArrowDown'); await page.locator('#map-info').click(); await expect(menu).toBeHidden();
  await doorTool.click(); await expect(doorTool).toHaveAttribute('data-tooltip', '戸：襖');
  await page.getByRole('button', { name: '選択・編集', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 32 + 7 * 8, y: 32 + 8 * 8 } }); await page.getByRole('button', { name: '始点・終点・素材を変更', exact: true }).click(); await page.getByRole('dialog').locator('select[name=material]').selectOption('明障子（全面）'); await confirm(page);
  plan = (await saved(page)).facilities[0].floorplan!; expect(plan.fixtures[0].materialId).toBe('full-shoji-window'); expect(plan.fixtures[1].materialId).toBe('lattice-window'); await expect(windowTool).toHaveAttribute('data-material', 'lattice-window');
}
test('建具の長押し素材メニュー・キーボード・連続配置・種類別記憶・既設変更', fixtureSubtools);

/** 壁の全削除・部分削除・消しゴムで崩れた部屋を確認解除し、取消と履歴を確認する。@param fixture 画面 @returns 検証完了 */
async function invalidRoomWorkflow({ page }: { page: Page }): Promise<void> {
  for (const mode of ['delete', 'segment', 'erase'] as const) {
    await begin(page); await confirm(page); await page.getByRole('button', { name: '壁を描く', exact: true }).click();
    for (const [a, b] of [[[8, 8], [16, 8]], [[16, 8], [16, 12]], [[16, 12], [8, 12]], [[8, 12], [8, 8]], [[12, 8], [12, 12]], [[20, 8], [24, 8]], [[24, 8], [24, 12]], [[24, 12], [20, 12]], [[20, 12], [20, 8]]] as [number[], number[]][]) await drag(page, a as [number, number], b as [number, number]);
    await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 9, 9);
    await setRoom(page, 9, 9, '左室'); await setRoom(page, 13, 9, '右室'); await setRoom(page, 21, 9, '別室');
    const original = (await saved(page)).facilities[0].floorplan!;
    await removeSharedWall(); await expect(page.getByRole('dialog')).toContainText('部屋の設定を解除'); await expect(page.getByRole('dialog')).toContainText('左室'); await expect(page.getByRole('dialog')).toContainText('右室'); await expect(page.getByRole('dialog')).not.toContainText('別室');
    await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
    await removeSharedWall(); await page.getByRole('dialog').getByRole('button', { name: '設定を解除して続ける', exact: true }).click();
    const changed = (await saved(page)).facilities[0].floorplan!; expect(changed.rooms).toHaveLength(1); expect(changed.rooms[0].name).toBe('別室'); expect(changed.floors).toEqual(original.floors);
    await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
    await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(changed);
    /** 試験経路に応じて共有壁を削除する。@param なし @returns 操作完了 */
    async function removeSharedWall(): Promise<void> {
      if (mode === 'erase') { await chooseErase(page, 'walls'); await clickCell(page, 12, 10); }
      else {
        await page.getByRole('button', { name: '選択・編集', exact: true }).click();
        await page.locator('#map-canvas').click({ position: { x: 32 + 12 * 8, y: 32 + 10 * 8 }, modifiers: mode === 'segment' ? ['Shift'] : [] });
        if (mode === 'delete') await page.getByRole('button', { name: '選択した対象を削除', exact: true }).click();
      }
    }
  }
}
test('壁の削除で共有する部屋を確認解除・影響のない部屋と床を保持・取消とUndo／Redo', invalidRoomWorkflow);

/** 床材のクリック選択、面積と畳数、削除とUndoを確認する。@param fixture 画面 @returns 検証完了 */
async function floorSelectionWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 8, 8);
  const before = (await saved(page)).facilities[0].floorplan!;
  await page.locator('#plan-tools').getByRole('button', { name: '選択・編集', exact: true }).click(); await clickCell(page, 8, 8);
  await expect(page.locator('#selection-info')).toContainText('板張り');
  await expect(page.locator('#selection-info')).toContainText('1㎡');
  await expect(page.locator('#selection-info')).toContainText('江戸間');
  await expect(page.locator('#selection-info')).toContainText('京間');
  await page.keyboard.press('Delete');
  const removed = (await saved(page)).facilities[0].floorplan!;
  expect(removed.floors).toEqual({}); expect(removed.site).toEqual(before.site);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  expect((await saved(page)).facilities[0].floorplan!.floors).toEqual(before.floors);
}
test('床材を選択して面積・畳数を表示し削除すると敷地に戻る', floorSelectionWorkflow);

/** 部屋名と床材のクリックを分け、空の部屋名を登録・改名できないことを確認する。@param fixture 画面 @returns 検証完了 */
async function roomNameSelectionWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '壁を描く', exact: true }).click();
  for (const [a, b] of [[[4,4],[20,4]], [[20,4],[20,20]], [[20,20],[4,20]], [[4,20],[4,4]]] as [number[], number[]][]) await drag(page, a as [number, number], b as [number, number]);
  await page.getByRole('button', { name: '畳', exact: true }).click(); await clickCell(page, 6, 6);
  await page.getByRole('button', { name: '部屋を設定', exact: true }).click(); await clickCell(page, 6, 6);
  const name = page.getByRole('dialog').locator('input[name=name]');
  await expect(name).toHaveAttribute('required', '');
  await name.fill(''); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); await expect(page.getByRole('dialog')).toBeVisible();
  await name.fill('居間'); await confirm(page);
  const room = (await saved(page)).facilities[0].floorplan!.rooms[0], anchor = planShape(room.cells).anchor;
  await clickCell(page, 6, 6); await expect(page.locator('#selection-info')).toContainText('畳 · 床材');
  await clickCell(page, anchor.x, anchor.y); await expect(page.locator('#selection-info')).toContainText('居間');
  await page.getByRole('button', { name: '部屋名を変更', exact: true }).click();
  await name.fill(''); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); await expect(page.getByRole('dialog')).toBeVisible();
  await name.fill('座敷'); await confirm(page); await expect(page.locator('#selection-info')).toContainText('座敷');
  await page.getByRole('button', { name: '部屋名を変更', exact: true }).click();
  await page.getByRole('dialog').locator('select[name=writing]').selectOption('縦書き'); await confirm(page);
  await clickCell(page, 6, 6); await expect(page.locator('#selection-info')).toContainText('床材');
  await clickCell(page, anchor.x, anchor.y); await expect(page.locator('#selection-info')).toContainText('座敷');
}
test('部屋名の文字クリックで部屋・文字以外で床材を選択し部屋名を必須にする', roomNameSelectionWorkflow);

/** 床材を壁越しに移動・拡縮し、重複取消と履歴を確認する。@param fixture 画面 @returns 検証完了 */
async function floorTransformWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 8, 8); await clickCell(page, 24, 8);
  await page.getByRole('button', { name: '壁を描く', exact: true }).click(); await drag(page, [14,4], [14,20]);
  await page.locator('#plan-tools').getByRole('button', { name: '選択・編集', exact: true }).click();
  await drag(page, [9,9], [17,9]);
  let plan = (await saved(page)).facilities[0].floorplan!;
  expect(plan.floors['8,8']).toBeUndefined(); expect(plan.floors['16,8']).toBe('wood');
  const moved = structuredClone(plan);
  await drag(page, [17,9], [25,9]); await expect(page.locator('#toast')).toContainText('重ねられません');
  expect((await saved(page)).facilities[0].floorplan!.floors).toEqual(moved.floors);
  await drag(page, [19,11], [21,13]);
  plan = (await saved(page)).facilities[0].floorplan!; expect(Object.keys(plan.floors)).toHaveLength(52);
  await drag(page, [21,13], [25,13]); await expect(page.locator('#toast')).toContainText('重ねられません');
  expect(Object.keys((await saved(page)).facilities[0].floorplan!.floors)).toHaveLength(52);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  expect((await saved(page)).facilities[0].floorplan!.floors).toEqual(moved.floors);
}
test('床材を壁越しに移動・右下アンカーで拡縮し既存床材との重複を拒否', floorTransformWorkflow);

/** 床材形状ブラシの追加・選択サイズでのShift消去・他床材保護とUndoを確認する。@param fixture 画面 @returns 検証完了 */
async function floorShapeWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 8, 8);
  await page.getByRole('button', { name: '畳', exact: true }).click(); await clickCell(page, 16, 8);
  await page.locator('#plan-tools').getByRole('button', { name: '選択・編集', exact: true }).click(); await clickCell(page, 8, 8);
  await page.getByRole('button', { name: 'ブラシで形状を変更', exact: true }).click();
  await expect(page.locator('[data-plan-tool="floor-wood"]')).toHaveClass(/active/);
  await clickCell(page, 12, 8);
  let plan = (await saved(page)).facilities[0].floorplan!;
  expect(plan.floors['12,8']).toBe('wood'); expect(plan.floors['16,8']).toBe('tatami');
  await clickCell(page, 12, 8, true);
  plan = (await saved(page)).facilities[0].floorplan!;
  expect(plan.floors['11,7']).toBeUndefined(); expect(plan.floors['14,10']).toBeUndefined(); expect(plan.floors['8,8']).toBe('wood');
  await clickCell(page, 16, 8, true); expect((await saved(page)).facilities[0].floorplan!.floors['16,8']).toBe('tatami');
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  expect((await saved(page)).facilities[0].floorplan!.floors['12,8']).toBe('wood');
  await page.getByRole('button', { name: '形状編集を終了', exact: true }).click(); await expect(page.locator('#selection-info')).toContainText('床材');
}
test('床材の形状ブラシで追加・Shiftで選択サイズを消去・他の床材は保持', floorShapeWorkflow);
