/**
 * @file ワールドの地形生成専用画面で候補の保持、再生成、操作ロックと取消を確認する。
 * @see [ワールド](../../../../docs/specs/L5/editor.world.md)
 */
import { test, expect, type Page } from '@playwright/test';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { pngPath } from '../../../helpers/evidence.ts';

/** 新規作成の設定を入力する。@param page ブラウザ @returns 入力欄のダイアログ */
async function start(page: Page) {
  await page.goto('/');
  await page.locator('#empty-map').getByRole('button', { name: '新規作成' }).click();
  const form = page.locator('.world-create');
  await form.getByLabel('作品名').fill('青い海と山の島');
  return form;
}

/** 画像を比較できるように水域の並び、山の面積、全体の画素を取得する。@param page ブラウザ @returns 比較値 */
async function pixels(page: Page) {
  return page.locator('.terrain-stage canvas').evaluate(
    /** 描画したセルを読む。@param canvas プレビュー @returns 色の内訳 */ (canvas: HTMLCanvasElement) => {
      const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      let mountains = 0;
      let blank = 0;
      let water = '';
      for (let i = 0; i < data.length; i += 4) {
        const color = data[i] * 65536 + data[i + 1] * 256 + data[i + 2];
        if (color === 0x768ca1) {
          mountains++;
        }
        if (color === 0xffffff) {
          blank++;
        }
        water += color === 0xb4c6e7 ? '1' : '0';
      }
      return { water, mountains, blank, png: canvas.toDataURL() };
    },
  );
}

/** 生成完了後の画面を返す。@param page ブラウザ @returns 生成画面 */
async function enter(page: Page) {
  await page.locator('.world-create').getByRole('button', { name: '地形を生成' }).click();
  const screen = page.locator('.terrain-screen');
  await expect(screen.locator('canvas')).toBeVisible();
  return screen;
}

test('地形生成は設定を手動で反映し、別の山並みでは未反映の入力と海岸線を保つ', /** 実Workerで地形と入力の独立性を確認する。@param page ブラウザ @returns 完了 */ async ({
  page,
}) => {
  await start(page);
  const screen = await enter(page);
  const cover = screen.getByLabel('素材', { exact: true });
  const land = screen.getByLabel('地形', { exact: true });
  const pending = screen.getByText('未反映');
  const mountains = screen.getByRole('slider', { name: '山岳度' });
  const humidity = screen.getByRole('slider', { name: '湿潤度' });
  const apply = screen.getByRole('button', { name: '生成', exact: true });
  const reroll = screen.getByRole('button', { name: '別の山並み' });
  await expect(screen.locator('.terrain-presets .dropdown-trigger').first()).toBeFocused();
  await expect(land.locator('option')).toHaveCount(12);
  await expect(cover.locator('option')).toHaveCount(4);
  await expect(pending).toBeHidden();
  await page.screenshot({ path: pngPath('world-terrain.png') });
  const before = await pixels(page);
  expect(before.mountains).toBeGreaterThan(0);
  await selectChoice(cover, 'forest');
  await selectChoice(land, 'peninsula');
  await mountains.press('ArrowRight');
  const box = (await humidity.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  const wet = await humidity.inputValue();
  expect(Number(wet)).toBeGreaterThan(60);
  await expect(pending).toBeVisible();
  await page.waitForTimeout(250);
  expect((await pixels(page)).png === before.png).toBe(true);
  await reroll.click();
  await expect(screen.locator('.terrain-layout')).not.toHaveAttribute('inert', '');
  const after = await pixels(page);
  expect(after.png !== before.png).toBe(true);
  expect(after.water === before.water).toBe(true);
  expect(after.mountains).toBe(before.mountains);
  await expect(pending).toBeVisible();
  await expect(screen.locator('.section-heading')).toContainText('未反映');
  await expect(screen.locator('.terrain-actions wa-button')).toHaveText(['別の山並み', '生成']);
  await expect(screen.getByRole('heading', { name: 'プレビュー' })).toHaveCount(0);
  await apply.click();
  await expect(pending).toBeHidden();
  const peninsula = await pixels(page);
  await expect(land).toHaveValue('peninsula');
  await expect(cover).toHaveValue('forest');
  expect(peninsula.water !== after.water).toBe(true);
  expect(peninsula.mountains).toBe(Math.ceil(((peninsula.water.split('0').length - 1) * 31 * 6) / 1000));
  await selectChoice(cover, 'water');
  for (const field of [mountains, humidity, reroll]) {
    await expect(field).toBeDisabled();
  }
  await apply.click();
  await expect(pending).toBeHidden();
  const only = await pixels(page);
  expect(only.water === peninsula.water).toBe(true);
  expect(only.blank).toBe(only.water.split('0').length - 1);
  await selectChoice(cover, 'forest');
  await expect(mountains).toHaveValue('31');
  await expect(humidity).toHaveValue(wet);
  await apply.click();
  await expect(pending).toBeHidden();
  expect((await pixels(page)).png === peninsula.png).toBe(true);
  await mountains.press('ArrowLeft');
  await expect(pending).toBeVisible();
  await mountains.press('ArrowRight');
  await expect(pending).toBeHidden();
  await apply.click();
  await expect(screen.locator('.terrain-layout')).not.toHaveAttribute('inert', '');
  expect((await pixels(page)).water !== peninsula.water).toBe(true);
});

test('縮尺とセル数を見直し、戻る操作で入力と直前の地形を復元する', /** 倍率と移動、設定の境界と復元を確認する。@param page ブラウザ @returns 完了 */ async ({
  page,
}) => {
  const form = await start(page);
  const x = form.getByLabel('列数');
  await x.fill('63');
  await form.getByRole('button', { name: '地形を生成' }).click();
  await expect(form).toBeVisible();
  await x.fill('256');
  await selectChoice(form.getByLabel('1セルの縮尺'), '1');
  const screen = await enter(page);
  const before = await pixels(page);
  const toolbar = screen.locator('.world-toolbar');
  const dimensions = toolbar.locator('.terrain-size');
  const size = toolbar.getByRole('button', { name: '変更', exact: true });
  /** 上部の表示がスクロールせずに収まることを確認する。@param なし @returns 完了 */
  async function checkToolbar(): Promise<void> {
    expect(
      await toolbar.evaluate(
        /** 内容のはみ出し量を測る。@param el ツールバー @returns 横・縦の超過分 */
        el => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight],
      ),
    ).toEqual([0, 0]);
    const label = (await dimensions.boundingBox())!;
    const button = (await size.boundingBox())!;
    expect(button.x).toBeGreaterThan(label.x + label.width);
    expect(button.x).toBeLessThan((await toolbar.boundingBox())!.width / 2);
    const map = (await screen.locator('.terrain-map').boundingBox())!;
    expect(map.y + map.height).toBe(page.viewportSize()!.height);
  }
  await checkToolbar();
  await expect(screen.locator('footer')).toHaveCount(0);
  await expect(screen.getByRole('button', { name: '作成を中止' })).toHaveCount(0);
  await expect(dimensions).toHaveText('1セル 1km / 256km × 256km');
  await expect(toolbar).not.toContainText('256 × 256 セル');
  await page.screenshot({ path: pngPath('world-terrain-dimensions.png') });
  const zoom = screen.getByLabel('ズーム倍率');
  await zoom.fill('100');
  await zoom.press('Enter');
  await expect(screen.locator('canvas')).toHaveCSS('width', '4096px');
  const stage = screen.locator('.terrain-stage');
  const left = await stage.evaluate(/** 表示位置を取得する。@param el 描画域 @returns 左端 */ el => el.scrollLeft);
  await stage.hover();
  await page.mouse.down();
  await page.mouse.move(200, 200);
  await page.mouse.up();
  expect(
    await stage.evaluate(/** 移動後の位置を取得する。@param el 描画域 @returns 左端 */ el => el.scrollLeft),
  ).toBeGreaterThan(left);
  await screen.getByRole('button', { name: '全体表示' }).click();
  await expect(screen.locator('canvas')).toBeInViewport({ ratio: 1 });
  await size.click();
  await expect(form.getByText('変更前の描画範囲：256 km × 256 km')).toBeVisible();
  await selectChoice(form.getByLabel('1セルの縮尺'), '16');
  await expect(form.getByText('描画範囲：4096 km × 4096 km', { exact: true })).toBeVisible();
  await form.getByRole('button', { name: '再生成' }).click();
  await expect(dimensions).toHaveText('1セル 16km / 4096km × 4096km');
  expect((await pixels(page)).png === before.png).toBe(true);
  await size.click();
  await x.fill('128');
  await page.keyboard.press('Escape');
  await expect(toolbar.locator('wa-button').first()).toBeFocused();
  await expect(dimensions).toHaveText('1セル 16km / 4096km × 4096km');
  await size.click();
  await x.fill('128');
  await form.getByRole('button', { name: '再生成' }).click();
  await expect(screen.locator('canvas')).toHaveAttribute('width', '128');
  await expect(dimensions).toHaveText('1セル 16km / 2048km × 4096km');
  await screen.getByRole('slider', { name: '山岳度' }).press('Home');
  const resized = await pixels(page);
  await page.keyboard.press('Escape');
  await expect(form.getByLabel('作品名')).toHaveValue('青い海と山の島');
  await expect(x).toHaveValue('128');
  await expect(form.locator('select')).toHaveValue('16');
  await expect(form.locator('wa-button.dialog-secondary')).toBeFocused();
  await enter(page);
  await expect(screen.getByText('未反映')).toBeVisible();
  expect((await pixels(page)).png === resized.png).toBe(true);
  await page.setViewportSize({ width: 760, height: 580 });
  await checkToolbar();
  const actions = screen.locator('.terrain-actions wa-button');
  const leftAction = (await actions.first().boundingBox())!;
  const rightAction = (await actions.last().boundingBox())!;
  expect(leftAction.y).toBe(rightAction.y);
  expect(leftAction.x + leftAction.width).toBeLessThan(rightAction.x);
  const preset = (await screen.locator('.terrain-presets').boundingBox())!;
  expect(rightAction.x + rightAction.width).toBeCloseTo(preset.x + preset.width, 0);
  await page.screenshot({ path: pngPath('world-terrain-narrow.png') });
  await screen.getByRole('button', { name: '戻る' }).click();
  await expect(x).toHaveValue('128');
  await form.getByRole('button', { name: 'キャンセル' }).click();
  await expect(page.locator('#empty-map')).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('生成直後から操作を止め、150ms前後の取消・失敗では直前の候補を維持する', /** 時刻とWorkerの応答を制御して境界を検査する。@param page ブラウザ @returns 完了 */ async ({
  page,
}) => {
  await start(page);
  const screen = await enter(page);
  const original = await pixels(page);
  const run = screen.locator('.terrain-actions wa-button').last();
  const modal = page.locator('.terrain-busy');
  const layout = screen.locator('.terrain-layout');
  const calls = page.locator('body');
  await screen.getByRole('slider', { name: '山岳度' }).press('End');
  const time = new Date('2026-12-29T09:00:00Z');
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(time.getTime() + 5000));
  await page.evaluate(
    /** 通常のWorkerはそのままで地形生成の応答だけを遅らせる。@param なし @returns なし */ () => {
      const send = Worker.prototype.postMessage;
      let count = 0;
      Worker.prototype.postMessage =
        /** 生成要求の順番に従い遅延と失敗を再現する。@param message 送信内容 @param options 転送条件 @returns なし */ function (
          this: Worker,
          message,
          options?: StructuredSerializeOptions | Transferable[],
        ) {
          if (!message?.settings?.landform || count === 3) {
            Worker.prototype.postMessage = send;
            Reflect.apply(send, this, [message, options]);
            return;
          }
          document.body.dataset.requests = String(++count);
          const receive = this.onmessage!;
          const data =
            count === 3 ? { error: '試験用の生成失敗' } : { cells: new Uint8Array(1), image: new ImageData(1, 1) };
          setTimeout(
            /** 取消済みの応答も遅れて返す。@param なし @returns なし */ () =>
              receive.call(this, new MessageEvent('message', { data })),
            count === 3 ? 40 : 500,
          );
        };
    },
  );
  await run.dispatchEvent('click');
  await run.dispatchEvent('click');
  await expect(layout).toHaveAttribute('inert', '');
  await expect(calls).toHaveAttribute('data-requests', '1');
  await page.clock.fastForward(149);
  await expect(modal).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(layout).not.toHaveAttribute('inert', '');
  await expect(screen).toBeVisible();
  await run.dispatchEvent('click');
  await page.clock.fastForward(150);
  await expect(modal).toBeVisible();
  await expect(modal.getByRole('button', { name: 'キャンセル' })).toBeFocused();
  await modal.locator('wa-button').dispatchEvent('click');
  await expect(modal).toBeHidden();
  await expect(layout).not.toHaveAttribute('inert', '');
  await run.dispatchEvent('click');
  await page.clock.fastForward(40);
  await expect(screen.getByRole('alert')).toHaveText('試験用の生成失敗');
  await expect(modal).toBeHidden();
  await page.clock.fastForward(600);
  await expect(modal).toBeHidden();
  await expect(screen.getByText('未反映')).toBeVisible();
  expect((await pixels(page)).png === original.png).toBe(true);
  await page.clock.resume();
  await run.click();
  await expect(screen.getByText('未反映')).toBeHidden();
  await expect(screen.getByRole('alert')).toBeEmpty();
  const retry = await pixels(page);
  expect(retry.mountains).toBeGreaterThan(original.mountains);
  expect(retry.water === original.water).toBe(true);
});

test('既存ワールドから新規作成に進み、初回の生成失敗後に再試行できる', /** 初期候補がない状態での復帰と新規作成中止を確認する。@param page ブラウザ @returns 完了 */ async ({
  page,
}) => {
  const errors: string[] = [];
  page.on(
    'pageerror',
    /** 失敗時の復帰処理の例外も記録する。@param error 例外 @returns なし */ error => {
      errors.push(error.message);
    },
  );
  const form = await start(page);
  await form.getByRole('button', { name: '作成', exact: true }).click();
  await page.locator('.world-header').getByRole('button', { name: '新規作成' }).click();
  await page.getByRole('button', { name: '保存せず作成' }).click();
  await form.getByLabel('作品名').fill('次のワールド');
  await page.evaluate(
    /** 最初の地形生成要求だけを失敗させる。@param なし @returns なし */ () => {
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage =
        /** Workerの異常終了を再現する。@param message 要求 @param options 転送条件 @returns なし */ function (
          this: Worker,
          message,
          options?: StructuredSerializeOptions | Transferable[],
        ) {
          if (!message?.settings?.landform) {
            Reflect.apply(send, this, [message, options]);
            return;
          }
          Worker.prototype.postMessage = send;
          this.dispatchEvent(new ErrorEvent('error'));
        };
    },
  );
  await form.getByRole('button', { name: '地形を生成' }).click();
  const screen = page.locator('.terrain-screen');
  await expect(screen.getByRole('alert')).toContainText('地形を生成できませんでした');
  await expect(screen.getByRole('button', { name: '別の山並み' })).toBeDisabled();
  await expect(screen.locator('canvas')).toHaveCount(0);
  await screen.getByRole('button', { name: '生成', exact: true }).click();
  await expect(screen.locator('canvas')).toBeVisible();
  await expect(screen.getByRole('alert')).toBeEmpty();
  await screen.getByRole('button', { name: '戻る' }).click();
  await form.getByRole('button', { name: 'キャンセル' }).click();
  await expect(page.locator('#empty-map')).toBeVisible();
  expect(errors).toEqual([]);
});

test('凡例は表示中の色だけを示し、移動や再生成で位置と開閉状態を保つ', /** 画素と凡例を照合し、手動生成後だけ項目が変わることを確認する。@param page ブラウザ @returns 完了 */ async ({
  page,
}) => {
  await start(page);
  const screen = await enter(page);
  const legend = screen.locator('.terrain-legend');
  const summary = legend.locator('summary');
  const labels = legend.locator('li');
  await expect(summary).toHaveText('凡例');
  await expect(labels.first()).toBeVisible();
  const original = await labels.allTextContents();
  const samples = await labels.evaluateAll(
    /** 表示順に色と名前を読む。@param entries 例示項目 @returns 色と名前 */ entries =>
      entries.map(
        /** 1行の文字と見本色を読む。@param entry 項目 @returns 文字と色 */ entry => [
          entry.textContent,
          getComputedStyle(entry.querySelector('span')!).backgroundColor,
        ],
      ),
  );
  const palette: Record<string, string> = {
    'rgb(180, 198, 231)': '水域',
    'rgb(118, 140, 161)': '山',
    'rgb(210, 230, 157)': '草',
    'rgb(145, 197, 143)': '森林',
    'rgb(225, 192, 169)': '土',
    'rgb(188, 184, 174)': '砂利',
    'rgb(255, 255, 255)': '未設定',
  };
  const actual = await screen.locator('canvas').evaluate(
    /** 画像から使用色を集める。@param canvas 地形 @returns 色一覧 */ (canvas: HTMLCanvasElement) => {
      const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set<string>();
      for (let i = 0; i < data.length; i += 4)
        colors.add('rgb(' + data[i] + ', ' + data[i + 1] + ', ' + data[i + 2] + ')');
      return Array.from(colors);
    },
  );
  expect(samples).toHaveLength(actual.length);
  for (const color of actual) expect(samples).toContainEqual([palette[color], color]);
  const place = await legend.boundingBox();
  await screen.getByRole('button', { name: '拡大', exact: true }).click();
  await screen
    .locator('.terrain-stage')
    .evaluate(/** 表示をずらす。@param stage 描画域 @returns なし */ stage => stage.scrollTo(0, 0));
  expect(await legend.boundingBox()).toEqual(place);
  await selectChoice(screen.getByLabel('素材', { exact: true }), 'water');
  await expect(labels).toHaveText(original);
  await summary.click();
  await expect(labels.first()).toBeHidden();
  await screen.getByRole('button', { name: '生成', exact: true }).click();
  await expect(screen.getByText('未反映')).toBeHidden();
  await expect(labels.first()).toBeHidden();
  await summary.press('Enter');
  await expect(labels.first()).toBeVisible();
  await expect(labels).toHaveText(['未設定', '水域']);
  await expect(labels.first().locator('span')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
});
