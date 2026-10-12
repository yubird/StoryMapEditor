import { test, expect, type Page } from '@playwright/test';
import { gzipSync, gunzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan, changePlanDivision } from '../src/features/floorplan/document.ts';
import { installConnection } from '../src/features/floorplan/levels.ts';
import { key, point } from '../src/utils/grid.ts';
import type { MapDocument } from '../src/models/map.ts';

/** 地下接続を試す1階を作る。@param built 床を作るか @returns 文書 */
function documentWithPlan(built = true): MapDocument {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = [];
  for (let y = 4; y < 48; y++) for (let x = 4; x < 48; x++) { plan.site.push(key(x, y)); if (built) plan.floors[key(x, y)] = x < 24 ? 'wood' : 'tatami'; }
  return doc;
}
/** 文書を読み込んで施設の間取りを開く。@param page 画面 @param doc 文書 @returns 完了 */
async function open(page: Page, doc: MapDocument): Promise<void> {
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'levels.storymap', mimeType: 'application/x-storymap', buffer: gzipSync(JSON.stringify(doc)) }); await expect(page.locator('#status')).toContainText('読み込みました');
  await page.locator('#map-canvas').click({ position: { x: 110, y: 110 }, button: 'right' }); await page.locator('#context').getByRole('button', { name: '間取りの編集' }).click();
}
/** 基準セルをクリックする。@param page 画面 @param x 基準列 @param y 基準行 @returns 完了 */
async function clickCell(page: Page, x: number, y: number): Promise<void> { await page.locator('#map-canvas').click({ position: { x: 32 + (x + .5) * 32, y: 32 + (y + .5) * 32 } }); }
/** 基準交点間をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page: Page, a: [number, number], b: [number, number]): Promise<void> { const box = (await page.locator('#map-canvas').boundingBox())!; await page.mouse.move(box.x + 32 + a[0] * 32, box.y + 32 + a[1] * 32); await page.mouse.down(); await page.mouse.move(box.x + 32 + b[0] * 32, box.y + 32 + b[1] * 32, { steps: 6 }); await page.mouse.up(); }
/** 文書を保存して読み取る。@param page 画面 @returns 文書 */
async function saved(page: Page): Promise<MapDocument> {
  const wait = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const file = await wait; return JSON.parse(gunzipSync(await readFile((await file.path())!)).toString('utf8')) as MapDocument;
}
/** 消しゴムの対象を指定する。@param page 画面 @param target 対象 @returns 完了 */
async function erase(page: Page, target: string): Promise<void> { await page.getByRole('button', { name: '消しゴム', exact: true }).click(); for (const item of await page.locator('[data-erase-target]').all()) await item.setChecked(await item.getAttribute('data-erase-target') === target); }
/** 梯子・地下掘削・制限・保存・撤去・履歴を画面で確認する。@param fixture 画面 @returns 完了 */
async function workflow({ page }: { page: Page }): Promise<void> {
  const initial = documentWithPlan(); await open(page, initial); await expect(page.getByRole('button', { name: '地下1階', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '梯子を置く' }).click(); await clickCell(page, 5, 5); await page.getByRole('button', { name: '→', exact: true }).click();
  await expect(page.locator('#selection-actions')).toContainText('設置できます'); expect(await saved(page)).toEqual(initial);
  await page.screenshot({ path: 'test-results/phase4-ladder-preview.png' });
  await page.getByRole('button', { name: '設置を確定' }).click(); const installed = await saved(page); const root = installed.facilities[0].floorplan!; expect(root.connections![0].direction).toBe('right'); expect(root.basement!.site).toHaveLength(16); expect(root.floors['20,20']).toBe('hole');
  await page.getByRole('button', { name: '地下1階', exact: true }).click(); await expect(page.locator('#map-name')).toContainText('地下1階');
  for (const name of ['窓を置く', '塀を描く', '水域', '駅を置く／ドラッグ']) await expect(page.getByRole('button', { name, exact: true })).toBeHidden();
  await page.getByRole('button', { name: '掘る', exact: true }).click(); await expect(page.locator('#brush-controls')).toBeVisible(); await clickCell(page, 5, 6);
  await page.getByRole('button', { name: '石敷き', exact: true }).click(); await clickCell(page, 5, 6); let doc = await saved(page); expect(doc.facilities[0].floorplan!.basement!.floors['20,24']).toBe('stone');
  await erase(page, 'excavation'); await clickCell(page, 5, 6); await expect(page.locator('#toast')).toContainText('床'); expect(await saved(page)).toEqual(doc);
  await clickCell(page, 5, 5); await expect(page.locator('#toast')).toContainText('地下出口'); expect(await saved(page)).toEqual(doc);
  await page.getByRole('button', { name: '掘る', exact: true }).click(); await clickCell(page, 15, 5); expect(await saved(page)).toEqual(doc);
  await page.screenshot({ path: 'test-results/phase4-basement.png' });
  await page.getByRole('button', { name: '壁を描く', exact: true }).click(); await drag(page, [5, 7], [6, 7]);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click(); await drag(page, [5.25, 7], [5.75, 7]); doc = await saved(page);
  expect(doc.facilities[0].floorplan!.basement!.walls).toHaveLength(1); expect(doc.facilities[0].floorplan!.basement!.fixtures).toHaveLength(1);
  await page.getByRole('button', { name: '埋める', exact: true }).click(); await clickCell(page, 5, 6); const filled = (await saved(page)).facilities[0].floorplan!.basement!;
  expect(filled.floors).toEqual({}); expect(filled.walls).toEqual([]); expect(filled.fixtures).toEqual([]); expect(filled.site).toHaveLength(16);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(doc);
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'PNG出力' }).click(); expect((await download).suggestedFilename()).toContain('地下1階.png');
  await page.getByRole('button', { name: '1階', exact: true }).click(); await page.getByRole('button', { name: '選択・編集', exact: true }).click(); await clickCell(page, 5, 5); await page.getByRole('button', { name: '接続を撤去' }).click();
  await expect(page.getByRole('dialog')).toContainText('地下構造をすべて削除'); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click(); expect(await saved(page)).toEqual(doc);
  await page.getByRole('button', { name: '接続を撤去' }).click(); await page.getByRole('dialog').getByRole('button', { name: '地下構造も削除' }).click();
  let removed = await saved(page); expect(removed.facilities[0].floorplan!.floors).toEqual(initial.facilities[0].floorplan!.floors); expect(removed.facilities[0].floorplan!.basement).toBeUndefined();
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(doc); await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect(await saved(page)).toEqual(removed);
  await open(page, doc); await page.getByRole('button', { name: '地下1階', exact: true }).click(); expect(await saved(page)).toEqual(doc);
}
/** 未建築・範囲外を拒否し、長押し種別と向きプレビューを検証する。@param fixture 画面 @returns 完了 */
async function placement({ page }: { page: Page }): Promise<void> {
  const blank = documentWithPlan(false); await open(page, blank); for (const name of ['梯子を置く', '階段を置く']) { const button = page.getByRole('button', { name, exact: true }); await expect(button).toBeVisible(); await expect(button).toBeDisabled(); } expect(await saved(page)).toEqual(blank);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 5, 5); await expect(page.getByRole('button', { name: '階段を置く', exact: true })).toBeEnabled(); await expect(page.getByRole('button', { name: '梯子を置く' })).toBeEnabled();
  await erase(page, 'floors'); await clickCell(page, 5, 5); await expect(page.getByRole('button', { name: '梯子を置く' })).toBeDisabled();
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await expect(page.getByRole('button', { name: '梯子を置く' })).toBeEnabled();
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); await expect(page.getByRole('button', { name: '階段を置く', exact: true })).toBeDisabled();
  const initial = documentWithPlan(); await open(page, initial); const stairs = page.getByRole('button', { name: '階段を置く', exact: true }); await stairs.hover(); await page.mouse.down(); await page.waitForTimeout(450); await page.mouse.up();
  await page.getByRole('menuitemradio', { name: '急（2セル）・広（1m）' }).click(); await clickCell(page, 5, 5); await page.getByRole('button', { name: '→', exact: true }).click(); await page.screenshot({ path: 'test-results/phase4-stairs-preview.png' }); await page.getByRole('button', { name: '設置を確定' }).click();
  const doc = await saved(page), root = doc.facilities[0].floorplan!; expect(root.connections![0].stairKind).toBe('steep'); expect(Object.values(root.floors).filter(isHole)).toHaveLength(32);
  await stairs.click(); await clickCell(page, 11, 5); await page.getByRole('button', { name: '→', exact: true }).click(); await expect(page.getByRole('button', { name: '設置を確定' })).toBeDisabled(); expect(await saved(page)).toEqual(doc); await page.keyboard.press('Escape'); await expect(page.getByRole('button', { name: '設置を確定' })).toHaveCount(0);
  /** 穴のセルを数える。@param floor 床材 @returns 穴か */
  function isHole(floor: string | undefined): boolean { return floor === 'hole'; }
}
test('梯子から地下を解放・掘削と消去制約・保存・撤去・Undo／Redo', workflow);
test('未建築と範囲外の接続拒否・長押しで急階段・キャンセル', placement);

/** 複数接続の一つだけを撤去し、地下側消しゴムの最後の撤去は確認する。@param fixture 画面 @returns 完了 */
async function multipleConnections({ page }: { page: Page }): Promise<void> {
  await open(page, documentWithPlan()); await page.getByRole('button', { name: '梯子を置く' }).click();
  await clickCell(page, 5, 5); await page.getByRole('button', { name: '↓', exact: true }).click(); await page.getByRole('button', { name: '設置を確定' }).click();
  await clickCell(page, 7, 5); await page.getByRole('button', { name: '設置を確定' }).click(); const both = await saved(page);
  await page.getByRole('button', { name: '選択・編集', exact: true }).click(); await clickCell(page, 5, 5); await page.getByRole('button', { name: '接続を撤去' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0); const single = await saved(page); expect(single.facilities[0].floorplan!.connections).toHaveLength(1); expect(single.facilities[0].floorplan!.basement).toEqual(both.facilities[0].floorplan!.basement);
  await page.getByRole('button', { name: '地下1階', exact: true }).click(); await erase(page, 'connections'); await clickCell(page, 7, 5); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click(); expect(await saved(page)).toEqual(single);
  await clickCell(page, 7, 5); await page.getByRole('dialog').getByRole('button', { name: '地下構造も削除' }).click(); await expect(page.locator('#map-name')).toContainText('1階'); expect((await saved(page)).facilities[0].floorplan!.basement).toBeUndefined();
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(single);
}
test('複数接続の一部撤去は地下を維持・地下側消しゴムの最終撤去と取消', multipleConnections);

/** 全方向・両階・半幅・プレビューで開始三角形と終端の行き先を確認する。@param fixture 画面 @returns 完了 */
async function directionMarkers({ page }: { page: Page }): Promise<void> {
  await page.goto('/');
  const samples = await page.evaluate(
    /** 実際の描画関数で開始面を採色し、文字の位置と向きを取得する。@param なし @returns 描画別の結果 */
    async () => {
      const modulePath = '/src/features/floorplan/render.ts', { drawLevelConnections } = await import(modulePath), canvas = document.createElement('canvas'); canvas.width = 600; canvas.height = 600;
      const ctx = canvas.getContext('2d')!, results = [], original = ctx.fillText.bind(ctx);
      let label = { text: '', x: 0, y: 0, a: 0, b: 0 };
      /** 終端文字と回転を記録して描画する。@param text 文字 @param x 横位置 @param y 縦位置 @returns なし */
      ctx.fillText = function (text: string, x: number, y: number): void { const matrix = ctx.getTransform(); label = { text, x, y, a: matrix.a, b: matrix.b }; original(text, x, y); };
      for (const direction of ['top', 'bottom', 'left', 'right'] as const) for (const [kind, stairKind] of [['ladder', 'standard'], ['stairs', 'standard'], ['stairs', 'steep']] as const) for (const lower of [false, true]) for (const preview of [false, true]) for (const width of [1, .5] as const) {
        ctx.clearRect(0, 0, 600, 600);
        drawLevelConnections(ctx, [{ id: 'test', kind, stairKind, direction, target: 0, width, origin: { x: 3, y: 3 }, previousFloors: {} }], 60, 0, 0, lower, preview);
        const dx = direction === 'left' ? -1 : direction === 'right' ? 1 : 0, dy = direction === 'top' ? -1 : direction === 'bottom' ? 1 : 0;
        const cx = 180 + (dx ? .5 : width / 2) * 60, cy = 180 + (dy ? .5 : width / 2) * 60, count = kind === 'ladder' ? 1 : stairKind === 'standard' ? 3 : 2;
        // 底辺近くと頂点近くの中心を調べ、長方形の線から三角形へ変わったことも確認する。
        results.push({ direction, kind, lower, preview, width, start: [...ctx.getImageData(Math.round(cx - dx * 28), Math.round(cy - dy * 28), 1, 1).data], apex: [...ctx.getImageData(Math.round(cx - dx * 21), Math.round(cy - dy * 21), 1, 1).data], label: { ...label }, endX: cx + dx * (count - .75) * 60, endY: cy + dy * (count - .75) * 60 });
      }
      return results;
    });
  for (const sample of samples) {
    expect(sample.start[2], JSON.stringify(sample)).toBeGreaterThan(sample.start[0] + 60);
    expect(sample.apex[2], JSON.stringify(sample)).toBeGreaterThan(sample.apex[0] + 60);
    expect(sample.label.text).toBe(sample.lower ? '上' : '下'); expect(sample.label.x).toBeCloseTo(sample.endX); expect(sample.label.y).toBeCloseTo(sample.endY);
    expect(sample.label.a).toBe(1); expect(sample.label.b).toBe(0);
  }
}
test('階段・梯子の開始面は薄い三角形・終端の上下は現在階基準で正立表示', directionMarkers);

/** キャンバスの基準座標にある画素を読む。@param page 画面 @param x 基準列 @param y 基準行 @returns RGBA */
async function canvasPixel(page: Page, x: number, y: number): Promise<number[]> {
  return page.locator('#map-canvas').evaluate(
    /** 実際の編集キャンバスの画素を端末の解像度に合わせて読む。@param canvas 描画要素 @param at 基準座標 @returns RGBA */
    (canvas: HTMLCanvasElement, at: { x: number; y: number }) => { const ratio = canvas.width / canvas.getBoundingClientRect().width; return [...canvas.getContext('2d')!.getImageData(Math.round((32 + at.x * 32) * ratio), Math.round((32 + at.y * 32) * ratio), 1, 1).data]; }, { x, y });
}
/** Canvas再描画の採色を、アンチエイリアスの微差を許して比較する。@param actual 再描画色 @param expected 元の色 @returns なし */
function expectSamePixel(actual: number[], expected: number[]): void { for (let i = 0; i < 4; i++) expect(Math.abs(actual[i] - expected[i])).toBeLessThanOrEqual(4); }
/** 地下の敷地境界と参考壁の初期表示・切り替え・非編集性を確認する。@param fixture 画面 @returns 完了 */
async function referenceOverlay({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(), root = doc.facilities[0].floorplan!;
  root.walls.push({ id: 'reference-wall', kind: 'wall', start: point(8, 12, 4), end: point(16, 12, 4) }, { id: 'reference-fence', kind: 'fence', start: point(8, 32, 4), end: point(16, 32, 4) });
  installConnection(root, { id: 'reference-ladder', kind: 'ladder', stairKind: 'standard', direction: 'bottom', target: 0, sourceLevel: 1, width: 1, origin: { x: 5, y: 5 }, previousFloors: {} });
  await open(page, doc); await page.getByRole('button', { name: '地下1階', exact: true }).click(); const toggle = page.getByRole('checkbox', { name: '1階の壁を透過表示', exact: true }); await expect(toggle).toBeChecked();
  const wallVisible = await canvasPixel(page, 3, 3), fenceVisible = await canvasPixel(page, 3, 8), boundaryVisible = await canvasPixel(page, 1, 2);
  await page.screenshot({ path: 'test-results/phase4-reference-overlay.png' });
  await clickCell(page, 3, 3); await expect(page.getByRole('button', { name: '選択した対象を削除' })).toHaveCount(0);
  await toggle.click(); await expect(toggle).not.toBeChecked();
  const wallHidden = await canvasPixel(page, 3, 3); expect(wallVisible).not.toEqual(wallHidden); expect(wallVisible[2]).toBeGreaterThan(wallHidden[2]);
  expectSamePixel(await canvasPixel(page, 3, 8), fenceVisible); expectSamePixel(await canvasPixel(page, 1, 2), boundaryVisible); expect(boundaryVisible[2]).toBeGreaterThan(boundaryVisible[0]); expect(await saved(page)).toEqual(doc);
  await page.getByRole('button', { name: '1階', exact: true }).click(); await page.getByRole('button', { name: '地下1階', exact: true }).click(); await expect(toggle).not.toBeChecked();
  await toggle.click(); expectSamePixel(await canvasPixel(page, 3, 3), wallVisible); expect(await saved(page)).toEqual(doc);
}
test('地下の敷地境界・1階壁の初期透過表示と切り替え・参考壁は編集不可', referenceOverlay);

/** 半幅のメニュー、隣接する逆向き階段、梯子の保存と再読込を確認する。@param fixture 画面 @returns 完了 */
async function halfWidthWorkflow({ page }: { page: Page }): Promise<void> {
  await open(page, documentWithPlan());
  const stairs = page.getByRole('button', { name: '階段を置く', exact: true });
  await stairs.focus(); await stairs.press('ArrowDown');
  await page.getByRole('menuitemradio', { name: '標準（3セル）・半（0.5m）', exact: true }).click();
  await clickCell(page, 5, 5); await page.getByRole('button', { name: '↓', exact: true }).click(); await page.getByRole('button', { name: '設置を確定' }).click();
  await stairs.click(); await clickCell(page, 4.5, 7); await page.getByRole('button', { name: '↑', exact: true }).click(); await page.getByRole('button', { name: '設置を確定' }).click();
  const ladder = page.getByRole('button', { name: '梯子を置く', exact: true }); await ladder.focus(); await ladder.press('ArrowDown');
  await page.getByRole('menuitemradio', { name: '半（0.5m）', exact: true }).click(); await clickCell(page, 7, 5); await page.getByRole('button', { name: '設置を確定' }).click();
  const doc = await saved(page), root = doc.facilities[0].floorplan!;
  expect(root.connections).toHaveLength(3); for (const c of root.connections!) expect(c.width).toBe(0.5);
  expect(Object.values(root.floors).filter(isHole)).toHaveLength(56);
  /** 穴の床を数える。@param floor 床材 @returns 穴か */
  function isHole(floor: unknown): boolean { return floor === 'hole'; }
  await page.screenshot({ path: 'test-results/phase4-half-width.png' });
  await open(page, doc); expect(await saved(page)).toEqual(doc);
  for (const division of [1, 2] as const) {
    const initial = documentWithPlan(); initial.facilities[0].floorplan = changePlanDivision(initial.facilities[0].floorplan!, division); await open(page, initial);
    await ladder.focus(); await ladder.press('ArrowDown'); const half = page.getByRole('menuitemradio', { name: '半（0.5m）', exact: true });
    if (division === 1) await expect(half).toBeDisabled(); else await expect(half).toBeEnabled(); await page.keyboard.press('Escape');
  }
}
test('半幅の逆向き階段を隣接配置・半幅梯子・保存と再読込', halfWidthWorkflow);

/** 接続をCommand付きでドラッグする。@param page 画面 @param a 移動元 @param b 移動先 @returns 完了 */
async function dragConnection(page: Page, a: [number, number], b: [number, number]): Promise<void> {
  await page.keyboard.down('Meta'); await drag(page, a, b); await page.keyboard.up('Meta');
}
/** 両階からの接続移動・床保持・障害物による取消・履歴を確認する。@param fixture 画面 @returns 完了 */
async function moveWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(), root = doc.facilities[0].floorplan!;
  for (const x of [5, 9]) installConnection(root, { id: `ladder-${x}`, sourceLevel: 1, width: 1, kind: 'ladder', stairKind: 'standard', direction: 'bottom', target: 0, origin: { x, y: 5 }, previousFloors: {} });
  for (let y = 16; y < 32; y++) for (let x = 16; x < 44; x++) if (!root.basement!.site.includes(key(x, y))) root.basement!.site.push(key(x, y));
  root.basement!.walls.push({ id: 'obstacle', kind: 'wall', start: point(30, 20, 4), end: point(30, 24, 4) });
  for (let y = 20; y < 24; y++) for (const x of [24, 25, 26, 27, 32, 33, 34, 35]) root.basement!.floors[key(x, y)] = 'stone';
  await open(page, doc); await dragConnection(page, [5.5, 5.5], [6.5, 5.5]);
  const moved = await saved(page), plan = moved.facilities[0].floorplan!; expect(plan.connections![0].origin).toEqual({ x: 6, y: 5 }); expect(plan.floors['20,20']).toBe('wood'); expect(plan.floors['24,20']).toBe('hole'); expect(plan.basement!.floors).toEqual(root.basement!.floors);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(doc); await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect(await saved(page)).toEqual(moved);
  await dragConnection(page, [6.5, 5.5], [7.5, 5.5]); await expect(page.locator('#toast')).toContainText('移動を取り消しました'); expect(await saved(page)).toEqual(moved);
  await dragConnection(page, [6.5, 5.5], [9.5, 5.5]); await expect(page.locator('#toast')).toContainText('別の階段・梯子'); expect(await saved(page)).toEqual(moved);
  await page.getByRole('button', { name: '地下1階', exact: true }).click(); await dragConnection(page, [6.5, 5.5], [8.5, 5.5]);
  const undergroundMoved = await saved(page); expect(undergroundMoved.facilities[0].floorplan!.connections![0].origin).toEqual({ x: 8, y: 5 }); expect(undergroundMoved.facilities[0].floorplan!.basement!.floors).toEqual(root.basement!.floors);
  await open(page, undergroundMoved); expect(await saved(page)).toEqual(undergroundMoved);
}
test('Commandドラッグで両階から接続移動・床保持・遮蔽物と他接続は警告取消・Undo／Redo', moveWorkflow);
