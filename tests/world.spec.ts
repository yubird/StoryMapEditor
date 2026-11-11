import { test, expect } from '@playwright/test';

test('ワールドの設定、広域制限、表示と破棄', /** 新規作成の操作を確認する。@param page ブラウザ画面 @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  await page.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('作品名')).toHaveValue('');
  await expect(dialog.getByLabel('1セルの縮尺').locator('option')).toHaveText(['2 km（地域間を細かく描く）', '4 km（複数地域を描く）', '8 km（広い範囲を描く）', '16 km（大陸規模を大まかに描く）']);
  await expect(dialog.getByText('描画範囲：512 km × 512 km')).toBeVisible();
  await dialog.getByLabel('作品名').fill('試験ワールド');
  await dialog.getByLabel('1セルの縮尺').selectOption('4');
  await expect(dialog.getByText('描画範囲：1024 km × 1024 km')).toBeVisible();
  await expect(dialog.getByRole('row', { name: /騎乗.*10 km\/h.*24分/ })).toBeVisible();
  await expect(dialog.getByLabel('列数')).toHaveAttribute('max', '2048');
  await dialog.getByLabel('広域ワールドを許可（最大4096セル）').check();
  await expect(dialog.getByLabel('列数')).toHaveAttribute('max', '4096');
  await dialog.getByLabel('列数').fill('2049');
  await dialog.getByLabel('広域ワールドを許可（最大4096セル）').uncheck();
  await dialog.getByRole('button', { name: '作成' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('広域ワールドを許可（最大4096セル）').check();
  await dialog.getByRole('button', { name: '作成' }).click();
  await expect(page.getByText('試験ワールド', { exact: true })).toBeVisible();
  await expect(page.getByText('2049列 × 256行', { exact: false })).toBeVisible();
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  await page.getByRole('button', { name: '全体表示' }).click();
  await page.getByRole('button', { name: 'ワールドを閉じる' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '破棄して閉じる' }).click();
  await expect(page.locator('#empty-map')).toBeVisible();
});

import type { Page } from '@playwright/test';

/** 新規ワールドを作成する。@param page 画面 @param cols 列数 @returns 完了 */
async function beginWorld(page: Page, cols = 256): Promise<void> {
  await page.goto('/'); await page.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true }).click();
  const dialog = page.getByRole('dialog'); await dialog.getByLabel('作品名').fill('編集テスト'); await dialog.getByLabel('列数').fill(String(cols)); await dialog.getByRole('button', { name: '作成' }).click();
  await expect(page.locator('.world-tools')).toBeVisible();
}
/** セルの中心の画面位置を返す。@param page 画面 @param x 基準列 @param y 基準行 @returns 画面座標 */
async function worldCell(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const box = (await page.getByLabel('ワールド表示キャンバス').boundingBox())!;
  const scroll = await page.locator('.world-stage').evaluate(/** スクロール位置を取得する。@param stage 表示枠 @returns オフセット */ stage => ({ x: stage.scrollLeft, y: stage.scrollTop }));
  return { x: box.x + 56 + (x + .5) * 16 - scroll.x, y: box.y + 56 + (y + .5) * 16 - scroll.y };
}
/** 基準セルをクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function clickWorld(page: Page, x: number, y: number): Promise<void> { const p = await worldCell(page, x, y); await page.mouse.click(p.x, p.y); }
/** 基準セル間をドラッグする。@param page 画面 @param start 始点 @param end 終点 @returns 完了 */
async function dragWorld(page: Page, start: [number, number], end: [number, number]): Promise<void> {
  const a = await worldCell(page, ...start), b = await worldCell(page, ...end); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 12 }); await page.mouse.up();
}

/** 表示倍率と端末倍率を考慮してセル中央の色を読む。@param page 画面 @param x 列 @param y 行 @returns RGBA */
async function worldPixel(page: Page, x: number, y: number): Promise<number[]> {
  return page.getByLabel('ワールド表示キャンバス').evaluate(/** Canvasの実画素を読む。@param canvas 描画面 @param at セル位置 @returns RGBA */ (canvas, at) => {
    const target = canvas as HTMLCanvasElement, ratio = target.width / target.getBoundingClientRect().width;
    return Array.from(target.getContext('2d')!.getImageData(Math.floor((56 + (at.x + .5) * 16) * ratio), Math.floor((56 + (at.y + .5) * 16) * ratio), 1, 1).data);
  }, { x, y });
}

test('ワールドのブラシ・履歴・計測・名称範囲と拡張の座標追従', /** 編集手順と結果を検証する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  await page.getByRole('button', { name: '森林・林', exact: true }).click(); await clickWorld(page, 2, 2);
  await expect.poll(/** ブラシが画面へ反映されるまで待つ。@param なし @returns RGBA */ () => worldPixel(page, 2, 2)).toEqual([226, 239, 217, 255]);
  await page.getByRole('button', { name: '選択・編集', exact: true }).click(); await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('森林・林');
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('選択なし');
  await expect.poll(/** Undo後の描画を確認する。@param なし @returns RGBA */ () => worldPixel(page, 2, 2)).toEqual([255, 254, 249, 255]);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); await clickWorld(page, 2, 2); await expect(page.locator('.world-selection')).toHaveText('森林・林');
  await page.getByRole('button', { name: '計測', exact: true }).click(); await dragWorld(page, [2, 4], [5, 8]); await expect(page.locator('.world-status')).toHaveText('距離：5 セル / 10 km'); await expect(page.locator('.world-selection')).toHaveText('5 セル / 10 km');
  await page.screenshot({ path: 'test-results/world-measurement.png' });
  await page.getByLabel('ワールド表示キャンバス').press('Escape');
  await expect(page.locator('[data-world-tool=select]')).toHaveClass(/active/); await expect(page.locator('[data-world-tool=measure]')).not.toHaveClass(/active/);
  await expect(page.locator('.world-selection')).toHaveText('選択なし'); await expect(page.locator('.world-status')).toHaveText('計測を解除しました。');
  await page.getByRole('button', { name: '名称範囲', exact: true }).click(); await dragWorld(page, [2, 10], [6, 12]);
  await page.getByRole('dialog').getByLabel('名称', { exact: true }).fill('北の国'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '選択・編集', exact: true }).click(); await dragWorld(page, [3, 11], [5, 12]); await expect(page.locator('.world-selection')).toHaveText('名称範囲：北の国');
  await clickWorld(page, 2, 10); await expect(page.locator('.world-selection')).toHaveText('選択なし');
  await clickWorld(page, 5, 12); await expect(page.locator('.world-selection')).toHaveText('名称範囲：北の国');
  await page.getByRole('button', { name: '左に列を追加', exact: true }).click(); await page.getByRole('dialog').getByLabel('追加数').fill('2'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await expect(page.locator('.world-dimensions')).toContainText('258列 × 256行'); await clickWorld(page, 4, 2); await expect(page.locator('.world-selection')).toHaveText('森林・林');
  await page.locator('.world-stage').evaluate(/** 描画と選択のスクロール追従を検証する。@param stage 表示枠 @returns なし */ stage => { stage.scrollLeft = 32; stage.scrollTop = 16; });
  await clickWorld(page, 4, 2); await expect(page.locator('.world-selection')).toHaveText('森林・林');
  await page.getByRole('button', { name: '消しゴム', exact: true }).click(); await clickWorld(page, 4, 2);
  await page.getByRole('button', { name: '選択・編集', exact: true }).click(); await clickWorld(page, 4, 2); await expect(page.locator('.world-selection')).toHaveText('選択なし');
  await page.locator('.world-view').getByLabel('北の向き', { exact: true }).selectOption('right'); await expect(page.locator('.world-view').getByLabel('北の向き', { exact: true })).toHaveValue('right');
  await page.getByRole('button', { name: '全体表示', exact: true }).click(); await expect(page.locator('.world-zoom')).not.toHaveText('100%');
});

test('ワールドの軌道と隧道を作成・選択・削除してUndoする', /** 共有ツールを基準セルで操作する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  await page.getByRole('button', { name: '街道', exact: true }).click(); await dragWorld(page, [2, 6], [15, 6]);
  await page.getByRole('button', { name: '隧道', exact: true }).click(); await clickWorld(page, 3, 6); await clickWorld(page, 13, 6);
  await page.getByRole('button', { name: '確定（Enter）', exact: true }).click();
  await page.getByRole('button', { name: '選択・編集', exact: true }).click(); await clickWorld(page, 3, 6); await expect(page.locator('.world-selection')).toContainText('隧道');
  await page.getByRole('button', { name: '選択を削除', exact: true }).click(); await clickWorld(page, 3, 6); await expect(page.locator('.world-selection')).toHaveText('街道');
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await clickWorld(page, 3, 6); await expect(page.locator('.world-selection')).toContainText('隧道');
  await page.getByRole('button', { name: '軌道', exact: true }).click(); await clickWorld(page, 2, 12); await clickWorld(page, 10, 12); await page.getByLabel('ワールド表示キャンバス').press('Enter');
  await page.getByRole('button', { name: '選択・編集', exact: true }).click(); await clickWorld(page, 6, 12); await expect(page.locator('.world-selection')).toHaveText('軌道');
  await page.getByRole('button', { name: '選択を削除', exact: true }).click(); await clickWorld(page, 6, 12); await expect(page.locator('.world-selection')).toHaveText('選択なし');
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await clickWorld(page, 6, 12); await expect(page.locator('.world-selection')).toHaveText('軌道');
});

test('2049セルへの拡張は初回のみ明示承認を要求する', /** 承認取消・上限・Undo後の承認を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page, 2048);
  await page.getByRole('button', { name: '右に列を追加', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('広域ワールドへの拡張'); await page.getByRole('dialog').getByRole('button', { name: '拡張', exact: true }).click();
  await expect(page.locator('.world-dimensions')).toContainText('2048列');
  await page.getByRole('button', { name: '右に列を追加', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await page.getByRole('dialog').getByRole('checkbox').check(); await page.getByRole('dialog').getByRole('button', { name: '拡張', exact: true }).click();
  await expect(page.locator('.world-dimensions')).toContainText('2049列'); await page.getByRole('button', { name: '戻す', exact: true }).click();
  await page.getByRole('button', { name: '右に列を追加', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.locator('.world-dimensions')).toContainText('2049列');
});

test('ワールドの共通アイコンパレットと描画域右上のブラシ操作', /** 選択ツールと表示位置の関係を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  const panel = page.locator('.world-brush-controls'), tools = page.locator('.world-tools');
  await expect(tools.getByRole('button', { name: '石垣', exact: true })).toHaveCount(0);
  await expect(panel).toBeHidden();
  for (const button of await tools.locator('button').all()) { await expect(button).toHaveClass(/icon-tool/); await expect(button.locator('svg')).toHaveCount(1); }
  await tools.getByRole('button', { name: '森林・林', exact: true }).hover(); await expect(page.getByRole('tooltip')).toContainText('森林・林');
  await tools.getByRole('button', { name: '森林・林', exact: true }).click(); await expect(panel).toBeVisible();
  await expect(panel.locator('.world-active-tool')).toHaveText('森林・林 · フリー'); await expect(panel.getByRole('group', { name: '消去対象' })).toBeHidden();
  await panel.getByRole('slider', { name: 'ブラシサイズ' }).fill('3'); await expect(panel.locator('.world-brush-info')).toHaveText('3 × 3セル（6 km × 6 km）');
  const area = (await page.locator('.world-map-area').boundingBox())!, box = (await panel.boundingBox())!;
  expect(area.x + area.width - box.x - box.width).toBeCloseTo(22, 0); expect(box.y - area.y).toBeCloseTo(12, 0);
  await tools.getByRole('button', { name: '消しゴム', exact: true }).click(); await expect(panel.getByRole('group', { name: '消去対象' })).toBeVisible();
  for (const name of ['選択・編集', '軌道', '隧道', '名称範囲', '計測']) { await tools.getByRole('button', { name, exact: true }).click(); await expect(panel).toBeHidden(); }
  await page.setViewportSize({ width: 1000, height: 720 }); await tools.getByRole('button', { name: '水域', exact: true }).click(); await expect(panel).toBeVisible();
  const narrowArea = (await page.locator('.world-map-area').boundingBox())!, narrowPanel = (await panel.boundingBox())!;
  expect(narrowArea.x + narrowArea.width - narrowPanel.x - narrowPanel.width).toBeCloseTo(22, 0);
});

test('WorldRouteで道路と経由地を結び所要時間を示す', /** km縮尺の距離・時間・経由地と解除を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  await page.getByRole('button', { name: '街道', exact: true }).click(); await dragWorld(page, [2, 6], [10, 6]);
  await page.getByRole('button', { name: 'その他の道', exact: true }).click(); await dragWorld(page, [6, 6], [6, 10]); await dragWorld(page, [6, 10], [10, 10]); await dragWorld(page, [10, 10], [10, 6]); await clickWorld(page, 20, 10);
  await page.getByRole('button', { name: 'ルート探索', exact: true }).click();
  await expect(page.locator('.world-brush-controls')).toBeHidden();
  await clickWorld(page, 1, 1); await expect(page.locator('.world-selection')).toContainText('街道またはその他の道');
  await clickWorld(page, 2, 6); await clickWorld(page, 10, 6);
  await expect(page.locator('.world-selection')).toContainText('行程 16,000m'); await expect(page.locator('.world-selection')).toContainText('普通：約240分');
  await expect.poll(/** 青い経路が実際に描かれるまで待つ。@param なし @returns 青が赤より強いか */ async () => { const color = await worldPixel(page, 4, 6); return color[2] > color[0]; }).toBe(true);
  await clickWorld(page, 6, 10); await expect(page.locator('.world-selection')).toContainText('行程 16,000m');
  await page.getByRole('button', { name: '経由地を追加', exact: true }).click(); await clickWorld(page, 6, 10);
  await expect(page.locator('.world-selection')).toContainText('経由地1か所'); await expect(page.locator('.world-selection')).toContainText(`行程 ${((12 + 2 * Math.SQRT2) * 2000).toLocaleString('ja-JP')}m`);
  await page.getByRole('button', { name: '経由地を追加', exact: true }).click(); await clickWorld(page, 20, 10);
  await expect(page.locator('.world-selection')).toContainText('到達できる道路経路がありません'); await expect(page.locator('.world-selection')).not.toContainText('行程');
  await clickWorld(page, 10, 10); await expect(page.locator('.world-selection')).toContainText('経由地2か所'); await expect(page.locator('.world-selection')).toContainText(`行程 ${((14 + Math.SQRT2) * 2000).toLocaleString('ja-JP')}m`);
  await page.getByRole('button', { name: 'ルート探索を解除', exact: true }).click(); await expect(page.locator('[data-world-tool=select]')).toHaveClass(/active/);
  await page.getByRole('button', { name: 'ルート探索', exact: true }).click(); await clickWorld(page, 2, 6); await page.getByLabel('ワールド表示キャンバス').press('Escape'); await expect(page.locator('[data-world-tool=select]')).toHaveClass(/active/);
});

/** 共通の長押しメニューから描き方を選ぶ。@param page 画面 @param tool ブラシ名 @param mode 描き方 @returns 完了 */
async function worldBrushMode(page: Page, tool: string, mode: string): Promise<void> {
  await page.locator('.world-tools').getByRole('button', { name: tool, exact: true }).hover(); await page.mouse.down();
  await expect(page.getByRole('menu', { name: 'ブラシの描き方' })).toBeVisible(); await page.mouse.up();
  await page.getByRole('menuitemradio', { name: mode, exact: true }).click();
  await expect(page.getByLabel('ワールド表示キャンバス')).toHaveAttribute('data-brush-mode', mode === '直線' ? 'line' : mode === 'ペン曲線' ? 'pen' : mode === '塗りつぶし' ? 'fill' : 'free');
}

test('ワールドの共通ブラシで直線・ペン曲線・閉塞塗りつぶしとUndoを使う', /** 確定前の一時状態、確定と取消を検証する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  await worldBrushMode(page, '森林・林', '直線'); await clickWorld(page, 2, 2); await clickWorld(page, 8, 2);
  await expect.poll(/** 直線の途中セルの描画を待つ。@param なし @returns RGBA */ () => worldPixel(page, 5, 2)).toEqual([226, 239, 217, 255]);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await expect.poll(/** 一操作のUndoで線が消えるか確認する。@param なし @returns RGBA */ () => worldPixel(page, 5, 2)).toEqual([255, 254, 249, 255]);
  await clickWorld(page, 2, 4); await page.getByLabel('ワールド表示キャンバス').press('Escape');
  await expect.poll(/** 取消で塗りが残らないか確認する。@param なし @returns RGBA */ () => worldPixel(page, 2, 4)).toEqual([255, 254, 249, 255]);
  await worldBrushMode(page, '森林・林', 'ペン曲線');
  await clickWorld(page, 2, 8); await clickWorld(page, 6, 8); await clickWorld(page, 6, 12); await clickWorld(page, 2, 12); await clickWorld(page, 2, 8);
  await expect(page.locator('.world-pen-actions .pen-controls')).toContainText('閉じたパス');
  await page.getByLabel('閉じたパスの描画', { exact: true }).selectOption('fill'); await page.locator('.world-pen-actions').getByRole('button', { name: '確定', exact: true }).click();
  await expect.poll(/** ペンの内部を含む確定を確認する。@param なし @returns RGBA */ () => worldPixel(page, 4, 10)).toEqual([226, 239, 217, 255]);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await expect.poll(/** ペン全体のUndoを確認する。@param なし @returns RGBA */ () => worldPixel(page, 4, 10)).toEqual([255, 254, 249, 255]);
  await worldBrushMode(page, '森林・林', 'フリー');
  await dragWorld(page, [12, 6], [18, 6]); await dragWorld(page, [18, 6], [18, 12]); await dragWorld(page, [18, 12], [12, 12]); await dragWorld(page, [12, 12], [12, 6]);
  await worldBrushMode(page, '森林・林', '塗りつぶし'); await clickWorld(page, 15, 9);
  await expect.poll(/** 閉じた内側の塗りを確認する。@param なし @returns RGBA */ () => worldPixel(page, 15, 9)).toEqual([226, 239, 217, 255]);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await expect.poll(/** 境界を残して内部の塗りだけ戻す。@param なし @returns RGBA */ () => worldPixel(page, 15, 9)).toEqual([255, 254, 249, 255]);
  await clickWorld(page, 1, 20); await expect(page.locator('.world-status')).toContainText('閉じた範囲の内側');
  await page.getByRole('button', { name: 'ワールドを閉じる' }).click(); await page.getByRole('dialog').getByRole('button', { name: '破棄して閉じる' }).click();
  await page.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true }).click(); await page.getByRole('dialog').getByLabel('作品名').fill('次のワールド'); await page.getByRole('dialog').getByRole('button', { name: '作成' }).click();
  await worldBrushMode(page, '森林・林', '直線'); await clickWorld(page, 2, 2); await clickWorld(page, 4, 2);
  await expect.poll(/** 再作成後も以前のイベントに妨げられず塗れるか確認する。@param なし @returns RGBA */ () => worldPixel(page, 3, 2)).toEqual([226, 239, 217, 255]);
});

test('WorldRouteは1セル幅の斜めの道を探索し√2の距離で計算する', /** 角接触の探索と表示を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); await page.getByRole('button', { name: '街道', exact: true }).click(); await dragWorld(page, [2, 4], [8, 10]);
  await page.getByRole('button', { name: 'ルート探索', exact: true }).click(); await clickWorld(page, 2, 4); await clickWorld(page, 8, 10);
  const meters = 6 * Math.SQRT2 * 2000;
  await expect(page.locator('.world-selection')).toContainText(`行程 ${meters.toLocaleString('ja-JP')}m`);
  await expect(page.locator('.world-selection')).toContainText(`普通：約${Math.ceil(meters / (4000 / 60))}分`);
  await expect(page.locator('.world-selection')).not.toContainText('到達できる道路経路がありません');
  await expect.poll(/** 斜めの経路が青く描画されることを確認する。@param なし @returns 青色が強いか */ async () => { const color = await worldPixel(page, 5, 7); return color[2] > color[0]; }).toBe(true);
});

test('計測はEscapeで表示を消し、地域と同じく直前のツールに戻る', /** ブラシからの計測とドラッグ途中の取消を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); await page.getByRole('button', { name: '森林・林', exact: true }).click(); await page.getByRole('button', { name: '計測', exact: true }).click();
  const start = await worldCell(page, 2, 4), end = await worldCell(page, 5, 8);
  await page.mouse.move(start.x, start.y); await page.mouse.down(); await page.mouse.move(end.x, end.y, { steps: 5 }); await expect(page.locator('.world-selection')).toHaveText('5 セル / 10 km');
  await page.keyboard.press('Escape'); await page.mouse.up();
  await expect(page.locator('[data-world-tool=forest]')).toHaveClass(/active/); await expect(page.locator('[data-world-tool=measure]')).not.toHaveClass(/active/);
  await expect(page.locator('.world-selection')).not.toContainText(' km'); await expect(page.locator('.world-brush-controls')).toBeVisible();
});

test('目印の配置・名称補足・ワールド色・移動・拡張・削除Undo', /** 地域を作らずに目印を操作する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page); await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
  let palette = page.getByRole('dialog');
  await expect(palette.getByRole('heading')).toHaveText('カラーパレット — ワールド');
  await expect(palette.locator('.palette-row').first().locator('[name=color]')).toBeDisabled(); await expect(palette.locator('.palette-row').first().locator('[name=name]')).toHaveAttribute('readonly', '');
  await palette.getByRole('button', { name: '色を追加', exact: true }).click(); await palette.locator('.palette-row').last().locator('[name=name]').fill('関所色'); await palette.locator('.palette-row').last().locator('[name=color]').fill('#c74635'); await palette.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '目印を置く', exact: true }).click(); await expect(page.locator('.world-brush-controls')).toBeHidden(); await clickWorld(page, 5, 5);
  let settings = page.getByRole('dialog'); await settings.getByLabel('名称', { exact: true }).fill('関所'); await settings.getByLabel('補足', { exact: true }).fill('国境の検問'); await settings.getByRole('button', { name: '関所色', exact: true }).click(); await settings.getByRole('button', { name: '確定', exact: true }).click();
  await expect(page.locator('.world-selection')).toHaveText('目印：関所\n国境の検問\n色：関所色');
  await page.screenshot({ path: 'test-results/world-landmark.png' });
  await page.getByRole('button', { name: '選択・編集', exact: true }).click(); await dragWorld(page, [5, 5], [7, 6]);
  await clickWorld(page, 5, 5); await expect(page.locator('.world-selection')).toHaveText('選択なし'); await clickWorld(page, 7, 6); await expect(page.locator('.world-selection')).toContainText('目印：関所');
  await page.getByRole('button', { name: '設定を編集', exact: true }).click(); settings = page.getByRole('dialog'); await expect(settings.getByLabel('補足', { exact: true })).toHaveValue('国境の検問'); await settings.getByLabel('補足', { exact: true }).fill('北門'); await settings.getByRole('button', { name: '確定', exact: true }).click(); await expect(page.locator('.world-selection')).toContainText('北門');
  await page.getByRole('button', { name: '左に列を追加', exact: true }).click(); await page.getByRole('dialog').getByLabel('追加数').fill('2'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await clickWorld(page, 7, 6); await expect(page.locator('.world-selection')).toHaveText('選択なし'); await clickWorld(page, 9, 6); await expect(page.locator('.world-selection')).toContainText('目印：関所');
  await page.getByRole('button', { name: '選択を削除', exact: true }).click(); await clickWorld(page, 9, 6); await expect(page.locator('.world-selection')).toHaveText('選択なし'); await page.getByRole('button', { name: '戻す', exact: true }).click(); await clickWorld(page, 9, 6); await expect(page.locator('.world-selection')).toContainText('目印：関所');
  await page.getByRole('button', { name: 'カラーパレット', exact: true }).click(); palette = page.getByRole('dialog'); await palette.locator('.palette-row').last().locator('[name=name]').fill('赤色'); await palette.getByRole('button', { name: '確定', exact: true }).click(); await expect(page.locator('.world-selection')).toHaveText('目印：関所\n北門\n色：赤色');
  await page.getByRole('button', { name: 'カラーパレット', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '赤色を削除', exact: true }).click();
  const confirmation = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: '使用中の色を削除', exact: true }) });
  await expect(confirmation).toContainText('目印：関所'); await confirmation.getByRole('button', { name: '削除', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); await expect(page.locator('.world-selection')).toContainText('色：標準色');
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await clickWorld(page, 9, 6); await expect(page.locator('.world-selection')).toContainText('色：赤色');
});
