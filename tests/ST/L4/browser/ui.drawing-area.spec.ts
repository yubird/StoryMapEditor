/**
 * @file 3モードで編集表示が上と左の定規を覆わず、境界まで描かれることを確認する。
 * @see [描画領域](../../../../docs/specs/L4/ui.drawing-area.md)
 */
import { expect, test, type Locator } from '@playwright/test';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';
import { structureDocument } from '../../../helpers/structure.ts';
import { enterFloorplan, enterRegionFromWorld, selectFacility, switchFloor } from '../../../helpers/canvas.ts';
import { encodeFixture, TEST_REGION_ID } from '../../../helpers/package-codec.ts';

/** スクロールイベントと次の描画を待つ。@param stage 表示枠 @param offset 図面左上からの距離 @returns 完了 */
async function scroll(stage: Locator, offset: number): Promise<void> {
  await stage.evaluate(
    /** 両軸を同じ量だけ移動する。@param node 表示枠 @param at 位置 @returns 描画完了 */
    async (node, at) => {
      node.scrollTo(at, at);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    }, CANVAS_METRICS.viewMarginPx + offset);
}

/** 同一フレームの定規を編集表示の前後で比較する。@param canvas 対象の図面 @returns 描画回数と差の確認処理 */
async function watchRulers(canvas: Locator) {
  return canvas.evaluateHandle(
    /** 画面の描画先だけを観測する。@param node 描画面 @param ruler 定規幅 @returns 前回確認以降の比較結果を得る関数 */
    (node: HTMLCanvasElement, ruler) => {
      const ctx = node.getContext('2d')!;
      const fill = ctx.fillRect.bind(ctx);
      let frames = 0, topChanged = false, leftChanged = false;
      /** 定規を構成する全画素を読み取る。@param なし @returns 上と左の定規 */
      function read() {
        const edge = Math.round(ruler * ctx.getTransform().a);
        return {
          top: new Uint32Array(ctx.getImageData(0, 0, node.width, edge).data.buffer),
          left: new Uint32Array(ctx.getImageData(0, edge, edge, node.height - edge).data.buffer),
        };
      }
      /** drawRulers が最後に塗る左上の正方形を検出する。@param x 左 @param y 上 @param w 幅 @param h 高さ @returns なし */
      ctx.fillRect = (x, y, w, h) => {
        fill(x, y, w, h);
        if (x !== 0 || y !== 0 || w !== ruler || h !== ruler) return;
        const before = read();
        queueMicrotask(
          /** 同期描画を終えた時点で比較し、一度でも差が出れば記録する。@param なし @returns なし */
          () => {
            const after = read();
            frames++;
            topChanged ||= before.top.some(
              /** 上の定規の画素を照合する。@param value 描画前 @param i 位置 @returns 変化の有無 */
              (value, i) => value !== after.top[i]);
            leftChanged ||= before.left.some(
              /** 左の定規の画素を照合する。@param value 描画前 @param i 位置 @returns 変化の有無 */
              (value, i) => value !== after.left[i]);
          });
      };
      /** 観測できなかった場合も失敗とする。@param なし @returns 描画と差分の有無 */
      return function check() {
        const result = { rendered: frames > 0, topChanged, leftChanged };
        frames = 0;
        return result;
      };
    }, CANVAS_METRICS.rulerPx);
}

/** 境界内側の2pxを比較し、線の描画自体が消えていないことを確かめる。@param canvas 図面 @returns 境界の内側に変化があるかの確認処理 */
async function captureEdges(canvas: Locator) {
  return canvas.evaluateHandle(
    /** 同じスクロール位置の画素を比較する。@param node 描画面 @param ruler 定規幅 @returns 両端への到達判定 */
    (node: HTMLCanvasElement, ruler) => {
      const ctx = node.getContext('2d')!, ratio = ctx.getTransform().a;
      const edge = Math.round(ruler * ratio);
      /** 比較対象の画素を控える。@param w 幅 @param h 高さ @returns 変化を確認する関数 */
      function strip(w: number, h: number) {
        const before = ctx.getImageData(edge, edge, w, h).data;
        /** 変化した成分を探す。@param なし @returns 変化の有無 */
        return function changed() {
          const after = ctx.getImageData(edge, edge, w, h).data;
          return before.some(
            /** 同じ位置で画素を照合する。@param value 描画前 @param i 位置 @returns 変化の有無 */
            (value, i) => value !== after[i]);
        };
      }
      const top = strip(node.width - edge, 2 * ratio), left = strip(2 * ratio, node.height - edge);
      /** 両辺を確認する。@param なし @returns 計測線が境界まで描かれたか */
      return () => ({ top: top(), left: left() });
    }, CANVAS_METRICS.rulerPx);
}

for (const mode of ['ワールド', '地域', '間取り']) {
  test(`${mode}で編集表示を境界まで描き、上と左の定規を保つ`,
    /** 同じ表示位置で計測線の境界と各パレットツールの待機中の定規を比較する。@param fixture ブラウザ @returns 完了 */
    async ({ page }) => {
      const doc = structureDocument();
      doc.workComments = {
        regionId: TEST_REGION_ID, layers: [{ name: '章', type: 'integer' }], data: { scenarioItems: [], comments: [] },
      };
      const facility = doc.facilities[0];
      await page.goto('/');
      await page.locator('#file').setInputFiles({
        name: 'borders.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)),
      });
      const world = mode === 'ワールド';
      if (!world) await enterRegionFromWorld(page);
      if (mode === '間取り') {
        await selectFacility(page, facility);
        await enterFloorplan(page);
      }
      const canvas = world ? page.getByLabel('ワールド表示キャンバス') : page.locator('#map-canvas');
      const stage = page.locator(world ? '.world-stage' : '#stage');
      await expect(canvas).toBeVisible();
      await page.getByRole('button', { name: '計測', exact: true }).click();
      await scroll(stage, 80);
      const rulers = await watchRulers(canvas);
      const before = await captureEdges(canvas);
      /** 定規自体も描かれたことを確かめる。@param name 試験対象 @returns 完了 */
      async function checkRulers(name: string) {
        expect(await rulers.evaluate(
          /** 前回からの観測結果を得る。@param check 比較処理 @returns 描画と変化の有無 */
          check => check()
        ), name).toEqual({ rendered: true, topChanged: false, leftChanged: false });
      }
      await scroll(stage, 0);
      const box = (await canvas.boundingBox())!;
      const x = box.x + CANVAS_METRICS.rulerPx, y = box.y + CANVAS_METRICS.rulerPx;
      await page.mouse.move(x + 64, y + 192);
      await page.mouse.down();
      await page.mouse.move(x + 192, y + 64);
      await page.mouse.up();
      await scroll(stage, 80);
      expect(await before.evaluate(
        /** 計測線の到達を確認する。@param compare 画素比較 @returns 比較結果 */
        compare => compare()
      )).toEqual({ top: true, left: true });
      await checkRulers('計測');
      await before.dispose();
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');

      // パレットから利用可能な編集ツールを列挙する。再接続は即時実行のコマンド。
      const palette = page.locator(world ? '.world-tools' : mode === '地域' ? '#map-tools' : '#plan-tools');
      const commands = new Set(['track-connect', 'plan-connect']);
      for (const level of mode === '間取り' ? ['1階', '地下1階', '2階'] : ['']) {
        if (level && level !== '1階') await switchFloor(page, level);
        await scroll(stage, 80);
        const tools = palette.locator('[data-palette-tool]:visible');
        await expect(tools.first()).toBeVisible();
        for (const tool of await tools.all()) {
          const id = (await tool.getAttribute('data-palette-tool'))!;
          if (commands.has(id) || !(await tool.isEnabled())) continue;
          await tool.click();
          await expect(tool).toHaveAttribute('aria-pressed', 'true');
          await canvas.hover({ position: { x: CANVAS_METRICS.rulerPx + 1, y: CANVAS_METRICS.rulerPx + 1 } });
          await scroll(stage, 80);
          await checkRulers(level + id);
          await page.keyboard.press('Escape');
        }
      }
      await rulers.dispose();
    });
}
