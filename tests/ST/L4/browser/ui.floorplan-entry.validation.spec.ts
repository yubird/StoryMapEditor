/**
 * @file 間取りの検証表示が名称に依存せず、保存後も対象施設の敷地を指すことを確認する。
 * @see [地域と間取りの入場制限](../../../../docs/specs/L4/ui.region-entry.md)
 */
import { test, expect } from '@playwright/test';
import { packageFixture } from '../../../helpers/package.ts';
import { openPackage } from '../../../helpers/package-open.ts';
import { canvasPoint } from '../../../helpers/canvas.ts';

test('検証表示は横書き・縦書き・長い名称・移動・非表示にかかわらず対象の敷地内に収まる',
  /** 名称と検証状態を変え、実際の表示位置と理由を確認する。@param fixture 画面 @returns 完了 */
  async ({ page }) => {
    await page.goto('/');
    const positions = await page.evaluate(
      /** 同名の隣接施設の片方を検証する。@param なし @returns マークの位置と寸法 */
      async () => {
        const validationPath = '/src/features/map/plan-validation.ts', documentPath = '/src/features/map/document.ts';
        const { renderPlanValidation } = await import(validationPath);
        const { createDocument, addFacility } = await import(documentPath);
        const doc = createDocument(16, 16), facility = addFacility(doc, 3, 2), layer = document.createElement('div');
        document.body.append(layer);
        layer.style.cssText = 'position:fixed;inset:0;z-index:1000;pointer-events:none';
        addFacility(doc, 4, 2).name = '工房';
        const positions = [];
        for (const [i,name] of ['工房','工房','とても長い施設名','','工房'].entries()) {
          facility.name = name;
          facility.writing = i === 1 ? 'vertical' : 'horizontal';
          if (i >= 2) facility.label = { X: 6, Y: 5, SX: 0, SY: 0 };
          layer.replaceChildren();
          renderPlanValidation(layer, doc,
            /** 対象だけに検証状態を指定する。@param item 施設 @returns 状態 */
            (item: unknown) => item !== facility ? null : i === 4 ? { status: 'error', error: '試験エラー' } : { status: 'checking' },
            32, 0, 0, 800, 600);
          const marker = layer.querySelector<HTMLElement>('.plan-validation')!;
          const { x, y, width, height } = marker.getBoundingClientRect();
          positions.push({ x, y, width, height });
        }
        return positions;
      });
    for (const placement of positions) expect(placement).toEqual({ x: 104, y: 68, width: 20, height: 20 });
    const warning = page.getByRole('img', { name: '工房: 間取りを開けません: 試験エラー' });
    await expect(warning).toHaveAttribute('data-state', 'error');
    await warning.focus();
    await expect(warning.getByRole('tooltip')).toHaveText('間取りを開けません: 試験エラー');
    await warning.blur();
    await expect(warning.getByRole('tooltip')).toBeHidden();
    await warning.hover();
    await expect(warning.getByRole('tooltip')).toBeVisible();
  });

test('縮小時は14pxまで敷地内、25%では同時検証中とエラーの3施設に引き出し線を付ける',
  /** 倍率と動きの軽減設定を変えて寸法と始点を確認する。@param fixture 画面 @returns 完了 */
  async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const result = await page.evaluate(
      /** 同じ並びで縮小と引き出し表示を比較する。@param なし @returns 各表示の計測値 */
      async () => {
        const validationPath = '/src/features/map/plan-validation.ts', documentPath = '/src/features/map/document.ts';
        const { renderPlanValidation } = await import(validationPath);
        const { createDocument, addFacility } = await import(documentPath);
        const doc = createDocument(16, 16), layer = document.createElement('div');
        document.body.append(layer);
        for (let x = 2; x < 5; x++) addFacility(doc,x,2).name = '工房';
        const results = [];
        for (const scale of [20,16,14,8]) {
          layer.replaceChildren();
          renderPlanValidation(layer, doc,
            /** 中央だけエラーを返す。@param item 施設 @returns 状態 */
            (item: unknown) => item === doc.facilities[1] ? { status:'error',error:'失敗' } : { status:'checking' },
            scale, 100, 80, 240, 200);
          const sizes = Array.from(layer.querySelectorAll('.plan-validation'),
            /** 外寸を取得する。@param el 表示 @returns 幅と高さ */
            el => [el.getBoundingClientRect().width,el.getBoundingClientRect().height]);
          const anchors = Array.from(layer.querySelectorAll<HTMLElement>('.plan-validation-leader'),
            /** 線の起点を取得する。@param el 線 @returns 始点 */
            el => [parseFloat(el.style.left),parseFloat(el.style.top)]);
          results.push({sizes, anchors});
        }
        return results;
      });
    for (const [i,size] of [20,16,14,20].entries()) {
      expect(result[i].sizes).toEqual([[size,size],[size,size],[size,size]]);
      expect(result[i].anchors).toEqual(i === 3 ? [[120,100],[128,100],[136,100]] : []);
    }
    await expect(page.locator('.plan-validation-spinner').first()).toHaveCSS('animation-name', 'none');
    await expect(page.locator('.plan-validation[data-state=error]')).toHaveCount(1);
  });

test('保存後に検証する間取りを対象施設に表示し、完了時にマークを消す',
  /** 保存後の検証要求だけ保留し、画面更新後に再開する。@param fixture 画面 @returns 完了 */
  async ({ page }) => {
    const doc = packageFixture();
    await openPackage(page, doc);
    await page.evaluate(
      /** 間取り検証Workerへの送信だけを保留する。@param なし @returns なし */
      () => {
        const Original = window.Worker;
        window.Worker = class extends Original {
          /** 実際の検証を再開できるようにする。@param url WorkerURL @param options 起動設定 @returns Worker */
          constructor(url: string | URL, options?: WorkerOptions) {
            super(url, options);
            if (!String(url).includes('/package-validation.worker')) return;
            const send = this.postMessage.bind(this);
            this.postMessage = /** 検証要求を再開まで保持する。@param data 要求 @returns なし */ (data: unknown): void => {
              window.releasePackageRead = /** 検証を開始する。@param なし @returns なし */ () => send(data);
            };
          }
        };
      });
    await page.getByRole('button', { name:'保存',exact:true }).click();
    const markers = page.locator('.plan-validation');
    await expect(markers).toHaveCount(2);
    const canvas = (await page.locator('#map-canvas').boundingBox())!;
    for (const [i,facility] of doc.facilities.entries()) {
      const marker = page.getByRole('img', { name: facility.name + ': 間取りを検証中です。完了後に開けます。' });
      await expect(marker).toHaveAttribute('data-facility-id',facility.id);
      const box = (await marker.boundingBox())!;
      const start = await canvasPoint(page, {x:2 + i * 6, y:2});
      const end = await canvasPoint(page, {x:3 + i * 6, y:3});
      expect(box.x).toBeGreaterThanOrEqual(canvas.x + start.x - 0.1);
      expect(box.y).toBeGreaterThanOrEqual(canvas.y + start.y - 0.1);
      expect(box.x + box.width).toBeLessThanOrEqual(canvas.x + end.x + 0.1);
      expect(box.y + box.height).toBeLessThanOrEqual(canvas.y + end.y + 0.1);
    }
    await page.evaluate(/** 検証を再開する。@param なし @returns なし */ () => window.releasePackageRead!());
    await expect(markers).toHaveCount(0);
    await expect(page.locator('.plan-validation-leader')).toHaveCount(0);
  });
