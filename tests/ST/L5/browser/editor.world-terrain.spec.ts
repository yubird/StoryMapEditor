/**
 * @file ワールドの地形生成専用画面で候補の保持、再生成、操作ロックと取消を確認する。
 * @see [ワールド地形生成](../../../../docs/specs/L5/editor.world-terrain.md)
 */
import { readFile } from 'node:fs/promises';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { worldPoint } from '../../../../src/features/world/position.ts';
import { PAINTS } from '../../../../src/models/map.ts';
import { clickWorld } from '../../../helpers/world-editor.ts';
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
  await expect(screen.getByRole('heading', { name: /生成設定/ })).toContainText('未反映');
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
  await page.evaluate(
    /** プレビューの計算要求だけを数える。@param なし @returns なし */ () => {
      const send = Worker.prototype.postMessage;
      let requests = 0;
      Worker.prototype.postMessage =
        /** 実Workerへの送信を記録する。@param message 要求 @param options 転送条件 @returns なし */
        function (this: Worker, message, options?: StructuredSerializeOptions | Transferable[]) {
          if (message?.settings?.landform) {
            document.body.dataset.terrainRequests = String(++requests);
          }
          Reflect.apply(send, this, [message, options]);
        };
    },
  );
  const screen = await enter(page);
  const before = await pixels(page);
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-terrain-requests', '1');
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
  await expect(body).toHaveAttribute('data-terrain-requests', '2');
  const scaled = await pixels(page);
  expect(scaled.water !== before.water).toBe(true);
  await page.screenshot({ path: pngPath('world-terrain-rescaled.png') });
  await size.click();
  await x.fill('128');
  await page.keyboard.press('Escape');
  await expect(toolbar.locator('wa-button').first()).toBeFocused();
  await expect(dimensions).toHaveText('1セル 16km / 4096km × 4096km');
  await expect(body).toHaveAttribute('data-terrain-requests', '2');
  expect((await pixels(page)).png === scaled.png).toBe(true);
  await size.click();
  await x.fill('128');
  await form.getByRole('button', { name: '再生成' }).click();
  await expect(screen.locator('canvas')).toHaveAttribute('width', '128');
  await expect(body).toHaveAttribute('data-terrain-requests', '3');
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
  await expect(body).toHaveAttribute('data-terrain-requests', '3');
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

/** 64セル四方の実プレビュー上で配置と移動を行う。@param page ブラウザ @returns 操作と表示領域 */
async function planning(page: Page) {
  const form = await start(page);
  await form.getByLabel('列数').fill('64');
  await form.getByLabel('行数').fill('64');
  const screen = await enter(page);
  const rect = (await screen.locator('canvas').boundingBox())!;
  const pins = screen.locator('.terrain-pin');
  const place = screen.getByRole('button', { name: '地域を配置' });
  const connect = screen.getByRole('button', { name: '仮ルート', exact: true });
  const input = page.getByRole('dialog', { name: '地域を作成' });
  const notice = screen.locator('.toast');
  /** セル中央の画面位置を計算する。@param x 列 @param y 行 @returns 画面位置 */
  function at(x: number, y: number): [number, number] {
    return [rect.x + (x + 0.5) * rect.width / 64, rect.y + (y + 0.5) * rect.height / 64];
  }
  /** 地域を追加する。@param name 地域名 @param x 列 @param y 行 @returns 完了 */
  async function add(name: string, x: number, y: number) {
    await place.click();
    await page.mouse.click(...at(x, y));
    await input.getByLabel('地域名').fill(name);
    await input.getByRole('button', { name: '作成', exact: true }).click();
    await expect(pins.getByText(name, {exact:true})).toBeAttached();
  }
  /** 指定の地点をドラッグする。@param x 元の列 @param y 元の行 @param col 先の列 @param row 先の行 @param cancel 取消 @returns 完了 */
  async function drag(x:number, y:number, col:number, row:number, cancel=false) {
    await page.mouse.move(...at(x, y));
    await page.mouse.down();
    await page.mouse.move(...at(col, row), { steps: 4 });
    if (cancel) await page.keyboard.press('Escape');
    await page.mouse.up();
  }
  return { screen, at, pins, add, drag, place, connect, input, notice };
}

test('地形生成で地域配置と仮ルートをEscapeで取り消すと枠を出さず描画域に入力を戻す', /** 待機中と始点選択後の取消と次のEnterを確認する。@param page ブラウザ @returns 完了 */ async ({page}) => {
  const { screen, place, connect, pins, add } = await planning(page);
  const stage = screen.locator('.terrain-stage');
  /** 取消後の入力先と、Enterでツールが切り替わらないことを確認する。@param route 仮ルートの始点待ちに戻るか @returns 完了 */
  async function cancel(route: boolean) {
    await page.keyboard.press('Escape');
    await expect(stage).toBeFocused();
    await expect(stage).toHaveCSS('outline-style', 'none');
    await page.keyboard.press('Enter');
    await expect(stage).toBeFocused();
    await expect(place).toHaveAttribute('aria-pressed', 'false');
    await expect(connect).toHaveAttribute('aria-pressed', String(route));
  }
  await place.click();
  await expect(place).toHaveAttribute('aria-pressed', 'true');
  await cancel(false);
  await expect(pins).toHaveCount(0);
  await add('港町', 16, 26);
  await add('王都', 24, 34);
  await connect.click();
  await pins.first().click();
  await cancel(true);
  await cancel(false);
  await expect(pins).toHaveCount(2);
});

test('地域の配置と仮ルートの折れ線編集で距離と徒歩時間が追従する', /** 記号の移動・取消と経由点の追加・解除を確認する。@param page ブラウザ @returns 完了 */ async ({page}) => {
  const {screen, at, pins, add, drag, place, connect, input, notice} = await planning(page);
  await expect(connect).toBeDisabled();
  await add('港町', 16, 26);
  await expect(connect).toBeDisabled();
  await screen.getByRole('button',{name:'地域の設定'}).click();
  const edit = page.getByRole('dialog',{name:'地域の設定'});
  await edit.getByLabel('列数（16〜2048）').fill('15');
  await edit.getByRole('button',{name:'確定'}).click();
  await expect(edit).toBeVisible();
  await edit.getByLabel('列数（16〜2048）').fill('16');
  await edit.getByLabel('行数（16〜2048）').fill('2048');
  await edit.getByRole('button',{name:'確定'}).click();
  await expect(screen.locator('.terrain-row')).toContainText('16 × 2048 セル');
  await place.click();
  await page.mouse.click(...at(17,26));
  await expect(notice).toContainText('1基準セル以内');
  await expect(input).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(place).toHaveAttribute('aria-pressed','false');
  await add('王都',24,34);
  await connect.click();
  await pins.first().click();
  await page.keyboard.press('Escape');
  await expect(connect).toHaveAttribute('aria-pressed','true');
  await pins.first().click();
  await pins.last().click();
  const result=screen.locator('.terrain-row').filter({hasText:'港町 → 王都'});
  await expect(result).toContainText('22.63km');
  await page.mouse.click(...at(20,30));
  await drag(20,30,24,26);
  await expect(result).toContainText('32km　徒歩約8時間');
  await drag(24,26,16,26);
  await expect(result).toContainText('32km　徒歩約8時間');
  await drag(24,26,20,30,true);
  await expect(result).toContainText('32km　徒歩約8時間');
  await drag(16,26,24,33);
  await expect(result).toContainText('32km　徒歩約8時間');
  await drag(16,26,18,26);
  await expect(result).toContainText('28km　徒歩約7時間');
  await drag(18,26,16,26);
  await result.click();
  await expect(notice).toBeHidden({timeout:6000});
  await screen.getByRole('button',{name:'拡大'}).click();
  await expect(screen.locator('.terrain-via')).toBeVisible();
  await screen.getByRole('button',{name:'全体表示'}).click();
  await page.screenshot({path:pngPath('world-terrain-route.png')});
  await screen.getByRole('button',{name:'戻る'}).click();
  await enter(page);
  await expect(result).toContainText('32km　徒歩約8時間');
  await result.click();
  await screen.locator('.terrain-via').click();
  await screen.getByRole('button',{name:'経由点を削除'}).click();
  await expect(result).toContainText('22.63km');
  await screen.getByRole('button',{name:'仮ルートを削除'}).click();
  await expect(result).toHaveCount(0);
  await connect.click();
  await pins.first().click();
  await pins.last().click();
  await expect(result).toBeVisible();
  await pins.first().click();
  await screen.getByRole('button',{name:'地域を削除'}).click();
  const remove=page.getByRole('dialog',{name:'地域を削除'});
  await expect(remove).toContainText('仮ルート');
  await remove.getByRole('button',{name:'削除',exact:true}).click();
  await expect(result).toHaveCount(0);
  await expect(pins).toHaveCount(1);
});

test('10地域目の配置通知は操作を妨げず再追加では繰り返さない', /** 地域の追加と削除で一度だけ4秒表示する。@param page ブラウザ @returns 完了 */ async ({page}) => {
  const {screen, at, pins, add, place, input, notice} = await planning(page);
  for(let i=1;i<=9;i++) await add('地域'+i, i*5, 25);
  await place.click();
  await page.mouse.click(...at(50,25));
  await input.getByRole('button',{name:'キャンセル'}).click();
  await expect(pins).toHaveCount(9);
  await expect(notice).toBeHidden();
  await page.keyboard.press('Escape');
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now()+60000));
  await add('地域10',50,25);
  await expect(notice).toHaveText('作品作成後も、地域の追加や地形の編集ができます。');
  await add('地域11',55,25);
  await expect(pins).toHaveCount(11);
  await page.clock.fastForward(3999);
  await expect(notice).toBeVisible();
  await page.clock.fastForward(1);
  await expect(notice).toBeHidden();
  for(let i=0;i<2;i++){
    await pins.last().click();
    await screen.getByRole('button',{name:'地域を削除'}).click();
    await page.getByRole('dialog',{name:'地域を削除'}).getByRole('button',{name:'削除',exact:true}).click();
  }
  await add('別の地域',50,25);
  await expect(notice).toBeHidden();
});

test('地域配置後は各再生成の前に警告し、取消や失敗で残した配置と計測を成功時だけ消す', /** 破棄確認と計算結果の境界を確認する。@param page ブラウザ @returns 完了 */ async ({page}) => {
  const {screen, pins, add, connect} = await planning(page);
  const original = await pixels(page);
  const warning = page.getByRole('dialog',{name:'地形を再生成'});
  const generate = screen.getByRole('button',{name:'生成',exact:true});
  const again = warning.getByRole('button',{name:'再生成',exact:true});
  const routes = screen.locator('.terrain-row').filter({hasText:'徒歩'});
  await add('港町',16,26);
  await generate.click();
  await expect(warning).toContainText('配置した地域がすべて消えます');
  await expect(warning).not.toContainText('仮ルート');
  await expect(warning.locator('wa-button').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(pins).toHaveCount(1);
  await add('王都',32,26);
  await connect.click();
  await pins.first().click();
  await pins.last().click();
  await screen.getByRole('slider',{name:'山岳度'}).press('Home');
  await expect(warning).toHaveCount(0);
  await screen.getByRole('button',{name:'別の山並み'}).click();
  await expect(warning).toContainText('地域と仮ルート');
  await warning.getByRole('button',{name:'キャンセル'}).click();
  await screen.getByRole('button',{name:'変更'}).click();
  const form = page.locator('.world-create');
  await form.getByLabel('列数').fill('128');
  await form.getByRole('button',{name:'再生成'}).click();
  await expect(warning).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(screen.locator('canvas')).toHaveAttribute('width','64');
  await page.evaluate(
    /** 最初の再生成を保留し、次の要求だけ失敗させる。@param なし @returns なし */ () => {
      const send = Worker.prototype.postMessage;
      let count = 0;
      Worker.prototype.postMessage =
        /** 再生成だけを差し替える。@param message 生成要求 @param options 転送設定 @returns なし */ function(this: Worker,message,options?:StructuredSerializeOptions|Transferable[]) {
          if (!message?.settings?.landform) {
            Reflect.apply(send,this,[message,options]);
            return;
          }
          if (++count===2) {
            Worker.prototype.postMessage = send;
            this.dispatchEvent(new MessageEvent('message',{data:{error:'再生成の失敗'}}));
          }
        };
    });
  await generate.click();
  await again.click();
  await page.locator('.terrain-busy').getByRole('button',{name:'キャンセル'}).click();
  await expect(pins).toHaveCount(2);
  await expect(routes).toContainText('32km　徒歩約8時間');
  await generate.click();
  await again.click();
  await expect(screen.getByRole('alert')).toHaveText('再生成の失敗');
  expect((await pixels(page)).png===original.png).toBe(true);
  await expect(routes).toContainText('32km　徒歩約8時間');
  await generate.click();
  await again.click();
  await expect(screen.getByText('未反映')).toBeHidden();
  await expect(pins).toHaveCount(0);
  await expect(routes).toHaveCount(0);
  await expect(connect).toBeDisabled();
  expect((await pixels(page)).mountains).toBe(0);
});

/** 保存したファイルを読み直す。@param page ブラウザ @returns 復元した作品 */
async function savedWorld(page: Page) {
  const pending = page.waitForEvent('download');
  await page.locator('.world-header [data-world-command=save]').click();
  const path = await (await pending).path();
  return WorkPackage.open(new Blob([new Uint8Array(await readFile(path!))]));
}

test('地形と複数地域の確定は失敗と取消から再試行でき、仮ルートを残さない', /** 二つ目の地域で失敗させ、再試行後の全セルと地域を照合する。@param page ブラウザ @returns 完了 */ async ({page}) => {
  const {screen, pins, add, connect} = await planning(page);
  await add('港町', 16, 26);
  await screen.getByRole('button',{name:'地域の設定'}).click();
  const edit = page.getByRole('dialog',{name:'地域の設定'});
  await edit.getByLabel('列数（16〜2048）').fill('25');
  await edit.getByLabel('行数（16〜2048）').fill('48');
  await edit.getByRole('button',{name:'確定'}).click();
  await add('王都', 24, 34);
  await connect.click();
  await pins.first().click();
  await pins.last().click();
  const preview = await screen.locator('canvas').evaluate(/** 全セルの色を記録する。@param canvas 候補 @returns RGBA */ (canvas:HTMLCanvasElement) => Array.from(canvas.getContext('2d')!.getImageData(0,0,64,64).data));
  await page.evaluate(/** 二件目のサムネイルで失敗、次の試行では取消まで待つ。@param なし @returns なし */ () => {
    const original = HTMLCanvasElement.prototype.toBlob;
    let count = 0;
    HTMLCanvasElement.prototype.toBlob = /** 地域サムネイルだけ制御する。@param callback 受取先 @param args 形式 @returns なし */ function(callback,...args) {
      if (this.width === 128 && this.height === 128) {
        if (++count === 1) {
          callback(null);
          return;
        }
        HTMLCanvasElement.prototype.toBlob = original;
        window.addEventListener('resume-thumbnail', original.bind(this, callback,...args), {once:true});
        document.body.dataset.waiting = 'yes';
        return;
      }
      original.call(this, callback,...args);
    };
  });
  const create = screen.getByRole('button',{name:'作品を作成'});
  await create.click();
  await expect(screen.getByRole('alert')).toContainText('作品を作成できませんでした');
  await expect(page.locator('.world-view')).toHaveCount(0);
  await create.click();
  await expect(page.locator('body')).toHaveAttribute('data-waiting','yes');
  await page.getByRole('dialog',{name:'作品を作成中'}).getByRole('button',{name:'キャンセル'}).click();
  await page.evaluate(/** 取り消した地域の画像を返す。@param なし @returns なし */ () => window.dispatchEvent(new Event('resume-thumbnail')));
  await expect(create).toBeFocused();
  await expect(screen.locator('.terrain-list')).toContainText('港町 → 王都');
  await expect(pins).toHaveCount(2);
  await create.click();
  await expect(page.locator('.world-name')).toHaveText('青い海と山の島');
  await expect(page.locator('.world-header [data-world-command=undo]')).toHaveAttribute('disabled','');
  await page.locator('.world-header').getByRole('button',{name:'新規作成'}).click();
  await expect(page.getByText('現在の作品に保存していない編集があります。')).toBeVisible();
  await page.keyboard.press('Escape');
  const work = await savedWorld(page);
  const world = work.drawingBase();
  expect(world.drawing.routes).toEqual([]);
  const colors:number[] = [];
  for (let y=0;y<64;y++) for (let x=0;x<64;x++) {
    const material = world.drawing.paint[`${x},${y}`];
    const rgb = material ? parseInt(PAINTS[material].color.slice(1),16) : 0xffffff;
    colors.push(rgb>>16,(rgb>>8)&255,rgb&255,255);
  }
  expect(colors).toEqual(preview);
  expect(world.regions.map(/** 記号の位置を復元する。@param item 地域 @returns 地点 */ item => worldPoint(item.position))).toEqual([{x:16.5,y:26.5},{x:24.5,y:34.5}]);
  const details = [];
  for (const {id} of world.regions) {
    const {document:doc} = await work.loadRegion(id);
    expect(Object.keys(doc.paint)).toHaveLength(0);
    expect((await work.thumbnailBytes(id)).length).toBeGreaterThan(0);
    details.push([doc.name,doc.cols,doc.rows]);
  }
  expect(details).toEqual([['港町',25,48],['王都',128,128]]);
  await page.getByRole('button',{name:'選択',exact:true}).click();
  await clickWorld(page,16,26);
  await page.getByRole('button',{name:'地域を編集',exact:true}).click();
  await expect(page.locator('[data-action=world-back]')).toBeVisible();
});

test('地域なしの水域のみを確定し、手描きの履歴と保存後の未設定セルを保つ', /** 初期地形は履歴に入れず、その後の編集を取り消せる。@param page ブラウザ @returns 完了 */ async ({page}) => {
  const {screen} = await planning(page);
  await selectChoice(screen.getByLabel('素材',{exact:true}),'water');
  await screen.getByRole('button',{name:'生成',exact:true}).click();
  await expect(screen.getByText('未反映')).toBeHidden();
  const before = await pixels(page);
  expect(before.blank).toBeGreaterThan(0);
  await screen.getByRole('button',{name:'作品を作成'}).click();
  const undo = page.locator('.world-header [data-world-command=undo]');
  await expect(undo).toHaveAttribute('disabled','');
  await page.getByRole('button',{name:'森林',exact:true}).click();
  await clickWorld(page,2,2);
  await undo.click();
  await expect(undo).toHaveAttribute('disabled','');
  await page.locator('.world-header [data-world-command=redo]').click();
  await undo.click();
  const world = (await savedWorld(page)).drawingBase();
  expect(world.regions).toEqual([]);
  let water = '';
  for (let y=0;y<64;y++) for (let x=0;x<64;x++) {
    const id = world.drawing.paint[`${x},${y}`];
    water += id === 'water' ? '1' : id === undefined ? '0' : 'x';
  }
  expect(water).toBe(before.water);
  await page.getByRole('button',{name:'山',exact:true}).click();
  await clickWorld(page,2,2);
  await undo.click();
  await page.locator('.world-header').getByRole('button',{name:'新規作成'}).click();
  await expect(page.locator('.world-create')).toBeVisible();
});

test('地形生成は両辺2048セルまでとし、広域の空白作成と編集を保つ', /** 広域の境界と再生成の取消を検証する。@param page ブラウザ @returns 完了 */ async ({page}) => {
  const form = await start(page);
  await form.getByRole('switch').press('Space');
  const generate = form.getByRole('button',{name:'地形を生成'});
  await form.getByLabel('列数').fill('2049');
  await expect(generate).toBeDisabled();
  await expect(form.getByRole('alert')).toContainText('2048セルまで');
  await form.getByLabel('列数').fill('2048');
  await form.getByLabel('行数').fill('64');
  const screen = await enter(page);
  const before = await pixels(page);
  await screen.getByRole('button',{name:'変更',exact:true}).click();
  await form.getByLabel('行数').fill('2049');
  const reroll = form.getByRole('button',{name:'再生成'});
  await expect(reroll).toBeDisabled();
  await form.getByLabel('行数').press('Enter');
  await expect(form).toBeVisible();
  await form.getByLabel('行数').fill('2048');
  await expect(reroll).toBeEnabled();
  await form.getByRole('button',{name:'キャンセル'}).click();
  expect((await pixels(page)).png).toEqual(before.png);
  await screen.getByRole('button',{name:'戻る'}).click();
  await form.getByLabel('列数').fill('4096');
  await form.getByRole('button',{name:'作成',exact:true}).click();
  await page.getByRole('button',{name:'森林',exact:true}).click();
  await clickWorld(page,2,2);
  await expect(page.locator('.world-header [data-world-command=undo]')).toBeEnabled();
});
