import { makeTestFixture as makeFixture } from '../../helpers/package-codec.ts';
import { enterFloorplan, enterRegionFromWorld } from '../../helpers/canvas.ts';
import { parseMapModel } from '../../../src/features/persistence/files.ts';
import { CANVAS_METRICS } from '../../../src/features/canvas/metrics.ts';
import { refreshPlanEntrances } from '../../../src/features/floorplan/entrances.ts';
import { decodeFixture, encodeFixture } from '../../helpers/package-codec.ts';
import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { point, key } from '../../../src/utils/grid.ts';
import type { MapDocument } from '../../../src/models/map.ts';

/** 保存して文書を取得する。@param page 画面 @param withViewport 表示状態を含めるか @returns 保存文書 */
async function saved(page: Page, withViewport = false): Promise<MapDocument> {
  const wait = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const file = await wait; const doc = parseMapModel(decodeFixture(await readFile((await file.path())!)).toString('utf8')); if (!withViewport) delete doc.viewport; return doc;
}
/** 保存文書を画面へ読み込む。@param page 画面 @param doc 文書 @returns 完了 */
async function load(page: Page, doc: MapDocument): Promise<void> {
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'phase3.smepkg', mimeType: 'application/x-smepkg', buffer: encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page);
}
/** 対象の間取りを開く。@param page 画面 @returns 完了 */
async function openPlan(page: Page): Promise<void> {
  await page.locator('#map-canvas').click({ position: { x: 110, y: 110 }, button: 'right' }); await enterFloorplan(page);
  await page.locator('#stage').evaluate(/** 固定座標を使う操作のため間取りの左上へ戻す。@param stage 表示領域 @param margin 余白 @returns なし */ (stage, margin) => stage.scrollTo(margin, margin), CANVAS_METRICS.viewMarginPx);
}
/** 消しゴムの対象を複数選択する。@param page 画面 @param targets 対象キー @returns 完了 */
async function eraser(page: Page, targets: string[]): Promise<void> {
  await page.getByRole('button', { name: '消しゴム', exact: true }).click();
  for (const input of await page.locator('[data-erase-target]').all()) await input.setChecked(targets.includes((await input.getAttribute('data-erase-target'))!));
}
/** 表示移動とズームが文書座標を変えず、ブラシ設定が必要時のみ出る。@param fixture 画面 @returns 完了 */
async function navigation({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(); addFacility(doc, 2, 2); doc.facilities[0].floorplan = createFloorplan(doc, doc.facilities[0], false);
  await load(page, doc); await expect(page.locator('#brush-controls')).toBeHidden();
  const palette = page.locator('#map-tools'); await expect(palette.locator('button')).toHaveCount(await palette.locator('button svg').count());
  await expect(page.getByRole('button', { name: '土', exact: true })).toHaveAttribute('data-tooltip', '土');
  await expect(palette.locator('h3').filter({ hasText: '設置物' }).locator('..').locator('[data-tool=facility][draggable=true]')).toHaveCount(1);
  await expect(palette.locator('h3').filter({ hasText: '通行' }).locator('..').locator('[data-tool=station][draggable=true]')).toHaveCount(1);
  for (const mode of ['map', 'plan']) {
    if (mode === 'plan') { await load(page, doc); await page.getByRole('button', { name: '選択', exact: true }).click(); await openPlan(page); await expect(page.getByRole('button', { name: '段差', exact: true })).toBeVisible(); await eraser(page, ['terrain']); await expect(page.locator('[data-erase-target=stairs]')).toHaveCount(1); } else await expect(page.getByRole('button', { name: '段差', exact: true })).toBeVisible();
    const baseline = await saved(page, true), box = (await page.locator('#map-canvas').boundingBox())!;
    await page.getByRole('button', { name: '水域', exact: true }).click(); await expect(page.locator('#brush-controls')).toBeVisible();
    await page.keyboard.down('Alt'); await page.mouse.move(box.x + 200, box.y + 200); await page.mouse.down(); await page.mouse.move(box.x + 320, box.y + 300, { steps: 5 }); await page.mouse.up(); await page.keyboard.up('Alt');
    const afterPan = await saved(page, true), position = await page.locator('#stage').evaluate(/** 現在の表示位置を取得する。@param stage 表示領域 @returns スクロール位置 */ stage => ({ left: stage.scrollLeft, top: stage.scrollTop }));
    expect({ ...afterPan, viewport: baseline.viewport }).toEqual(baseline);
    if (mode === 'map') { expect(afterPan.viewport).toEqual({ ...position, zoom: baseline.viewport!.zoom }); expect(afterPan.viewport).not.toEqual(baseline.viewport); }
    else expect(afterPan.viewport).toEqual(baseline.viewport);
    const coords = { x: box.x + 188, y: box.y + 168 }; await page.mouse.move(coords.x, coords.y); const before = await page.locator('#coordinates').textContent();
    await page.keyboard.down('Meta'); await page.mouse.wheel(0, -100); await page.keyboard.up('Meta'); await expect(page.locator('#zoom')).not.toHaveText('100%');
    await page.mouse.move(coords.x + 1, coords.y); await page.mouse.move(coords.x, coords.y); await expect(page.locator('#coordinates')).toHaveText(before!);
    await page.mouse.click(coords.x, coords.y); const edited = await saved(page), paint = mode === 'map' ? edited.paint : edited.facilities[0].floorplan!.paint; expect(paint['4,4']).toBe('water');
    await page.getByRole('button', { name: '選択', exact: true }).click(); await expect(page.locator('#brush-controls')).toBeHidden();
  }
  await page.screenshot({ path: 'test-results/phase3-navigation.png' });
}
test('アイコン・配置グループ・条件付き設定・両モードの範囲外パンとポインタ基準ズーム', navigation);

/** 共通消しゴムの複数対象と軌道線の消去・保持・Undoを確認する。@param fixture 画面 @returns 完了 */
async function eraserMap({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(); for (let y = 8; y < 12; y++) for (let x = 8; x < 12; x++) { doc.paint[key(x, y)] = 'road'; doc.stairs[key(x, y)] = 'horizontal'; }
  doc.trackLines = [{ id: 'line', start: { X: 2, Y: 2, SX: 0, SY: 0 }, end: { X: 2, Y: 2, SX: 3, SY: 0 } }];
  await load(page, doc); await eraser(page, ['tracks', 'stairs']); await page.locator('#map-canvas').click({ position: { x: 108, y: 108 } });
  let result = await saved(page); expect(result.paint).toEqual(doc.paint); expect(result.trackLines).toEqual([]); expect(result.stairs).toEqual({});
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(doc);
  await page.getByRole('button', { name: '選択', exact: true }).click(); await page.getByRole('button', { name: '消しゴム', exact: true }).click(); await expect(page.locator('[data-erase-target=tracks]')).toBeChecked(); await expect(page.locator('[data-erase-target=terrain]')).not.toBeChecked();
  await eraser(page, []); await page.locator('#map-canvas').click({ position: { x: 100, y: 100 } }); expect(await saved(page)).toEqual(doc);
  await eraser(page, ['road', 'tracks', 'stairs']); await page.locator('#brush-size').fill('1'); await page.locator('#map-canvas').click({ position: { x: 100, y: 100 } }); result = await saved(page); expect(Object.keys(result.paint)).toHaveLength(15); expect(result.trackLines).toHaveLength(0); expect(Object.keys(result.stairs)).toHaveLength(15);
  await page.screenshot({ path: 'test-results/phase3-eraser-map.png' });
}
test('共通消しゴムの複数対象・対象保持・空選択・1セル消去とUndo', eraserMap);

/** 間取りの消しゴムで建具を即時削除し、複合消去後の敷地制約を守る。@param fixture 画面 @returns 完了 */
async function eraserPlan({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  for (let y = 4; y < 16; y++) for (let x = 4; x < 28; x++) plan.site.push(key(x, y));
  const wall = { id: 'reverse', kind: 'wall' as const, start: point(24, 4, 4), end: point(4, 4, 4) }; plan.walls = [wall]; plan.fixtures = [makeFixture(wall, 4, 'window', 10, 4)]; plan.floors['12,4'] = 'wood';
  refreshPlanEntrances(plan); await load(page, doc); await openPlan(page); const original = (await saved(page)).facilities[0].floorplan!; await eraser(page, ['walls']); await page.locator('#map-canvas').click({ position: { x: 132, y: 68 }, modifiers: ['Shift'] });
  await expect(page.getByRole('dialog')).toBeHidden(); expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(0);await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  await eraser(page, ['site']); await page.locator('#map-canvas').click({ position: { x: 132, y: 68 }, modifiers: ['Shift'] }); await expect(page.locator('#toast')).toContainText('消去範囲'); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  await eraser(page, ['site', 'floors', 'walls']); await page.locator('#map-canvas').click({ position: { x: 132, y: 68 }, modifiers: ['Shift'] }); await expect(page.getByRole('dialog')).toBeHidden();
  const result = (await saved(page)).facilities[0].floorplan!; expect(result.fixtures).toHaveLength(0); expect(result.walls).toHaveLength(2); expect(result.floors['12,4']).toBeUndefined(); expect(result.site).not.toContain('12,4');
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original); await page.screenshot({ path: 'test-results/phase3-eraser-plan.png' });
}
test('共通消しゴムの建具即時削除・敷地拒否・複合消去・一括Undo', eraserPlan);

/** ホバーの即時表示・切替・離脱フェードとスクロール時の終了を確認する。@param fixture 画面 @returns 完了 */
async function tooltipWorkflow({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); const tooltip = page.locator('#tool-tooltip');
  const select = page.getByRole('button', { name: '選択', exact: true }); await select.hover();
  await expect(tooltip).toHaveClass(/visible/); await expect(tooltip).toContainText('選択');
  await load(page, createDocument());
  for (const name of ['土', '石垣', '水域', '軌道を描く', '施設']) {
    const button = page.getByRole('button', { name, exact: true }); await button.hover();
    await expect(button).not.toHaveAttribute('title'); await expect(tooltip).toHaveAttribute('aria-hidden', 'false'); await expect(tooltip.locator('strong')).toHaveText(name); await expect(tooltip).toHaveCSS('opacity', '1');
    await button.locator('svg').hover(); await expect(tooltip.locator('strong')).toHaveText(name);
  }
  await expect(tooltip).toContainText('ドラッグで配置'); await page.screenshot({ path: 'test-results/phase3-tooltip.png' });
  await page.mouse.move(600, 500); await expect(tooltip).not.toHaveClass(/visible/); await expect(tooltip).toHaveCSS('opacity', '0'); await expect(tooltip).toHaveCSS('visibility', 'hidden');
  await page.getByRole('button', { name: '土', exact: true }).focus(); await expect(tooltip.locator('strong')).toHaveText('土'); await expect(tooltip).toHaveClass(/visible/);
  await page.locator('#stage').hover(); await page.mouse.wheel(0, 150); await expect(tooltip).not.toHaveClass(/visible/);
}
test('ツール吹き出しの全対象即時表示・SVGホバー・フェード・フォーカス・スクロール', tooltipWorkflow);

/** 石敷きと独立した通行指定の塗り・条件付き表示・消去・Undoを確認する。@param fixture 画面 @returns 完了 */
async function walkableWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) { plan.site.push(key(x, y)); plan.paint[key(x, y)] = 'earth'; }
  refreshPlanEntrances(plan); await load(page, doc); await openPlan(page);
  await expect(page.getByRole('button', { name: '廊下', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '石敷き', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 76, y: 76 } });
  const normal = await sample(page);
  await page.getByRole('button', { name: '通行可能域を設定', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 76, y: 76 } });
  const painted = (await saved(page)).facilities[0].floorplan!; expect(painted.walkable).toHaveLength(16); expect(painted.floors['5,5']).toBe('stone'); expect(painted.paint).toEqual(plan.paint);
  expect(await sample(page)).not.toEqual(normal);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); expect(await sample(page)).toEqual(normal);
  await page.locator('#map-canvas').click({ position: { x: 76, y: 76 } }); expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual(painted.walkable);
  await page.getByRole('button', { name: '通行可能域を設定', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 148, y: 148 } }); await expect(page.locator('#toast')).toContainText('敷地外'); expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual(painted.walkable);
  await eraser(page, []); const withoutOverlay = await sample(page); await page.locator('[data-erase-target=walkable]').check(); await expect.poll(/** 選択後に通行表示が現れるまで待つ。@param なし @returns 表示画素 */()=>sample(page)).not.toEqual(withoutOverlay);
  await page.locator('[data-erase-target=walkable]').uncheck(); await expect.poll(/** 選択解除後に通行表示が消えるまで待つ。@param なし @returns 表示画素 */()=>sample(page)).toEqual(withoutOverlay);
  await page.locator('[data-erase-target=walkable]').check(); await page.locator('#map-canvas').click({ position: { x: 76, y: 76 } }); let result = (await saved(page)).facilities[0].floorplan!; expect(result.walkable).toEqual([]); expect(result.floors['5,5']).toBe('wood'); expect(result.paint).toEqual(plan.paint);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); result = (await saved(page)).facilities[0].floorplan!; expect(result.walkable).toEqual(painted.walkable);
  await load(page, await saved(page)); await openPlan(page); await page.getByRole('button', { name: '通行可能域を設定', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual(painted.walkable);
}
/** 色表示を確認するため方眼・壁以外の画素を取得する。@param page 画面 @returns RGBA */
async function sample(page: Page): Promise<number[]> { return page.locator('#map-canvas').evaluate(readPixel); }
/** 固定位置の描画画素を読む。@param element キャンバス @returns RGBA */
function readPixel(element: Element): number[] { const canvas = element as HTMLCanvasElement, ratio = window.devicePixelRatio; return Array.from(canvas.getContext('2d')!.getImageData(76 * ratio, 76 * ratio, 1, 1).data); }
test('石敷き・通行ツール選択中だけ色表示・床材独立・敷地外拒否・消去と保存', walkableWorkflow);

/** 壁・塀の色・黒輪郭・接続角・未接続端と厚み属性の排除を確認する。@param fixture 画面 @returns 完了 */
async function wallAppearance({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  for (let y = 0; y < 24; y++) for (let x = 0; x < 28; x++) plan.site.push(key(x, y));
  plan.walls = [{ id: 'h', kind: 'wall', start: point(4, 4, 4), end: point(16, 4, 4) }, { id: 'v', kind: 'wall', start: point(16, 4, 4), end: point(16, 12, 4) }, { id: 'f', kind: 'fence', start: point(4, 12, 4), end: point(12, 12, 4) }];
  refreshPlanEntrances(plan); await load(page, doc); await openPlan(page);
  await expect.poll(/** 描画完了を待って壁色を読む。@param なし @returns RGBA */ async () => wallPixel(page, 110, 64)).toEqual([111, 159, 201, 255]); expect(await wallPixel(page, 110, 61)).toEqual([23, 27, 32, 255]);
  expect(await wallPixel(page, 100, 128)).toEqual([220, 170, 101, 255]); expect(await wallPixel(page, 64, 128)).toEqual([23, 27, 32, 255]);
  expect(await wallPixel(page, 64, 64)).toEqual([23, 27, 32, 255]); expect(await wallPixel(page, 160, 64)).toEqual([111, 159, 201, 255]); expect(await wallPixel(page, 162, 61)).toEqual([23, 27, 32, 255]);
  await page.screenshot({ path: 'test-results/wall-fence-outline.png' });
  const result = (await saved(page)).facilities[0].floorplan!; expect(JSON.stringify(result.walls)).not.toContain('thickness');
  await page.locator('#map-canvas').click({ position: { x: 110, y: 64 } }); await expect(page.locator('#selection-info')).toContainText('壁'); await expect(page.locator('[data-action=plan-thickness]')).toHaveCount(0);
}
/** 任意位置の色を読む。@param page 画面 @param x 画素X @param y 画素Y @returns RGBA */
async function wallPixel(page: Page, x: number, y: number): Promise<number[]> { return page.locator('#map-canvas').evaluate(readWallPixel, { x, y }); }
/** 高密度画面も考慮して指定画素を取得する。@param element キャンバス @param at 画素位置 @returns RGBA */
function readWallPixel(element: Element, at: { x: number; y: number }): number[] { return Array.from((element as HTMLCanvasElement).getContext('2d')!.getImageData(at.x * window.devicePixelRatio, at.y * window.devicePixelRatio, 1, 1).data); }
test('壁と塀の色を区別・黒輪郭・接続角補完・未接続端・厚み設定なし', wallAppearance);

/** ZIPの独自拡張子で保存・再読込し、破損読込で現在の文書を失わない。@param fixture 画面 @returns 完了 */
async function compressedWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(); doc.name = '旭川'; const facility = addFacility(doc, 2, 2); facility.floorplan = createFloorplan(doc, facility, true); facility.floorplan.floors['4,4'] = 'stone'; facility.floorplan.walkable = ['4,4'];
  await load(page, doc); const wait = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const file = await wait; expect(file.suggestedFilename()).toBe('試験ワールド.smepkg'); const bytes = await readFile((await file.path())!); expect([...bytes.subarray(0, 2)]).toEqual([80, 75]); const restored = parseMapModel(decodeFixture(bytes).toString('utf8')); expect(restored.viewport).toBeDefined(); delete restored.viewport; expect(restored).toEqual(doc);
  await page.locator('#file').setInputFiles({ name: '旭川.smepkg', mimeType: 'application/x-smepkg', buffer: bytes }); await enterRegionFromWorld(page); expect(await saved(page)).toEqual(doc);
  await page.locator('#file').setInputFiles({ name: 'plain.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(JSON.stringify(doc)) }); await expect(page.locator('#toast')).toContainText('ZIP の終端が不正'); expect(await saved(page)).toEqual(doc);
  await page.locator('#file').setInputFiles({ name: 'broken.smepkg', mimeType: 'application/x-smepkg', buffer: bytes.subarray(0, 10) }); await expect(page.locator('#toast')).toContainText('パッケージのサイズが不正'); expect(await saved(page)).toEqual(doc);
}
test('smepkg拡張子・圧縮保存再読込・間取り保持・破損時の編集保持', compressedWorkflow);

/** ヘッダの配置・吹き出し・キー操作・改名・履歴の共通操作を確認する。@param fixture 画面 @returns 検証完了 */
async function headerWorkflow({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await expect(page.locator('.brand')).toHaveCount(0); await expect(page.locator('.inspector')).toBeHidden();
  const actions = page.locator('.header-actions button'); expect(await actions.evaluateAll(
    /** ツールバーの操作順を取り出す。@param buttons ボタン @returns 操作ID */
    (buttons) => buttons.map(
      /** 操作名を読む。@param button ボタン @returns ID */
      (button) => (button as HTMLButtonElement).dataset.action
    )
  )).toEqual(['new', 'open', 'open-readonly', 'reload', 'save', 'export', 'undo', 'redo']);
  await expect(page.locator('.header-actions svg')).toHaveCount(8); await expect(page.locator('.header-actions [data-action=reload]')).toBeHidden(); await expect(page.locator('.header [data-action=new]')).toHaveAttribute('aria-label', '新規作成');
  await page.locator('.header [data-action=new]').hover(); const tooltip = page.getByRole('tooltip'); await expect(tooltip).toContainText('新規作成'); await expect(tooltip).toContainText('⌘N'); await expect(tooltip).toHaveClass(/opens-below/);
  await page.keyboard.press('Meta+n'); await expect(page.getByRole('dialog')).toBeVisible(); await page.keyboard.press('Meta+n'); await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click();
  await load(page, createDocument()); await expect(page.locator('.inspector')).toBeVisible(); await expect(page.locator('#undo')).toBeDisabled();
  await page.locator('#map-name [data-action=map-back]').click({ button: 'right' }); await page.locator('#context').getByRole('button', { name: '名前変更', exact: true }).click(); await page.getByRole('dialog').locator('input[name=name]').fill('旭川周辺'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await expect(page.locator('#map-name')).toContainText('旭川周辺'); await page.locator('#undo').click(); await expect(page.locator('#map-name')).toContainText('新しい地域マップ'); await expect(page.locator('#redo')).toBeEnabled();
  await page.keyboard.press('Meta+Shift+z'); await expect(page.locator('#map-name')).toContainText('旭川周辺');
  const waiting = page.waitForEvent('download'); await page.keyboard.press('Meta+Shift+e'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); expect((await waiting).suggestedFilename()).toBe('旭川周辺.png');
  await page.mouse.move(800, 500); await page.screenshot({ path: 'test-results/header-toolbar.png' });
}
test('左上のファイル編集アイコン・吹き出し・共通ショートカット・パンくず改名', headerWorkflow);

/** 全選択がUI文字を含まず、両モードの削除・復元と入力欄を区別するか確認する。@param fixture 画面 @returns 検証完了 */
async function selectAllWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2); doc.paint['4,4'] = 'water'; doc.trackLines = [{ id: 'line', start: { X: 1, Y: 1, SX: 0, SY: 0 }, end: { X: 1, Y: 1, SX: 2, SY: 0 } }];
  const plan = createFloorplan(doc, facility, true); facility.floorplan = plan; plan.floors['8,8'] = 'tatami'; plan.walkable = ['8,8'];
  await load(page, doc); await page.locator('#browser-edit').click(); await page.locator('#context').getByRole('button', { name: 'すべて選択', exact: true }).click();
  await expect(page.locator('#selection-info')).toHaveText('編集領域内をすべて選択'); expect(await page.evaluate(
    /** 文書テキストの選択を返す。@param なし @returns 選択文字列 */
    () => window.getSelection()?.toString()
  )).toBe(''); expect(await saved(page)).toEqual(doc);
  await page.keyboard.press('Delete'); const cleared = await saved(page); expect(cleared.facilities).toEqual([]); expect(cleared.paint).toEqual({}); expect(cleared.trackLines).toEqual([]); expect(cleared.cols).toBe(doc.cols);
  await page.keyboard.press('Meta+z'); expect(await saved(page)).toEqual(doc);
  await page.locator('#map-canvas').focus(); await page.keyboard.press('Meta+a'); await page.keyboard.press('Escape'); await expect(page.locator('#selection-info')).not.toHaveText('編集領域内をすべて選択');
  await page.locator('#map-name [data-action=map-back]').click({ button: 'right' }); await page.locator('#context').getByRole('button', { name: '名前変更', exact: true }).click(); const input = page.getByRole('dialog').locator('input[name=name]'); await input.fill('名称の全選択'); await input.press('Meta+a'); expect(await input.evaluate(
    /** 入力内の選択幅を読む。@param node 入力欄 @returns 選択幅 */
    (node) => (node as HTMLInputElement).selectionEnd! - (node as HTMLInputElement).selectionStart!
  )).toBe(6); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click();
  await page.locator('#map-canvas').click({ position: { x: 110, y: 110 }, button: 'right' }); await page.locator('#context').getByRole('button', { name: '間取りの編集' }).click(); await page.getByRole('button', { name: '履歴を破棄して切り替える', exact: true }).click(); await expect(page.locator('#plan-tools')).toBeVisible(); await page.locator('#stage').evaluate(/** 固定座標の操作に向けて原点へ移す。@param stage 表示領域 @param margin 余白 @returns なし */ (stage, margin) => stage.scrollTo(margin, margin), CANVAS_METRICS.viewMarginPx); await page.locator('#map-canvas').focus(); await page.keyboard.press('Meta+a'); await expect(page.locator('#selection-info')).toHaveText('編集領域内をすべて選択'); await page.screenshot({ path: 'test-results/select-all.png' });
  await page.keyboard.press('Delete'); const emptyPlan = (await saved(page)).facilities[0].floorplan!; expect(emptyPlan.site).toEqual([]); expect(emptyPlan.floors).toEqual({}); expect(emptyPlan.walkable).toEqual([]); expect(emptyPlan.cols).toBe(plan.cols); expect(emptyPlan.id).toBe(plan.id);
  await page.keyboard.press('Meta+z'); expect(await saved(page)).toEqual(doc);
  await page.locator('#map-canvas').focus(); await page.keyboard.press('Meta+a'); await page.locator('#map-canvas').click({ position: { x: 90, y: 90 } }); await expect(page.locator('#selection-info')).not.toHaveText('編集領域内をすべて選択');
}
test('編集領域のみ全選択・文字入力優先・解除・両モードの一括削除とUndo', selectAllWorkflow);

test('通行ブラシのドラッグは重複なく塗り、取消・Undo／Redoで復元する', /** 連続塗りと履歴・取消を検証する。@param fixture 画面 @returns 完了 */ async ({page}) => {
  const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;
  for(let y=4;y<12;y++)for(let x=4;x<16;x++)plan.site.push(key(x,y));plan.walkable=[key(4,4)];refreshPlanEntrances(plan);await load(page,doc);await openPlan(page);
  await page.getByRole('button',{name:'通行可能域を設定',exact:true}).click();await page.locator('#brush-size').fill('1');const box=(await page.locator('#map-canvas').boundingBox())!;
  await page.mouse.move(box.x+68,box.y+68);await page.mouse.down();await page.mouse.move(box.x+100,box.y+68,{steps:4});await page.mouse.up();const painted=(await saved(page)).facilities[0].floorplan!.walkable;expect(new Set(painted).size).toBe(painted.length);for(let x=4;x<=8;x++)expect(painted).toContain(key(x,4));
  await page.locator('#undo').click();expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual([key(4,4)]);await page.locator('#redo').click();expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual(painted);
  await page.mouse.move(box.x+68,box.y+76);await page.mouse.down();await page.mouse.move(box.x+100,box.y+76,{steps:4});await page.keyboard.press('Escape');await page.mouse.up();expect((await saved(page)).facilities[0].floorplan!.walkable).toEqual(painted);
});
