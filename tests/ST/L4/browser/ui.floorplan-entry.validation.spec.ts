/**
 * @file 間取りの検証表示が施設名の向きや表示状態に応じた位置に出ることを確認する。
 * @see [地域と間取りの入場制限](../../../../docs/specs/L4/ui.region-entry.md)
 */
import { test, expect } from '@playwright/test';

test('検証表示は施設外形ではなく、横書き・縦書きの名称と非表示時の名称位置に追従する', /** 名称の配置と表示範囲に対する位置を検証する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(/** 実Canvasの文字幅と検証マーカー位置を比較する。@param なし @returns 各表示の座標 */ async () => {
    const validationPath = '/src/features/map/plan-validation.ts', documentPath = '/src/features/map/document.ts';
    const { renderPlanValidation } = await import(validationPath);
    const { createDocument, addFacility } = await import(documentPath);
    const doc = createDocument(16, 16), facility = addFacility(doc, 2, 2), layer = document.createElement('div'), ctx = document.createElement('canvas').getContext('2d')!;
    facility.name = '学舎'; facility.fontSize = 20; facility.label = { X: 6, Y: 5, SX: 0, SY: 0 };
    ctx.font = '500 20px system-ui, sans-serif'; const measured = ctx.measureText('学舎').width;
    facility.kind = 'station'; // 幅が狭い駅でも名称の全文幅を使う。施設外形から離した名称位置に配置する。
    const positions = [];
    for (const writing of ['horizontal', 'vertical'] as const) {
      facility.writing = writing;
      renderPlanValidation(ctx, layer, doc, /** 検証中の状態を返す。@param なし @returns 検証中 */ () => ({ status: 'checking' }), 32, 0, 0, 800, 600);
      const marker = layer.lastElementChild as HTMLElement; positions.push({ x: parseFloat(marker.style.left), y: parseFloat(marker.style.top) }); layer.replaceChildren();
    }
    facility.kind = 'facility'; facility.writing = 'horizontal'; facility.name = 'とても長い施設名'; facility.cells = ['0,0', '1,0', '2,0', '3,0'];
    renderPlanValidation(ctx, layer, doc, /** 検証中を返す。@param なし @returns 検証中 */ () => ({ status: 'checking' }), 32, 0, 0, 800, 600);
    const truncatedX = parseFloat((layer.lastElementChild as HTMLElement).style.left), ellipsisWidth = ctx.measureText('…').width; layer.replaceChildren();
    facility.name = '';
    renderPlanValidation(ctx, layer, doc, /** エラーの状態を返す。@param なし @returns エラー */ () => ({ status: 'error', error: '試験' }), 32, 0, 0, 800, 600);
    const marker = layer.lastElementChild as HTMLElement;
    return { positions, measured, truncatedX, ellipsisWidth, hidden: { x: parseFloat(marker.style.left), y: parseFloat(marker.style.top) } };
  });
  expect(result.positions[0].x).toBeCloseTo(192 + result.measured / 2 + 6); expect(result.positions[0].y).toBe(150);
  expect(result.positions[1]).toEqual({ x: 208, y: 150 });
  expect(result.truncatedX).toBeCloseTo(192 + result.ellipsisWidth / 2 + 6);
  expect(result.hidden).toEqual({ x: 198, y: 150 });
});
