/**
 * @file 地域の検証状態に応じた入場・パレット操作の制限と画面表示を確認する。
 * @see [地域と間取りの入場制限](../../../../docs/specs/L4/ui.region-entry.md)
 */
import { selectChoice } from '../../../helpers/dropdown.ts';
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import type { Page } from '@playwright/test';
import { switchFloor, canvasPoint } from '../../../helpers/canvas.ts';
import { packageFixture } from '../../../helpers/package.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { sampleWorkFiles, clickWorld, dragWorld } from '../../../helpers/world-editor.ts';

/** ファイル操作と履歴のボタンを順にホバーして説明を確認する。@param page 画面 @param selector 対象ヘッダー @returns 完了 */
async function expectFileCommandTooltips(page: Page, selector: string): Promise<void> {
  const header = page.locator(selector);
  const tooltip = page.getByRole('tooltip');
  for (const [name, shortcut] of [
    ['新規作成', '⌘N'], ['作品を開く', '⌘O'],
    ['保存', '⌘S'], ['PNG出力', '⌘⇧E'], ['戻す', '⌘Z'], ['やり直す', '⌘⇧Z'],
  ]) {
    const button = header.locator(`wa-button[data-tooltip=${JSON.stringify(name)}]`);
    await expect(button).toBeVisible();
    const bounds = (await button.boundingBox())!;
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await expect(tooltip.locator('.tool-tooltip-name')).toHaveText(name);
    if (shortcut) await expect(tooltip.locator('.tool-tooltip-detail')).toHaveText(shortcut);
  }
  await header.locator('.toolbar-separator').hover();
  await expect(tooltip).toHaveCount(0);
}

test(`作品読込後の状態表示と編集用パレットを確認する`, /** 作品から地域に移るまでの画面を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { files } = await sampleWorkFiles(), blob = await createPackageZip(files); await page.goto('/');
  const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) }); await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  await expect.poll(/** 初期の図面位置を調べる。@param なし @returns 表示位置 */ () => page.locator('.world-stage').evaluate(/** スクロール位置を取る。@param stage 表示枠 @returns 左上 */ stage => [stage.scrollLeft, stage.scrollTop])).toEqual([480, 480]);
  await expect(page.locator('.world-status')).not.toContainText('読み込んでいます'); await expect(page.locator('#status')).toHaveText('作品を読み込みました。'); await expect(page.locator('#toast')).toBeHidden();
  const tools = page.locator('.world-tools'), main = page.locator('.world-main'), map = page.locator('.world-map-area');
  {
    await expect(tools).toHaveCSS('position', 'static'); const mainBox = (await main.boundingBox())!, mapBox = (await map.boundingBox())!; expect(mapBox.x).toBeGreaterThan(mainBox.x);
    const header = page.locator('.world-header');
    await expect(header.getByRole('button', { name: '戻す', exact: true })).toBeDisabled();
    await expect(header.getByRole('button', { name: 'やり直す', exact: true })).toBeDisabled();
    await expectFileCommandTooltips(page, '.world-header');
  }
  await clickWorld(page, 8, 12); const open = page.getByRole('button', { name: '地域を編集', exact: true }); await expect(open).toBeEnabled(); await open.click();
  const status = page.locator('#status');
  await expect(page.locator('#map-tools')).toBeVisible(); await expect(status).toBeEmpty(); await expect(page.locator('#toast')).toBeHidden();
  await expectFileCommandTooltips(page, '.shell .header');
  const work = await WorkPackage.open(blob), facility = (await work.loadRegion(work.regions[0].id)).document.facilities.find(/** 間取り付き施設を探す。@param item 施設 @returns 間取りがあるか */ item => !!item.floorplanId)!;
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2.5, y: 2.5 }) });
  await page.getByRole('button', { name: '間取りを編集', exact: true }).click();
  await expect(page.locator('#plan-tools')).toBeVisible();
  await expectFileCommandTooltips(page, '.shell .header');
  await expect(page.locator('#map-name')).toContainText(`${facility.name}`); await expect(page.locator('.level-breadcrumb [slot=trigger], .level-breadcrumb:not(:has(wa-dropdown))')).toHaveText('1階');
  await expect(status).toBeEmpty();
  await expect(page.locator('#toast')).toBeHidden();
  await switchFloor(page, '2階');
  await expect(page.locator('#map-name')).toContainText(`${facility.name}`); await expect(page.locator('.level-breadcrumb [slot=trigger], .level-breadcrumb:not(:has(wa-dropdown))')).toHaveText('2階');
  await expect(status).toBeEmpty();
  await page.locator('[data-action=map-back]').click();
  await expect(page.locator('#map-tools')).toBeVisible();
  await expect(page.locator('#map-name [data-action=rename]')).toHaveText('形式参照用の地域');
  await expect(status).toBeEmpty();
  await expect(page.locator('#toast')).toBeHidden();
});

test('ツールとワールド・地域・間取り・階を切り替えると前のステータスを消す', /** 切替前にエラーや操作の案内を実際に表示させる。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const { files } = await sampleWorkFiles(), blob = await createPackageZip(files);
  await page.goto('/');
  const fileInput = page.locator('#file'), world = page.getByLabel('ワールド表示キャンバス');
  const status = page.locator('#status'), worldStatus = page.locator('.world-status'), toast = page.locator('#toast');
  await fileInput.setInputFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await expect(world).toBeVisible();
  await expect(status).toHaveText('作品を読み込みました。');
  await page.getByRole('button', { name: '計測', exact: true }).click();
  await world.press('Escape');
  await expect(worldStatus).toHaveText('計測を解除しました。');

  await clickWorld(page, 8, 12);
  await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await expect(page.locator('#map-tools')).toBeVisible();
  await expect(status).toBeEmpty();
  await invalidFile();
  await page.locator('#map-tools [data-tool=water]').click();
  await expect(status).toBeEmpty();
  await expect(toast).toBeHidden();

  await page.locator('#map-tools [data-tool=select]').click();
  const canvas = page.locator('#map-canvas');
  await canvas.click({ position: await canvasPoint(page, { x: 2.5, y: 2.5 }) });
  await invalidFile();
  await page.getByRole('button', { name: '間取りを編集', exact: true }).click();
  await expect(page.locator('#plan-tools')).toBeVisible();
  await expect(status).toBeEmpty();

  await invalidFurniture();
  await switchFloor(page, '2階');
  await expect(status).toBeEmpty();
  await invalidFurniture();
  await page.locator('[data-action=map-back]').click();
  await expect(page.locator('#map-tools')).toBeVisible();
  await expect(status).toBeEmpty();
  await expect(toast).toBeHidden();
  await page.locator('[data-action=world-back]').click();
  await expect(world).toBeVisible();
  await expect(worldStatus).toBeEmpty();

  /** 壊れた作品を開いて現在の画面にエラーを出す。@param なし @returns 完了 */
  async function invalidFile(): Promise<void> {
    await fileInput.setInputFiles({ name: 'broken.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from('broken') });
    await expect(toast).toHaveClass('toast error');
    await expect(page.locator('#loading-dialog')).toBeHidden();
    await expect(status).not.toBeEmpty();
  }

  /** 床材のない位置を指定して間取りのステータスにエラーを出す。@param なし @returns 完了 */
  async function invalidFurniture(): Promise<void> {
    await page.locator('#plan-tools [data-plan-tool=furniture]').click();
    await canvas.click({ position: await canvasPoint(page, { x: .125, y: .125 }) });
    await expect(status).toHaveText(/床材|敷地内/);
  }
});

test('作品パッケージを開いて地域ポイントを表示する', /** 作品からワールドと地域ポイントを開く。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.addInitScript(/** 検証Workerの生成を記録する。@param なし @returns なし */ () => {
    const target = window as unknown as { workerUrls: string[] }; target.workerUrls = [];
    const OriginalWorker = window.Worker;
    window.Worker = class extends OriginalWorker {
      /** Worker生成を記録する。@param url スクリプト @param options 起動設定 @returns Worker */
      constructor(url: string | URL, options?: WorkerOptions) { super(url, options); target.workerUrls.push(String(url)); }
    };
  });
  const { paths, files } = await sampleWorkFiles();
  const blob = await createPackageZip(files), original = await WorkPackage.open(blob);
  const bytes = Buffer.from(await blob.arrayBuffer());
  await page.goto('/'); const chooser = page.waitForEvent('filechooser');
  await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: bytes });
  await expect(page.locator('.world-name')).toHaveText('形式参照用の作品');
  await clickWorld(page, 8, 12); await expect(page.locator('.world-selection')).toContainText('地域：形式参照用の地域');
  await expect(page.locator('.world-info [data-selection-details]')).toContainText('16列 × 16行');
  await expect(page.locator('.world-info [data-selection-details]')).toContainText('128 m × 128 m');
  await expect(page.locator('.world-info [data-selection-details]')).not.toContainText('検証中');
  await expect(page.locator('.world-info [data-selection-details]')).not.toContainText('検証失敗');
  const thumbnail = page.getByRole('img', { name: '地域のサムネイル' }); await expect(thumbnail).toBeVisible();
  await expect.poll(/** 画像の元寸法を確認する。@param なし @returns 画像寸法 */ async () => thumbnail.evaluate(/** 元画像の寸法を取得する。@param image 画像 @returns 縦横 */ image => [(image as HTMLImageElement).naturalWidth, (image as HTMLImageElement).naturalHeight])).toEqual([16, 16]);
  await dragWorld(page, [8, 12], [9, 12]);
  await expect(page.locator('.world-status')).toContainText('1基準セル以内');
  await expect(page.locator('.world-header [data-world-command=undo]')).toHaveAttribute('disabled', '');
  await dragWorld(page, [8, 12], [10, 12]);
  const pending = page.waitForEvent('download'); await page.locator('.world-header').getByRole('button', { name: '保存', exact: true }).click();
  const saved = await pending, savedPath = await saved.path(); expect(savedPath).not.toBeNull();
  const updated = await WorkPackage.open(new Blob([new Uint8Array(await readFile(savedPath!))]));
  assertRegionPosition(updated.regions[0].position, 10, 12);
  const copied = await updated.copyFiles();
  for (const path of paths.filter(/** 未編集の地域ファイルを選ぶ。@param item パス @returns 元の内容を維持するか */ item => item.startsWith('regions/'))) expect(copied.get(path)).toEqual(files.get(path));
  const persistedComments = JSON.parse(new TextDecoder().decode(copied.get('comments.json')));
  expect(persistedComments).toEqual(JSON.parse(new TextDecoder().decode(files.get('comments.json'))));
  expect(updated.commentData).toEqual(original.commentData);
  expect(persistedComments.comments[0].tags).toEqual(['chapter1/002.txt', '第12話でも言及']);
  expect(persistedComments.comments[0]).not.toHaveProperty('fileName');
  await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await expect(page.locator('#map-name')).toContainText('形式参照用の作品 形式参照用の地域');
  await expect(page.locator('#map-canvas')).toBeVisible(); await expect(page.locator('body')).not.toHaveClass(/read-only/); await expect(page.locator('#north')).toBeEnabled();
  const workers = await page.evaluate(/** 起動したWorkerを返す。@param なし @returns URL一覧 */ () => (window as unknown as { workerUrls: string[] }).workerUrls);
  expect(workers.filter(/** 間取り検証Workerを抽出する。@param url URL @returns 対象か */ url => url.includes('package-validation.worker'))).toHaveLength(0);
  expect(workers.filter(/** 作品検証Workerを抽出する。@param url URL @returns 対象か */ url => url.includes('region-validation.worker'))).toHaveLength(1);
  await selectChoice(page.locator('#north'), 'right'); await page.locator('[data-action=world-back]').click();
  await expect(page.locator('.world-name')).toHaveText('形式参照用の作品'); await clickWorld(page, 10, 12); await expect(page.locator('.world-selection')).toContainText('地域：形式参照用の地域');
  await page.getByRole('button', { name: '地域を編集', exact: true }).click(); await expect(page.locator('#map-canvas')).toBeVisible();
  await expect(page.locator('#north')).toHaveValue('right');
  const afterReentry = await page.evaluate(/** 再入場後のWorkerを取得する。@param なし @returns URL一覧 */ () => (window as unknown as { workerUrls: string[] }).workerUrls);
  expect(afterReentry.filter(/** 検証Workerを抽出する。@param url URL @returns 対象か */ url => url.includes('validation.worker'))).toEqual(workers.filter(/** 検証Workerを抽出する。@param url URL @returns 対象か */ url => url.includes('validation.worker')));
});

/** 地域ポイントを描画域の対角の隅へパンし、各辺でマークが切り取られるか調べる。@param page 画面 @param region サンプル地域ID @returns 完了 */
async function checkMarkerClipping(page: Page, region: string): Promise<void> {
  await page.setViewportSize({width:900, height:640});
  await page.addStyleTag({content: '.world-stage::-webkit-scrollbar { width: 16px; height: 16px; }'});
  const stage = page.locator('.world-stage');
  const marker = page.locator(`.world-region-validation[data-region-id="${region}"]`);
  for (const corner of ['top-left','bottom-right']) {
    await stage.evaluate(/** 地域の中心を定規の内側またはキャンバスの右下端へ移す。@param element スクロール領域 @param corner 隅 @returns なし */ (element, corner) => {
      const x = corner === 'top-left' ? 32 : element.clientWidth;
      const y = corner === 'top-left' ? 32 : element.clientHeight;
      element.scrollTo(512 + 8.5 * 16 - x, 512 + 12.5 * 16 - y);
    }, corner);
    // マークの中心が隅に重なると、その面積の4分の1だけが見える。
    await expect(marker).toBeInViewport({ratio:0.24});
    await expect(marker).not.toBeInViewport({ratio:0.26});
  }
}

test('地域の検証状態と遷移中の読み込みを表示する', /** 検証待ちと地域への移行中の表示を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.addInitScript(/** 地域検証Workerの開始を制御する。@param なし @returns なし */ () => {
    const original = Worker.prototype.postMessage;
    Worker.prototype.postMessage = /** 地域検証の開始を保留する。@param message 送信内容 @param options 送信設定 @returns なし */ function (message: unknown, options?: StructuredSerializeOptions | Transferable[]): void {
      if (message && typeof message === 'object' && 'blob' in message && message.blob instanceof Blob) { (window as unknown as { releaseRegion: () => void }).releaseRegion = /** 保留した検証を開始する。@param なし @returns なし */ () => original.call(this, message); return; }
      Reflect.apply(original, this, options === undefined ? [message] : [message, options]);
    };
  });
  const { region, files } = await sampleWorkFiles();
  const colors = JSON.parse(new TextDecoder().decode(files.get('palettes.json')));
  colors.world.push({ id: 'extra', name: '追加色', color: '#123456' });
  files.set('palettes.json', new TextEncoder().encode(JSON.stringify(colors)));
  await page.goto('/'); const chooser = page.waitForEvent('filechooser');
  await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
  const marker = page.locator(`.world-region-validation[data-region-id="${region}"]`); await expect(marker).toHaveAttribute('data-state', 'checking');
  await expect.poll(/** スピナーのアニメーションを調べる。@param なし @returns アニメーション名 */ async () => marker.evaluate(/** 疑似要素の表示を調べる。@param element マーカー @returns アニメーション名 */ element => getComputedStyle(element, '::before').animationName)).toBe('plan-validation-spin');
  await expect(marker).toHaveCSS('width', '16px'); await expect(marker).toHaveCSS('height', '16px');
  await marker.evaluate(/** 現在の要素とアニメーションを記録する。@param element 表示要素 @returns なし */ element => { const target = window as unknown as { regionMarker: Element; regionAnimation: Animation }; target.regionMarker = element; target.regionAnimation = element.getAnimations({ subtree: true })[0]; });
  await clickWorld(page, 8, 12); await expect(page.getByRole('button', { name: '地域を編集' })).toBeDisabled();
  await expect.poll(/** 更新後も要素とアニメーションが維持されるか調べる。@param なし @returns 同一か */ async () => marker.evaluate(/** 再描画後の同一性を確認する。@param element 表示要素 @returns 同一か */ element => { const target = window as unknown as { regionMarker: Element; regionAnimation: Animation }; return element === target.regionMarker && element.getAnimations({ subtree: true })[0] === target.regionAnimation; })).toBe(true);
  const beforeScroll = await marker.evaluate(/** 移動前の位置を取る。@param element 表示要素 @returns 横位置 */ element => (element as HTMLElement).style.left);
  await page.locator('.world-stage').evaluate(/** 表示をスクロールする。@param stage 表示領域 @returns なし */ stage => { stage.scrollLeft += 24; });
  await expect.poll(/** マーカーがスクロールへ追従したか調べる。@param なし @returns 横位置 */ async () => marker.evaluate(/** 現在位置を取る。@param element 表示要素 @returns 横位置 */ element => (element as HTMLElement).style.left)).not.toBe(beforeScroll);
  expect(await marker.evaluate(/** スクロール後もアニメーションが維持されるか調べる。@param element 表示要素 @returns 同一か */ element => { const target = window as unknown as { regionMarker: Element; regionAnimation: Animation }; return element === target.regionMarker && element.getAnimations({ subtree: true })[0] === target.regionAnimation; })).toBe(true);
  await checkMarkerClipping(page, region);
  await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
  const palette = page.locator('.palette-editor:visible');
  await palette.getByRole('button', { name: '追加色を削除', exact: true }).click();
  await expect(palette.getByRole('status')).toContainText('地域を検証中のため');
  await expect(palette.locator('.palette-row')).toHaveCount(2);
  await expect(palette.locator('[data-palette-id=extra] .fixture-preset-name')).toHaveText('追加色');
  await page.locator('.extension-panel-rail [data-panel=palette]').click();
  await expect(palette).toBeHidden();
  await page.evaluate(/** 地域検証を開始する。@param なし @returns なし */ () => (window as unknown as { releaseRegion: () => void }).releaseRegion());
  await expect(marker).toHaveCount(0); await expect(page.getByRole('button', { name: '地域を編集' })).toBeEnabled();
  await page.evaluate(/** 読込表示の描画フレームを保留する。@param なし @returns なし */ () => {
    const original = window.requestAnimationFrame;
    window.requestAnimationFrame = /** 次の描画を保留する。@param callback 描画処理 @returns フレームID */ function (callback: FrameRequestCallback): number {
      window.requestAnimationFrame = original;
      (window as unknown as { releaseLoad: () => void }).releaseLoad = /** 保留した描画を再開する。@param なし @returns なし */ () => { original.call(window, callback); };
      return 0;
    };
  });
  await page.getByRole('button', { name: '地域を編集' }).click(); await expect(page.locator('#loading-dialog')).toBeVisible(); await expect(page.locator('#loading-message')).toHaveText('読み込んでいます…'); await expect(page.locator('#toast')).toBeHidden();
  await expect.poll(/** 描画が保留されたか調べる。@param なし @returns 再開可能か */ async () => page.evaluate(/** 再開処理の有無を調べる。@param なし @returns 準備済みか */ () => typeof (window as unknown as { releaseLoad?: () => void }).releaseLoad === 'function')).toBe(true);
  await page.evaluate(/** 保留した描画を再開する。@param なし @returns なし */ () => (window as unknown as { releaseLoad: () => void }).releaseLoad());
  await expect(page.locator('#loading-dialog')).toBeHidden(); await expect(page.locator('#map-canvas')).toBeVisible();
});

test('検証済み地域の編集ボタンを押している間に別地域の検証が終わっても一度で入場する',
  /** 検証通知を押下と解放の間に届ける。@param fixture 画面 @returns 完了 */
  async ({ page }) => {
    const doc = packageFixture(), work = await WorkPackage.open(new Blob([await encodeFixture(JSON.stringify(doc))]));
    const world = work.drawingBase(), second = crypto.randomUUID();
    world.regions.push({ id: second, position: { X: 4, Y: 4, SX: 0, SY: 0 } });
    doc.name = '第二地域';
    const blob = await work.encodeRegion(second, doc, new Map(), new Map(), await work.thumbnailBytes(work.regions[0].id), new Date().toISOString(), world);
    await page.goto('/');
    await page.evaluate(/** 第二地域以降の通知を保留する。@param id 第二地域ID @returns なし */ id => {
      const Original = window.Worker;
      window.Worker = class extends Original {
        /** 地域検証の受信順を保ったまま待機する。@param url WorkerのURL @param options 設定 @returns Worker */
        constructor(url: string | URL, options?: WorkerOptions) {
          super(url, options);
          if (!String(url).includes('region-validation.worker')) return;
          const held: unknown[] = [];
          /** 残りの地域の検証結果を一度に適用する。@param なし @returns なし */
          const release = (): void => {
            this.removeEventListener('message', hold);
            for (const data of held) this.dispatchEvent(new MessageEvent('message', { data }));
          };
          /** 選択地域以外の結果と完了通知を保持する。@param event Workerの通知 @returns なし */
          function hold(event: MessageEvent): void {
            if (event.data.id !== id && event.data.status !== 'complete') return;
            event.stopImmediatePropagation();
            held.push(event.data);
            if (event.data.status === 'complete') window.releasePackageRead = release;
          }
          this.addEventListener('message', hold);
        }
      };
    }, second);
    await page.locator('#file').setInputFiles({ name: 'regions.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
    await clickWorld(page, 2, 2);
    const open = page.getByRole('button', { name: '地域を編集', exact: true });
    await expect(open).toBeEnabled();
    await page.waitForFunction(/** 結果が揃ったか調べる。@param なし @returns 通知可能か */ () => !!window.releasePackageRead);
    const pending = page.locator(`.world-region-validation[data-region-id="${second}"]`);
    await expect(pending).toHaveAttribute('data-state', 'checking');
    const rect = (await open.boundingBox())!;
    await page.mouse.move(rect.x + rect.width - 16, rect.y + rect.height / 2);
    await page.mouse.down();
    await page.evaluate(/** 押下中に検証結果を届ける。@param なし @returns なし */ () => window.releasePackageRead!());
    await expect(pending).toHaveCount(0);
    await page.mouse.up();
    await expect(page.locator('#map-tools')).toBeVisible();
  });

test('地域の検証Worker停止後に届いた結果では入場を許可しない', /** 停止後の通知と遅延結果を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.addInitScript(/** 地域の検証開始を止め、停止前のWorkerを保持する。@param なし @returns なし */ () => {
    const original = Worker.prototype.postMessage;
    Worker.prototype.postMessage = /** 地域検証の開始を保留する。@param message 検証要求 @param options 送信設定 @returns なし */ function (message: unknown, options?: StructuredSerializeOptions | Transferable[]): void {
      if (message && typeof message === 'object' && 'blob' in message && message.blob instanceof Blob) {
        (window as Window & { stoppedRegionWorker?: Worker }).stoppedRegionWorker = this;
        return;
      }
      Reflect.apply(original, this, options === undefined ? [message] : [message, options]);
    };
  });
  const { region, files } = await sampleWorkFiles();
  const blob = await createPackageZip(files);
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'stopped-worker.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await clickWorld(page, 8, 12);
  const open = page.getByRole('button', { name: '地域を編集', exact: true });
  await expect(open).toBeDisabled();
  await page.evaluate(/** 検証停止と遅れて届く成功を送る。@param id 地域ID @returns なし */ id => {
    const worker = (window as Window & { stoppedRegionWorker?: Worker }).stoppedRegionWorker!;
    worker.dispatchEvent(new ErrorEvent('error', { message: '検証Workerテスト停止' }));
    worker.dispatchEvent(new MessageEvent('message', { data: { id, status: 'ready', plans: [] } }));
  }, region);
  await expect(page.locator('.world-info [data-selection-details]')).toContainText('検証Workerテスト停止');
  await expect(open).toBeDisabled();
});

test('地域の検証失敗を表示しパレット削除を拒否する', /** 不正な地域を開いた際の制限を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, files } = await sampleWorkFiles(), decoder = new TextDecoder(), encoder = new TextEncoder(), path = `regions/${region}/region.json`;
  const raw = JSON.parse(decoder.decode(files.get(path))); raw.drawingData.paint = { '0,0': 'invalid' }; files.set(path, encoder.encode(JSON.stringify(raw)));
  const colors = JSON.parse(decoder.decode(files.get('palettes.json'))); colors.world.push({ id: 'extra', name: '追加色', color: '#123456' }); files.set('palettes.json', encoder.encode(JSON.stringify(colors)));
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'broken-region.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
  await expect(page.locator('.world-name')).toHaveText('形式参照用の作品');
  // 地域の選択で通知が消えるため、Workerからの失敗通知を先に確認する。
  await expect(page.locator('.world-status')).toContainText('地域の検証に失敗しました。形式参照用の地域');
  await clickWorld(page, 8, 12);
  await expect(page.locator('.world-info [data-selection-details]')).toContainText('検証失敗');
  await expect(page.locator(`.world-region-validation[data-region-id="${region}"]`)).toHaveAttribute('data-state', 'error');
  await expect(page.locator(`.world-region-validation[data-region-id="${region}"]`)).toHaveText('⚠️');
  await checkMarkerClipping(page, region);
  await page.getByRole('button', { name: 'カラーパレット', exact: true }).click(); const dialog = page.locator('.palette-editor:visible'); await dialog.locator('[data-palette-remove]').last().click();
  await expect(dialog.getByRole('status')).toContainText('検証に失敗した地域'); await expect(dialog.locator('.palette-row')).toHaveCount(2);
});

for (const headerBroken of [false, true]) test(`壊れた地域サムネイルを検証で拒否しワールド保存では引き継ぐ（${headerBroken ? 'ヘッダー' : '画像本体'}）`, /** 検証での拒否と未変更バイト列の保持を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, files } = await sampleWorkFiles(), path = `regions/${region}/thumbnail.png`;
  const thumbnail = files.get(path)!.slice(0, 33);
  if (headerBroken) thumbnail[0] = 0;
  files.set(path, thumbnail);
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'broken-thumbnail.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
  await expect(page.locator('.world-name')).toHaveText('形式参照用の作品'); await clickWorld(page, 8, 12);
  await expect(page.locator('.world-info [data-selection-details]')).toContainText('検証失敗'); await expect(page.getByRole('img', { name: '地域のサムネイル' })).toBeHidden();
  await page.locator('[data-world-command=rename]').click();
  await page.getByRole('dialog').getByLabel('作品名').fill('保存後の作品');
  await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  const download = page.waitForEvent('download');
  await page.locator('.world-header [data-world-command=save]').click();
  const saved = await WorkPackage.open(new Blob([await readFile((await (await download).path())!)]));
  expect(saved.drawingBase().info.name).toBe('保存後の作品');
  expect((await saved.copyFiles()).get(path)).toEqual(thumbnail);
});

test('配下の間取りが不正な地域への遷移をワールドで止める', /** 間取りの検証が地域への遷移前に実行されることを確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { files, paths } = await sampleWorkFiles(), path = paths.find(/** 間取りファイルを選ぶ。@param value パス @returns 間取りか */ value => value.startsWith('regions/') && value.includes('/floorplans/'))!;
  const raw = JSON.parse(new TextDecoder().decode(files.get(path))); raw.floorplan.division = 3; files.set(path, new TextEncoder().encode(JSON.stringify(raw)));
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'broken-floor.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
  await expect(page.locator('.world-name')).toHaveText('形式参照用の作品'); await clickWorld(page, 8, 12);
  await expect(page.locator('.world-info [data-selection-details]')).toContainText('検証失敗'); await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeDisabled();
});

test('建具設定が欠けた間取りを含む地域への入場をWorkerが止める', /** 建具の必須設定の欠落を検出する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { files, paths } = await sampleWorkFiles(), path = paths.find(/** 間取りファイルを選ぶ。@param value パス @returns 間取りか */ value => value.startsWith('regions/') && value.includes('/floorplans/'))!;
  const raw = JSON.parse(new TextDecoder().decode(files.get(path))); for (const fixture of raw.floorplan.fixtures) delete fixture.configuration;
  files.set(path, new TextEncoder().encode(JSON.stringify(raw))); await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'missing-settings.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
  await expect(page.locator('.world-name')).toHaveText('形式参照用の作品'); await clickWorld(page, 8, 12);
  await expect(page.locator('.world-info [data-selection-details]')).toContainText('検証失敗'); await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeDisabled();
});

/** 地域ポイントの保存座標を確認する。@param position 座標 @param x 基準列 @param y 基準行 @returns なし */
function assertRegionPosition(position: { X: number; Y: number; SX: number; SY: number }, x: number, y: number): void { expect(position).toEqual({ X: x, Y: y, SX: 0, SY: 0 }); }

test('地域ルートの移動手段が存在しないとWorkerが入場を止める', /** 未表示地域も作品の追加手段を参照する。@param page ブラウザ @returns 完了 */ async ({ page }) => {
  const { files, region } = await sampleWorkFiles(), path = `regions/${region}/region.json`;
  const raw = JSON.parse(new TextDecoder().decode(files.get(path)));
  raw.drawingData.routes = [{ id: crypto.randomUUID(), points: [{ x: .5, y: .5 }, { x: 1.5, y: .5 }], travelModeId: crypto.randomUUID(), speedPercent: 100 }];
  files.set(path, new TextEncoder().encode(JSON.stringify(raw)));
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'bad-mode.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(files)).arrayBuffer()) });
  await clickWorld(page, 8, 12);
  await expect(page.locator('.world-info [data-selection-details]')).toContainText('ルートの移動手段');
  await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeDisabled();
});

test('地域の履歴復元は即時に操作を止め、長い処理だけ進行表示を開く',
  /** 早期完了時の表示取消と処理中の表示を同じ画面で確認する。@param fixture 画面 @returns 完了 */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/');
    const dialog = page.locator('#loading-dialog');
    await dialog.waitFor({ state: 'attached' });
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    const feedback = await page.evaluateHandle(
      /** 実際の進行表示に接続する。@param なし @returns 表示の管理元 */
      async () => {
        const path = '/src/app/editor-feedback.ts';
        const { EditorFeedback } = await import(/* @vite-ignore */ path);
        return new EditorFeedback(/** OSメニューは使用しない。@param なし @returns なし */ () => {});
      });
    for (const long of [false, true]) {
      const indicator = await feedback.evaluateHandle(
        /** 履歴の読込を始める。@param ui 表示の管理元 @returns 進行表示 */ ui => ui.beginHistoryLoading());
      expect(await feedback.evaluate(/** 操作制限を読む。@param ui 表示の管理元 @returns 制限中か */ ui => ui.loading)).toBe(true);
      await page.clock.fastForward(199);
      await expect(dialog).toBeHidden();
      if (long) {
        await page.clock.fastForward(1);
        await expect(dialog).toBeVisible();
        await expect(page.getByRole('dialog')).toHaveCount(1);
      }
      await feedback.evaluate(/** 処理を終了する。@param ui 表示の管理元 @param target 進行表示 @returns なし */
        (ui, target) => ui.finishLoading(target), indicator);
      await page.clock.fastForward(250);
      await expect(dialog).toBeHidden();
      expect(await feedback.evaluate(/** 操作再開を確認する。@param ui 表示の管理元 @returns 制限中か */ ui => ui.loading)).toBe(false);
    }
  });
