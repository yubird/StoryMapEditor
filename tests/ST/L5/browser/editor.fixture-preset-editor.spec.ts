/**
 * @file 戸と窓のプリセットの一覧操作と個別編集、確定と取消、保存失敗時の入力保持を確認する。
 * @see [戸・窓の配置と設定](../../../../docs/specs/L5/editor.fixtures.md)
 */
import { startMap } from '../../../helpers/region-editor.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { test, expect, type Page, type Locator } from '@playwright/test';

/** クリック領域、円と×の描画中心を両軸で比較する。@param button 削除ボタン @returns なし */
async function expectCenteredRemove(button: Locator): Promise<void> {
  const bounds = (await button.boundingBox())!;
  for (const selector of ['circle', 'path']) {
    const shape = (await button.locator(selector).boundingBox())!;
    expect(shape.x + shape.width / 2).toBeCloseTo(bounds.x + bounds.width / 2, 2);
    expect(shape.y + shape.height / 2).toBeCloseTo(bounds.y + bounds.height / 2, 2);
  }
}

/** 編集画面をテスト用の保存処理で開く。@param page ページ @param failFirst 初回の書き込みを失敗させるか @returns なし */
async function openEditor(page: Page, failFirst = false): Promise<void> {
  await page.goto('/');
  await page.evaluate(/** テスト用の編集パネルを開く。@param fail 最初の保存を失敗させるか @returns なし */ async fail => {
    const editorPath = '/src/features/fixture-presets/editor.ts', modelPath = '/src/features/fixture-presets/model.ts';
    const { FixturePresetEditor } = await import(editorPath), { defaultPresets } = await import(modelPath);
    const editor = new FixturePresetEditor();
    editor.open(defaultPresets(), /** 初回は保存失敗し、次は成功する。@param value 保存候補 @returns 保存できたか */ async (value: unknown) => {
      const state = window as unknown as { fixtureSaveCount?: number; fixtureSaved?: unknown };
      state.fixtureSaveCount = (state.fixtureSaveCount ?? 0) + 1; if (fail && state.fixtureSaveCount === 1) return false;
      state.fixtureSaved = value; return true;
    }, /** テスト用の拡張パネルに表示する。@param view 表示するパネル @returns なし */ (view: {element: HTMLElement}) => document.body.append(view.element));
  }, failFirst);
}

/** 編集画面の新規作成、保存失敗と再試行を確認する。@param context テスト環境 @returns なし */
async function editorTest({ page }: { page: Page }): Promise<void> {
  await openEditor(page, true);
  const dialog = page.getByRole('dialog', { name: '建具設定' });
  await expect(dialog).toBeVisible(); await expect(dialog.getByRole('button', { name: '編集', exact: true })).toBeDisabled();
  await expect(dialog.locator('wa-input, wa-number-input')).toHaveCount(0);
  const selectedDoor = dialog.getByRole('button', { name: '標準的な木戸', exact: true });
  await expect(selectedDoor).toHaveAttribute('aria-pressed', 'true');
  await expect(selectedDoor).toHaveCSS('background-color', 'rgb(53, 77, 61)');
  await expect(selectedDoor).toHaveCSS('border-color', 'rgb(144, 174, 148)');
  await expect(dialog.locator('.preset-summary dd').first()).toHaveText('標準的な木戸');
  await expect(dialog.locator('.preset-summary')).toContainText('木製棒引手・右');
  await expect(dialog.locator('[data-fitting=wood-pull]')).toHaveCount(1);
  await dialog.getByRole('tab', { name: '窓' }).click(); await expect(dialog.getByRole('button', { name: '標準的な格子窓', exact: true })).toBeVisible();
  await expect(dialog.locator('[data-fitting]')).toHaveCount(0);
  await expect(dialog.locator('.preset-summary dd').first()).toHaveText('標準的な格子窓'); await dialog.getByRole('tab', { name: '戸' }).click();
  await dialog.getByRole('button', { name: '追加する' }).click();
  await dialog.getByRole('textbox', { name: 'プリセット名' }).fill('試作戸');
  await expect(dialog.locator('[data-opening-frame="door"]')).toBeVisible();
  await expect(dialog.locator('svg.fixture-preset-preview text')).toHaveText(['天井', '床']);
  await expect(dialog.locator('.fixture-preset-materials')).toBeVisible();
  await dialog.getByRole('button', { name: '木板（白木）', exact: true }).click();
  const lattice = dialog.getByRole('button', { name: '格子', exact: true });
  await lattice.scrollIntoViewIfNeeded();
  await lattice.dragTo(dialog.locator('svg.fixture-preset-preview'), {steps:12});
  await expect(dialog.locator('.fixture-preset-segments > div > span')).toHaveText(['格子','木板（白木）']);
  await expect(dialog.locator('svg.fixture-preset-preview image')).toHaveCount(2);
  const boundary = dialog.locator('[data-handle=boundary]'), box = await boundary.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2); await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2 + 24);
  const heights = dialog.locator('.fixture-segment-height');
  await expect(heights).toHaveText(['110 cm','70 cm']);
  await page.mouse.up();
  await expect(dialog.locator('svg.fixture-preset-preview image').first()).toHaveAttribute('height', '110');
  await expect(dialog.locator('.fixture-preset-segments > div').nth(1)).toHaveCSS('border-top-style', 'solid');
  await expect(dialog.locator('.fixture-preset-detail .section-heading')).toHaveText(['開口寸法','設置先の試算','素材と取っ手']);
  await expect(dialog.locator('.fixture-preset-segments wa-number-input')).toHaveCount(0);
  await boundary.press('ArrowDown');
  await expect(boundary).toBeFocused();
  await expect(heights).toHaveText(['120 cm','60 cm']);
  const segments = dialog.locator('.fixture-preset-segments > div');
  await expect(segments.last()).toContainText('60');
  await dialog.getByRole('button',{name:'格子を下へ'}).click();
  await expect(segments.first()).toContainText('木板（白木）');
  await expect(heights).toHaveText(['60 cm','120 cm']);
  await dialog.getByRole('button',{name:'格子を上へ'}).click();
  const remove = dialog.getByRole('button', { name: '格子を削除', exact: true });
  await page.mouse.move(0, 0);
  const upper = (await dialog.locator('[data-segment="0"]').boundingBox())!;
  expect((await remove.boundingBox())!.x).toBeGreaterThan(upper.x + upper.width);
  await expectCenteredRemove(remove);
  await expect(remove.locator('circle')).toHaveCSS('stroke', 'rgba(0, 0, 0, 0)');
  const bounds = await remove.boundingBox();
  await remove.hover();
  await expectCenteredRemove(remove);
  await expect(remove.locator('circle')).not.toHaveCSS('stroke', 'rgba(0, 0, 0, 0)');
  expect(await remove.boundingBox()).toEqual(bounds);
  await remove.click();
  await expect(dialog.locator('svg.fixture-preset-preview image')).toHaveCount(1); await expect(dialog.locator('svg.fixture-preset-preview image').first()).toHaveAttribute('height', '180');
  await dialog.getByRole('button', { name: '木板（白木）を削除', exact: true }).click(); await expect(dialog.locator('svg.fixture-preset-preview image')).toHaveCount(0);
  await expect(dialog.getByRole('status')).toBeEmpty();
  await dialog.getByRole('button', { name: '木板（白木）', exact: true }).click();
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText('保存できませんでした。');
  await expect(dialog.getByRole('textbox', { name: 'プリセット名' })).toHaveValue('試作戸');
  await expect(dialog.locator('svg.fixture-preset-preview image')).toHaveCount(1);
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await expect(dialog.getByRole('button', { name: '試作戸', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '確定', exact: true })).toBeDisabled();
  const saved = await page.evaluate(/** 保存結果を取得する。@param なし @returns 保存値 */ () => (window as unknown as { fixtureSaved: { doors: Array<{ name: string }> } }).fixtureSaved);
  expect(saved.doors[1].name).toBe('試作戸');
}
test('建具プリセット編集は保存失敗後も入力を保持する', editorTest);

test('戸と窓は名前だけで開口を保存でき、開放素材の段と区別できる', /** 新規・再編集・最終段の削除で保存される設定を確認する。@param context ブラウザ @returns 完了 */ async ({page}) => {
  await openEditor(page);
  const dialog = page.getByRole('dialog', {name:'建具設定'});
  const apply = dialog.getByRole('button', {name:'確定', exact:true});
  const edit = dialog.getByRole('button', {name:'編集', exact:true});
  for (const [tab, list, sill, height] of [['戸','doors',0,180],['窓','windows',80,60]] as const) {
    /** 確定後の追加プリセットを取り出す。@param なし @returns 保存された設定 */
    async function saved() {
      return page.evaluate(/** 保存処理の受け取った設定を読む。@param key 戸または窓の一覧 @returns 設定 */
        key => (window as unknown as {fixtureSaved: Record<string,{configuration:unknown}[]>}).fixtureSaved[key][1].configuration, list);
    }
    await dialog.getByRole('tab', {name:tab, exact:true}).click();
    await dialog.getByRole('button', {name:'追加する'}).click();
    await expect(dialog.getByRole('button', {name:'開口部を設ける'})).toHaveCount(0);
    await expect(dialog.getByLabel('開口部の処理')).toHaveCount(0);
    await expect(dialog.locator('[data-opening-frame]')).toBeVisible();
    await expect(dialog.getByLabel('開口高さ（cm）')).toHaveValue(String(height));
    if (list === 'windows') await expect(dialog.getByLabel('開口下端（cm）')).toHaveValue(String(sill));
    await expect(dialog.locator('.fixture-preset-materials')).toBeVisible();
    await dialog.getByRole('textbox', {name:'プリセット名'}).fill('通り抜け' + tab);
    await apply.click();
    const dimensions = {fitToCeiling:true, sillHeightCm:sill, openingHeightCm:height};
    await expect(dialog.locator('.preset-summary')).toContainText('開口部のまま');
    expect(await saved()).toEqual({...dimensions, treatment:'opening'});

    await edit.click();
    await dialog.getByRole('button', {name:'開放', exact:true}).click();
    await apply.click();
    await expect(dialog.locator('.preset-summary')).toContainText('開放 ' + height + ' cm');
    expect(await saved()).toEqual({...dimensions, treatment:'materials', segments:[{materialId:'open', heightCm:height}]});

    await edit.click();
    await dialog.getByRole('button', {name:'開放を削除'}).click();
    const input = dialog.getByLabel('開口高さ（cm）');
    await input.fill(String(height + 10));
    await input.blur();
    await dialog.getByRole('button', {name:'木板（白木）', exact:true}).click();
    await dialog.locator('wa-switch').filter({hasText:'取っ手'}).click();
    await expect(dialog.locator('[data-fitting]')).toHaveCount(1);
    await dialog.getByRole('button', {name:'木板（白木）を削除'}).click();
    await expect(dialog.locator('[data-fitting], .fixture-remove')).toHaveCount(0);
    await expect(dialog.locator('.fixture-preset-materials')).toBeVisible();
    await apply.click();
    await expect(dialog.locator('.preset-summary')).toContainText('開口部のまま');
    expect(await saved()).toEqual({...dimensions, openingHeightCm:height + 10, treatment:'opening'});
  }
});

test('窓の開口を数値入力とドラッグで天井まで設定できる', /** 窓の上端220cmと数値の境界を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await openEditor(page);
  const dialog = page.getByRole('dialog', { name: '建具設定' });
  await dialog.getByRole('tab', { name: '窓' }).click();
  await dialog.getByRole('button', { name: '追加する' }).click();
  await dialog.getByRole('textbox', { name: 'プリセット名' }).fill('通気窓');
  const height = dialog.getByLabel('開口高さ（cm）'), sill = dialog.getByLabel('開口下端（cm）');
  await height.fill('30'); await height.blur();
  await sill.fill('190'); await sill.blur();
  const top = dialog.locator('[data-handle=top]');
  await expect(top).toHaveAttribute('y', '-4');
  await sill.fill('200'); await sill.blur();
  await expect(dialog.getByRole('status')).toContainText('開口部の高さが不正');
  await expect(sill).toHaveValue('190');
  await sill.fill('180'); await sill.blur();
  const bounds = (await top.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2 - 10 * bounds.height / 8);
  await page.mouse.up();
  await expect(height).toHaveValue('40');
  await expect(top).toHaveAttribute('y', '-4');
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await expect(dialog.getByRole('button', { name: '通気窓', exact: true })).toBeVisible();
});

/** 一覧と個別編集の確定・取消を独立して検証する。@param context ブラウザー @returns 完了 */
async function cancelChanges({ page }: { page: Page }): Promise<void> {
  await openEditor(page);
  const dialog = page.getByRole('dialog', { name: '建具設定' });
  const confirm = dialog.getByRole('button', { name: '確定', exact: true });
  const cancel = dialog.getByRole('button', { name: 'キャンセル', exact: true });
  const input = dialog.getByRole('textbox', { name: 'プリセット名' });
  /** 作品に確定済みの戸の名前を取得する。@param なし @returns 一覧順の名前 */
  function savedNames() {
    return page.evaluate(/** 保存結果の一覧を読む。@param なし @returns 既定を除く名前 */ () =>
      (window as unknown as {fixtureSaved: {doors: {name:string}[]}}).fixtureSaved.doors.slice(1).map(
        /** 表示名を取る。@param preset 戸 @returns 名前 */ preset => preset.name));
  }
  for (const name of ['戸A', '戸B', '戸C']) {
    await dialog.getByRole('button', { name: '追加する' }).click();
    await input.fill(name);
    await confirm.click();
  }
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('button', { name: '戸Cを上へ' }).click();
  await dialog.getByRole('button', { name: '戸Aを削除' }).click();
  await dialog.getByRole('button', { name: '編集', exact: true }).click();
  await input.fill('破棄する名前');
  await cancel.click();
  expect(await savedNames()).toEqual(['戸A', '戸B', '戸C']);
  await dialog.getByRole('button', { name: '編集', exact: true }).click();
  await input.fill('更新した戸C');
  await confirm.click();
  expect(await savedNames()).toEqual(['戸A', '戸B', '更新した戸C']);
  await expect(dialog.locator('.fixture-preset-name')).toHaveText(['標準的な木戸', '更新した戸C', '戸B']);
  await cancel.click();
  await expect(dialog.locator('.fixture-preset-name')).toHaveText(['標準的な木戸', '戸A', '戸B', '更新した戸C']);
  await dialog.getByRole('button', { name: '戸Bを削除' }).click();
  await dialog.getByRole('button', { name: '追加する' }).click();
  await input.fill('戸D');
  await confirm.click();
  expect(await savedNames()).toEqual(['戸A', '戸B', '更新した戸C', '戸D']);
  await confirm.click();
  expect(await savedNames()).toEqual(['戸A', '更新した戸C', '戸D']);
}
test('一覧操作と個別編集の確定・キャンセルは互いの変更を巻き込まない', cancelChanges);

test('建具一覧の下方で選択・並べ替え・削除・確定しても表示位置を保つ', /** 一覧と外側のスクロールを別々に確認する。@param context ブラウザ @returns 完了 */ async ({page}) => {
  await page.setViewportSize({width:1280,height:640});
  await startMap(page);
  await page.locator('[data-panel=fixture-presets]').click();
  const panel = page.locator('#extension-panel');
  const list = panel.locator('.fixture-preset-list');
  const confirm = panel.getByRole('button', {name:'確定',exact:true});
  for (let i = 1; i <= 13; i++) {
    await panel.getByRole('button', {name:'追加する'}).click();
    await panel.getByRole('textbox', {name:'プリセット名'}).fill(`戸${i}`);
    await confirm.click();
  }
  await expect(list.locator('.fixture-preset-row')).toHaveCount(14);
  /** 再描画後の表示位置を読む。@param setup 試験開始位置へ移動するか @returns パネルと一覧の縦位置 */
  async function positions(setup = false): Promise<number[]> {
    return panel.evaluate(/** 二つのスクロール領域を測る。@param el パネル @param init 初期化するか @returns 縦位置 */ async (el, init) => {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const presets = el.querySelector('.fixture-preset-list')!;
      if (init) { el.scrollTop = 45; presets.scrollTop = 175; }
      return [el.scrollTop, presets.scrollTop];
    },setup);
  }
  const before = await positions(true);
  expect(Math.min(...before)).toBeGreaterThan(0);
  for (const name of ['戸9を上へ','戸9を下へ','戸8','戸10を削除']) {
    await list.getByRole('button',{name,exact:true}).click();
    expect(await positions()).toEqual(before);
  }
  await list.getByRole('button',{name:'戸5を上へ'}).click();
  await expect(list.getByRole('button',{name:'戸5',exact:true})).toBeInViewport({ratio:1});
  const moved = await positions();
  expect(moved[0]).toBe(before[0]);
  expect(moved[1]).toBeLessThan(before[1]);
  expect(moved[1]).toBeGreaterThan(0);
  await confirm.click();
  await expect(confirm).toBeDisabled();
  expect((await positions())[1]).toBe(moved[1]);
});

test('設置先天井高を変えて追従比率と実寸窓の超過を試算する', /** プレビューと入力寸法を比較する。@param context ブラウザー @returns 完了 */ async ({page}) => {
  await openEditor(page);
  const dialog = page.getByRole('dialog',{name:'建具設定'});
  await dialog.getByRole('tab',{name:'窓'}).click();
  await dialog.getByRole('button',{name:'追加する'}).click();
  const height = dialog.getByLabel('開口高さ（cm）'), ceiling = dialog.getByLabel('設置先天井高（cm）');
  await height.fill('110'); await height.blur();
  await ceiling.fill('300'); await ceiling.blur();
  await expect(dialog).toContainText('高さ 150cm');
  await expect(height).toHaveValue('110');
  await dialog.getByRole('switch',{name:'天井高に合わせる'}).press('Space');
  await height.fill('180'); await height.blur();
  await ceiling.fill('220'); await ceiling.blur();
  await expect(dialog).toContainText('天井を40cm超過');
  await dialog.getByRole('button',{name:'ステンドグラス',exact:true}).click();
  await expect(dialog.locator('svg image')).toHaveAttribute('height','180');
  await expect(dialog.getByRole('button',{name:'鉄格子',exact:true})).toBeVisible();
});


test('狭い建具設定で窓の寸法を編集し、一覧の先頭8件と天井高への追従状態を確認できる', /** 窓の通常の編集と一覧の表示範囲を検証する。@param context ブラウザー @returns 完了 */ async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 840 });
  await startMap(page);
  await page.locator('[data-panel=fixture-presets]').click();
  const panel = page.locator('#extension-panel');
  await panel.getByRole('tab', { name: '窓' }).click();
  const rows = panel.locator('.fixture-preset-name');
  await expect(rows.first().getByRole('button')).toHaveAccessibleDescription('天井高に合わせる：ON');
  for (let i = 1; i <= 8; i++) {
    await panel.getByRole('button', { name: '追加する' }).click();
    await panel.getByRole('textbox', { name: 'プリセット名' }).fill(`試験窓${i}`);
    if (i === 1) {
      await panel.getByRole('switch', { name: '天井高に合わせる' }).press('Space');
      const dimensions = panel.locator('.fixture-preset-dimensions wa-number-input');
      const sill = (await dimensions.first().boundingBox())!, height = (await dimensions.nth(1).boundingBox())!;
      expect(height.y).toBeGreaterThanOrEqual(sill.y + sill.height);
      const name = (await panel.locator('wa-input').boundingBox())!, toggle = (await panel.locator('.fixture-ceiling-toggle').boundingBox())!;
      const caption = (await panel.getByText('実寸', { exact: true }).boundingBox())!;
      expect(toggle.y - name.y - name.height).toBeGreaterThanOrEqual(15);
      expect(caption.y - toggle.y - toggle.height).toBeGreaterThanOrEqual(15);
      await panel.getByRole('button', { name: 'ステンドグラス', exact: true }).click();
      expect(await panel.evaluate(/** パネルの横はみ出しを測る。@param el パネル @returns はみ出した幅 */ el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
    await panel.getByRole('button', { name: '確定', exact: true }).click();
  }
  await expect(rows.nth(1).getByRole('button')).toHaveAccessibleDescription('天井高に合わせる：OFF');
  const icon = rows.nth(1).locator('svg[slot=start]');
  await expect(icon).toBeVisible();
  expect(await icon.innerHTML()).not.toBe(await rows.first().locator('svg[slot=start]').innerHTML());
  const list = panel.locator('.fixture-preset-list');
  // 保存中の8行と確定後の9行でパネルの高さが変わるため、確定後の同じ描画で測定する。
  await expect(panel.locator('.preset-summary dd').first()).toHaveText('試験窓8');
  await expect(rows).toHaveCount(9);
  const [bounds, eighth, ninth] = await list.evaluate(/** 一覧と末尾2行の座標をまとめて取得する。@param el 一覧 @returns 各領域の縦位置と高さ */ el => {
    const items = el.querySelectorAll('.fixture-preset-name');
    return [el, items[7], items[8]].map(/** 縦位置と高さを抽出する。@param item 測定対象 @returns 縦位置と高さ */ item => {
      const {y,height} = item.getBoundingClientRect();
      return {y,height};
    });
  });
  expect(eighth.y + eighth.height).toBeLessThanOrEqual(bounds.y + bounds.height);
  expect(ninth.y).toBeGreaterThanOrEqual(bounds.y + bounds.height - 1);
  await rows.last().getByRole('button').click();
  await expect(rows.last().getByRole('button')).toBeFocused();
  await expect(panel.locator('.preset-summary dd').first()).toHaveText('試験窓8');
});

test('素材見本と取っ手を選び、プレビューの×で段を外す', /** 画像と保存結果を確認する。@param fixtures ブラウザ @returns 完了 */ async ({page}) => {
  await openEditor(page);
  const dialog=page.getByRole('dialog',{name:'建具設定'});
  await dialog.getByRole('button',{name:'追加する'}).click();
  await dialog.getByRole('textbox',{name:'プリセット名'}).fill('見本');
  const palette=dialog.locator('.fixture-preset-materials');
  await expect(palette.locator('img')).toHaveCount(67);
  await expect(palette.getByRole('button',{name:'突き上げ板'})).toHaveCount(0);
  const columns = await palette.locator('wa-button').evaluateAll(/** 素材の左端を比較する。@param buttons 素材一覧 @returns 列数 */ buttons => {
    const positions = new Set<number>();
    for (const button of buttons) positions.add(button.getBoundingClientRect().left);
    return positions.size;
  });
  expect(columns).toBe(1);
  await palette.locator('img[src]').evaluateAll(/** 全画像を復号する。@param images 見本 @returns 完了 */ async images => {
    for (const image of images) await (image as HTMLImageElement).decode();
  });
  await palette.getByRole('button',{name:'光線（減衰）'}).click();
  const toggle=dialog.locator('wa-switch').filter({hasText:'取っ手'});
  /** 正面図の素材から見た削除ボタンの位置を測る。引数なし @returns 右端と上端からの距離 */
  async function removePosition(): Promise<number[]> {
    const segment = (await dialog.locator('[data-segment="0"]').boundingBox())!;
    const button = (await dialog.locator('.fixture-remove').boundingBox())!;
    return [button.x - segment.x - segment.width, button.y - segment.y];
  }
  const [gap, top] = await removePosition();
  expect(gap).toBeGreaterThan(0);
  const offset = [expect.closeTo(gap, 2), expect.closeTo(top, 2)];
  await toggle.click();
  expect(await removePosition()).toEqual(offset);
  await expect(dialog.locator('[data-fitting=round]')).toHaveAttribute('width', '9.2');
  await expectCenteredRemove(dialog.locator('.fixture-remove'));
  const fittings = dialog.locator('.fixture-fittings');
  await expect(fittings.locator('wa-button')).toHaveCount(12);
  await expect(fittings).toHaveCSS('grid-template-columns', /^\S+px \S+px$/);
  await expect(fittings.getByRole('button').nth(2)).toHaveAccessibleName('舟底引手');
  await expect(fittings.getByRole('button').nth(3)).toHaveAccessibleName('木製棒引手');
  for (const [name, id] of [['大型角引手','deep-inset'],['角型掘込ハンドル','recessed-pull']]) {
    await fittings.getByRole('button',{name}).click();
    await expect(dialog.locator(`[data-fitting="${id}"]`)).toHaveCount(1);
  }
  await fittings.getByRole('button',{name:'木製棒引手'}).click();
  await expect(dialog.locator('[data-fitting=wood-pull]')).toHaveAttribute('width','4.6');
  const sensor = fittings.getByRole('button',{name:'タッチセンサー'});
  await sensor.scrollIntoViewIfNeeded();
  /** 一覧と編集画面の表示位置を取得する。引数なし @returns 各スクロール位置 */
  async function positions(): Promise<number[]> {
    return dialog.evaluate(/** 表示位置を読み取る。@param element 編集画面 @returns スクロール位置 */ element =>
      [element.scrollTop, element.querySelector('.fixture-fittings')!.scrollTop, element.querySelector('.fixture-preset-materials')!.scrollTop]);
  }
  const before = await positions();
  expect(before[1]).toBeGreaterThan(0);
  await sensor.click();
  expect(await positions()).toEqual(before);
  await fittings.getByRole('button',{name:'レバーハンドル'}).click();
  await expect(dialog.locator('[data-fitting=lever]')).toHaveCount(1);
  expect(await positions()).toEqual(before);
  await sensor.click();
  await dialog.getByRole('button',{name:'左',exact:true}).click();
  expect(await positions()).toEqual(before);
  await expect(dialog.locator('[data-fitting=sensor]')).toHaveAttribute('transform',/scale\(-1/);
  expect(await removePosition()).toEqual(offset);
  await palette.getByRole('button',{name:'開放',exact:true}).click();
  await expect(dialog.getByRole('status')).toContainText('取り付け可能');
  await dialog.locator('.fixture-preview-edit').getByRole('button',{name:'開放を削除'}).click();
  await expect(dialog.locator('[data-fitting=sensor]')).toHaveCount(1);
  await toggle.click();
  await expect(dialog.locator('.fixture-fittings')).toHaveCount(0);
  await toggle.click();
  await dialog.getByRole('button',{name:'確定',exact:true}).click();
  await expect(dialog.locator('[data-fitting=round]')).toHaveCount(1);
});

for (const [kind, material] of [['戸', '無双板'], ['窓', 'ステンドグラス']]) {
  test(`${kind}に${material}を含む間だけ取っ手を制限する`, /** 取っ手の切替と素材削除後の復帰を確認する。@param context ブラウザ @returns 完了 */ async ({page}) => {
    await openEditor(page);
    const dialog = page.getByRole('dialog', {name:'建具設定'});
    await dialog.getByRole('tab', {name:kind, exact:true}).click();
    await dialog.getByRole('button', {name:'追加する'}).click();
    await dialog.getByRole('textbox', {name:'プリセット名'}).fill(material + kind);
    const toggle = dialog.locator('wa-switch').filter({hasText:'取っ手'});
    const add = dialog.getByRole('button', {name:material, exact:true});
    const remove = dialog.getByRole('button', {name:material + 'を削除'});
    await add.click();
    await expect(toggle).toHaveJSProperty('disabled', true);
    await remove.click();
    await dialog.getByRole('button', {name:'木板（白木）', exact:true}).click();
    await toggle.click();
    await add.click();
    await expect(dialog.getByRole('status')).toContainText(material);
    await dialog.getByRole('button', {name:'確定', exact:true}).click();
    await expect(dialog.getByRole('status')).toContainText('取っ手');
    await remove.click();
    await expect(toggle).toHaveJSProperty('checked', true);
    await expect(dialog.locator('[data-fitting=round]')).toHaveCount(1);
  });
}

test('窓の突き上げ板は取っ手を無効にし、確定した窓に残る', /** 窓専用素材の選択と再表示を確認する。@param context ブラウザ @returns 完了 */ async ({page}) => {
  await openEditor(page);
  const dialog = page.getByRole('dialog',{name:'建具設定'});
  await dialog.getByRole('tab',{name:'窓'}).click();
  await dialog.getByRole('button',{name:'追加する'}).click();
  await dialog.getByRole('textbox',{name:'プリセット名'}).fill('突き上げ窓');
  await dialog.getByRole('button',{name:'突き上げ板',exact:true}).click();
  await expect(dialog.locator('wa-switch').filter({hasText:'取っ手'})).toHaveJSProperty('disabled',true);
  await dialog.getByRole('button',{name:'確定',exact:true}).click();
  await expect(dialog.locator('.preset-summary')).toContainText('突き上げ板');
});

test('取っ手を選んだ窓に突き上げ板を追加すると、解除まで確定を止める', /** 分割した窓の制約と復帰を確認する。@param context ブラウザ @returns 完了 */ async ({page}) => {
  await openEditor(page);
  const dialog = page.getByRole('dialog',{name:'建具設定'});
  await dialog.getByRole('tab',{name:'窓'}).click();
  await dialog.getByRole('button',{name:'追加する'}).click();
  await dialog.getByRole('textbox',{name:'プリセット名'}).fill('上下窓');
  await dialog.getByRole('button',{name:'木板（白木）',exact:true}).click();
  const toggle = dialog.locator('wa-switch').filter({hasText:'取っ手'});
  await toggle.click();
  await dialog.getByRole('button',{name:'突き上げ板',exact:true}).click();
  await expect(dialog.getByRole('status')).toContainText('突き上げ板');
  const confirm = dialog.getByRole('button',{name:'確定',exact:true});
  await confirm.click();
  await expect(dialog.getByRole('status')).toContainText('取っ手');
  await toggle.click();
  await confirm.click();
  await expect(dialog.locator('.preset-summary')).toContainText('突き上げ板');
});

test('窓の開口高さと分割比率を調整しても拡張パネルと素材一覧の位置を保つ', /** 数値とドラッグでの再描画を検証する。@param context ブラウザ @returns 完了 */ async ({page}) => {
  await page.setViewportSize({width:1280,height:640});
  await startMap(page);
  await page.locator('[data-panel=fixture-presets]').click();
  const panel = page.locator('#extension-panel');
  await panel.getByRole('tab',{name:'窓'}).click();
  await panel.getByRole('button',{name:'追加する'}).click();
  await panel.getByRole('button',{name:'突き上げ板',exact:true}).click();
  await panel.getByRole('button',{name:'鎧板',exact:true}).click();

  /** 描画後のスクロール位置を取得する。@param bottom パネルを下端に合わせるか @returns パネルと素材一覧の位置 */
  async function positions(bottom = false): Promise<number[]> {
    return panel.evaluate(/** 画面の更新を待って測る。@param el パネル @param end 下端に移動するか @returns スクロール位置 */ async (el,end) => {
      if (end) { el.scrollTop = el.scrollHeight; el.querySelector('.fixture-preset-materials')!.scrollTop = 350; }
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      return [el.scrollTop, el.querySelector('.fixture-preset-materials')!.scrollTop];
    }, bottom);
  }
  const input = panel.getByLabel('開口高さ（cm）');
  await input.fill('80');
  const initial = await positions(true);
  expect(Math.min(...initial)).toBeGreaterThan(0);
  await input.blur();
  await expect(input).toHaveValue('80');
  expect(await positions()).toEqual(initial);
  const boundary = panel.locator('[data-handle=boundary]');
  await boundary.scrollIntoViewIfNeeded();
  const heights = panel.locator('.fixture-segment-height');
  for (const [key, upper] of [['ArrowDown',40],['ArrowDown',50],['ArrowDown',60],['ArrowUp',50]] as const) {
    const start = await positions();
    await boundary.press(key);
    await expect(heights).toHaveText([upper + ' cm', (80-upper) + ' cm']);
    expect(await positions()).toEqual(start);
  }
  await boundary.scrollIntoViewIfNeeded();
  const before = await positions();
  const box = (await boundary.boundingBox())!;
  await page.mouse.move(box.x + box.width/2,box.y + box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width/2,box.y + box.height/2 - 9);
  await page.mouse.up();
  await expect(heights).toHaveText(['40 cm','40 cm']);
  expect(await positions()).toEqual(before);
});

test('戸と窓の素材を分類で絞り、表示位置・段・輪取っ手を保つ', /** 分類別の件数と切替後の編集を確認する。@param context ブラウザ @returns 完了 */ async ({page}) => {
  await openEditor(page);
  const dialog = page.getByRole('dialog',{name:'建具設定'});
  const filter = dialog.locator('select[aria-label="素材の分類"]');
  const palette = dialog.locator('.fixture-preset-materials');
  for (const kind of ['戸','窓']) {
    await dialog.getByRole('tab',{name:kind,exact:true}).click();
    await dialog.getByRole('button',{name:'追加する'}).click();
    await expect(filter).toHaveCount(1);
    await expect(filter).toHaveValue('すべて');
    await expect(palette.locator('wa-button')).toHaveCount(kind === '戸' ? 67 : 69);
    const all = (await palette.locator('wa-button').allTextContents()).slice(0,32);
    for (const color of ['白木','赤茶','焦茶','墨黒']) {
      await selectChoice(filter,'木材（'+color+'）');
      const expected = all.filter(/** 同色を抜き出す。@param name 素材名 @returns 色が一致するか */ name => name.includes('（'+color));
      expect(expected).toHaveLength(8);
      await expect(palette.locator('wa-button')).toHaveText(expected);
    }
    for (const [group, count] of [['障子',6],['襖紙',8],['格子・通風',kind === '戸' ? 6 : 8],['金属・塗り',6],['開放・光線',3],['木材（すべて）',32]] as const) {
      await selectChoice(filter,group);
      await expect(palette.locator('wa-button')).toHaveCount(count);
    }
    await expect(palette.locator('wa-button')).toHaveText(all);
    await palette.getByRole('button',{name:'帯鉄付き木板（墨黒）'}).click();
    await dialog.locator('wa-switch').filter({hasText:'取っ手'}).click();
    await dialog.getByRole('button',{name:'輪取っ手',exact:true}).click();
    const top = await palette.evaluate(/** 一覧の下部までの移動量を読む。@param el 一覧 @returns 表示位置 */ el => el.scrollTop);
    expect(top).toBeGreaterThan(0);
    await selectChoice(filter,'ガラス');
    await expect(palette.locator('wa-button')).toHaveCount(6);
    await expect(palette).toHaveJSProperty('scrollTop',0);
    const preview = dialog.locator('svg.fixture-preset-preview');
    await preview.scrollIntoViewIfNeeded();
    const box = (await preview.boundingBox())!;
    // 戸・窓どちらも開口の上半分に入り、移動中のドラッグ開始とガイド表示を経る。
    await palette.getByRole('button',{name:'格子付きガラス'}).dragTo(preview, {
      targetPosition: { x:box.width/2, y:box.height*.42 }, steps:12,
    });
    await expect(dialog.locator('[data-segment]')).toHaveCount(2);
    await selectChoice(filter,'木材（すべて）');
    await expect(palette).toHaveJSProperty('scrollTop',top);
    await expect(dialog.locator('.fixture-preset-segments > div > span')).toHaveText(['格子付きガラス','帯鉄付き木板（墨黒）']);
    await expect(dialog.locator('[data-fitting=ring]')).toHaveCount(1);
    await dialog.getByRole('button',{name:'キャンセル',exact:true}).click();
  }
});

test('戸の試算は基準と実寸を維持し、塀の上部を開放して狭い拡張パネルに収まる',
  /** 画面幅と試算条件を切り替えて表示と保存内容を確認する。@param context ブラウザー @returns 完了 */
  async ({page}) => {
    await page.setViewportSize({width:760,height:840});
    await startMap(page); await page.locator('[data-panel=fixture-presets]').click();
    const panel = page.locator('#extension-panel'), trial = panel.locator('.fixture-trial');
    await panel.getByRole('button',{name:'追加する'}).click();
    await panel.getByRole('textbox',{name:'プリセット名'}).fill('試算戸');
    const height = panel.getByLabel('開口高さ（cm）'), reference = panel.getByLabel('基準天井高（cm）');
    await height.fill('200'); await height.blur();
    await reference.fill('240'); await reference.blur();
    await panel.getByRole('button',{name:'木板（白木）',exact:true}).click();
    const select = trial.locator('select'), result = panel.locator('.fixture-result');
    await expect(select).toHaveValue('base');
    await selectChoice(select,'300');
    await expect(result).toHaveText('仕上がり 250 cm');
    for (const width of [760,1024,1360,1600]) {
      await page.setViewportSize({width,height:840});
      await expect(trial).toBeVisible();
      expect(await panel.locator('.fixture-preset-detail, .fixture-trial, .fixture-trial-heading, .fixture-preset-materials').evaluateAll(
        /** 横スクロールが必要な箇所を抽出する。@param elements 表示領域 @returns はみ出した領域 */
        elements => elements.filter(/** 幅を比較する。@param item 領域 @returns はみ出すか */ item => item.scrollWidth > item.clientWidth + 1)
          .map(/** クラス名を取得する。@param item 領域 @returns クラス名 */ item => item.className))).toEqual([]);
    }
    await page.setViewportSize({width:760,height:840});
    await trial.getByRole('button',{name:'塀'}).click();
    await expect(trial).toContainText('上部開放'); await expect(select).toHaveCount(0);
    await expect(result).toHaveText('仕上がり 200 cm');
    await expect(panel.locator('[data-fence]')).toHaveCount(2);
    await expect(panel.locator('[data-fence]').first()).toHaveAttribute('height','180');
    await expect(panel.locator('[data-boundary=ceiling]')).toHaveCount(0);
    await expect(panel.locator('[data-opening-frame] path').first()).not.toHaveAttribute('d',/H/);
    await trial.getByRole('button',{name:'壁'}).click();
    await expect(select).toHaveValue('300'); await expect(height).toHaveValue('200'); await expect(reference).toHaveValue('240');
    await expect(panel.locator('svg.fixture-preset-preview image')).toHaveAttribute('height','250');
    const download = page.waitForEvent('download');
    await panel.getByRole('button',{name:'確定',exact:true}).click(); await download;
    await panel.getByRole('button',{name:'編集',exact:true}).click();
    await expect(reference).toHaveValue('240'); await expect(height).toHaveValue('200'); await expect(select).toHaveValue('base');
  });

test('戸の非追従では天井超過を壁だけに表示し基準天井高を保存しない',
  /** 追従を解除した後の実寸と保存項目を確認する。@param context ブラウザー @returns 完了 */
  async ({page}) => {
    await openEditor(page);
    const panel = page.getByRole('dialog',{name:'建具設定'});
    await panel.getByRole('button',{name:'追加する'}).click();
    await panel.getByRole('textbox',{name:'プリセット名'}).fill('背の高い戸');
    const height = panel.getByLabel('開口高さ（cm）'), reference = panel.getByLabel('基準天井高（cm）');
    await reference.fill('240'); await reference.blur(); await height.fill('300'); await height.blur();
    await expect(panel.locator('.fixture-result')).toHaveText('仕上がり 240 cm');
    await panel.getByRole('switch',{name:'天井高に合わせる'}).press('Space');
    await expect(reference).toHaveCount(0); await expect(panel).toContainText('天井を60cm超過・設置不可');
    await panel.locator('.fixture-trial').getByRole('button',{name:'塀'}).click();
    await expect(panel.locator('.fixture-estimate')).toBeHidden();
    await expect(panel.locator('.fixture-result')).toHaveText('仕上がり 300 cm');
    await panel.getByRole('button',{name:'確定',exact:true}).click();
    const preset = await page.evaluate(/** 保存した戸を取得する。@param なし @returns 追加した戸 */
      () => (window as unknown as { fixtureSaved:{doors:unknown[]} }).fixtureSaved.doors[1]);
    expect(preset).not.toHaveProperty('referenceCeilingHeightCm');
    expect(preset).toMatchObject({configuration:{openingHeightCm:300,fitToCeiling:false}});
  });
