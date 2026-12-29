/**
 * @file モードや入力状態に合わせてツールパレットと拡張パネルを操作できることを確認する。
 * @see [アプリの画面とメニュー](../../../../docs/specs/L4/ui.application-menu.md)
 */
import { test, expect } from '@playwright/test';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import type { Page } from '@playwright/test';
import { canvasPoint, selectFacility, enterFloorplan, switchFloor } from '../../../helpers/canvas.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { singleFloorplanFixture } from '../../../helpers/package.ts';
import { load } from '../../../helpers/editor-workspace.ts';
import { clickCell } from '../../../helpers/region-editor.ts';
import { sampleWorkFiles, beginWorld, clickWorld } from '../../../helpers/world-editor.ts';
import { addFacility, createDocument } from '../../../../src/features/map/document.ts';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';

test(`編集のツール表示と有効状態をワールド・地域・間取りで切り替える`, /** 各モードで表示される操作を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const floors = ['floor-wood','floor-tatami','floor-earth','floor-stone'];
  const { files } = await sampleWorkFiles(), blob = await createPackageZip(files);
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'tools.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await expectTools('.world-tools', ['選択', 'ポインティング', '計測', 'ルート探索'], '地域');
  await clickWorld(page, 8, 12);
  await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await expectTools('#map-tools', ['選択', 'ポインティング', '計測', 'ルート探索'], '水域');
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2.5, y: 2.5 }) });
  await page.getByRole('button', { name: '間取りを編集', exact: true }).click();
  await expectTools('#plan-tools', ['選択', 'ポインティング', '計測'], '水域');
  {
    const palette = page.locator('#plan-tools');
    await expect(palette.getByRole('button', { name: '線路の再接続', exact: true })).toBeEnabled();
    await switchFloor(page, '2階');
    await expectMenus('#plan-tools', ['select','erase','wall',...floors]);
    await expect(palette.getByRole('button', { name: '線路の再接続', exact: true })).toHaveCount(0);
    await expect(palette.getByRole('button', { name: '水域', exact: true })).toHaveCount(0);
    await expect(palette.getByRole('button', { name: '家具', exact: true })).toBeEnabled();
  }

  /** 実際の副メニュー対象と、ボタン右下の三角の有無を照合する。@param selector パレット @param tools 副メニュー対象 @returns なし */
  async function expectMenus(selector: string, tools: string[]): Promise<void> {
    const palette = page.locator(selector);
    await expect(palette.locator('[data-palette-tool][aria-haspopup=menu]:visible')).toHaveCount(tools.length);
    await expect(palette.locator('.swatch')).toHaveCount(0);
    const marked = await palette.locator('[data-palette-tool]:visible').evaluateAll(
      /** ボタン本体の疑似要素を調べる。@param buttons 表示中のツール @returns 三角があるツール */
      buttons => buttons.flatMap(
        /** 表示中の右下三角を抽出する。@param button ツール @returns 該当するID */
        button => {
          const style = getComputedStyle(button.shadowRoot!.querySelector('[part~="base"]')!, '::after');
          return style.content !== 'none' && style.borderRightWidth === '3px' && style.right === '3px' && style.bottom === '3px'
            ? [button.getAttribute('data-palette-tool')] : [];
        }));
    expect(marked).toEqual(tools);
  }

  /** 通行ツールの実際の並びと各段の位置を調べる。@param selector パレット @returns なし */
  async function expectTraffic(selector: string): Promise<void> {
    const buttons = page.locator(selector + ' .section').filter({hasText:'通行'}).locator('[data-palette-tool]:visible');
    const order = ['road','street','stairs','track','station'];
    if (selector === '#map-tools') order.push('tunnel','set-route','route');
    order.push('track-connect');
    const layout = await buttons.evaluateAll(
      /** アイコン位置を取得する。@param entries 通行ツール @returns IDと座標 */
      entries => entries.map(/** 左上の座標を返す。@param entry ツール @returns IDと位置 */ entry => {
        const {x,y} = entry.getBoundingClientRect();
        return {id:entry.getAttribute('data-palette-tool'),x,y};
      }));
    expect(layout.map(/** 順番を確認する。@param item ツール @returns ID */ item => item.id)).toEqual(order);
    for (const [i,entry] of layout.entries()) {
      expect(entry.x).toBe(layout[i % 3].x);
      expect(entry.y).toBe(layout[i - i % 3].y);
      if (i >= 3) expect(entry.y).toBeGreaterThan(layout[i - 3].y);
    }
  }

  /** 使用できる共通ツールと編集用ツールの表示を調べる。@param selector パレット @param common 共通ツール @param editTool 編集用の代表ツール @returns 完了 */
  async function expectTools(selector: string, common: string[], editTool: string): Promise<void> {
    const palette = page.locator(selector);
    for (const name of common) await expect(palette.getByRole('button', { name, exact: true })).toBeEnabled();
    const menus = ['erase','earth','gravel','water','grass','forest'];
    if (selector !== '#plan-tools') menus.push('mountain');
    await expect(palette.locator('[data-palette-tool=grass]')).toHaveAttribute('data-icon', 'leaf');
    if (selector !== '.world-tools') menus.push('stone','road','street');
    if (selector === '#map-tools') menus.push('track','set-route');
    if (selector === '#plan-tools') {
      menus.unshift('select');
      menus.push('site','wall',...floors);
      await expect(palette.locator('[data-palette-tool=floor-earth] svg rect')).toHaveCount(1);
      await expect(palette.locator('[data-palette-tool=earth] svg rect')).toHaveCount(0);
    }
    await expectMenus(selector, menus);
    if (selector !== '.world-tools') {
      await expectTraffic(selector);
      const mode = selector === '#map-tools' ? 'region' : 'floorplan';
      await palette.screenshot({path:pngPath(mode + '-tool-palette.png'),animations:'disabled'});
      const viewport = page.viewportSize()!;
      await page.setViewportSize({width:750,height:viewport.height});
      await expectTraffic(selector);
      await expectMenus(selector,menus);
      await palette.screenshot({path:pngPath(mode + '-tool-palette-narrow.png'),animations:'disabled'});
      await page.setViewportSize(viewport);
    }
    const pointing = palette.locator('wa-button[data-palette-tool=pointing]');
    await expect(pointing).toHaveAttribute('data-icon', 'hand-click');
    await expect(pointing.locator('svg')).toBeVisible();
    await expect(pointing.locator('.tool-badge')).toHaveCount(0);
    await expect(palette.getByRole('button', { name: editTool, exact: true })).toBeEnabled();
  }
});

test('狭い間取りで選択・壁の副メニューを下キーで開き、選択と取消後の入力先を保つ',
  /** 親ボタンの選択表示、項目移動とフォーカス復帰を照合する。@param fixture 画面 @returns 完了 */
  async ({page}) => {
    const {region,facility} = singleFloorplanFixture();
    await load(page, region);
    await selectFacility(page,facility);
    await enterFloorplan(page);
    await page.setViewportSize({width:750,height:820});
    for (const [id,name,option] of [['wall','壁の描き方','柱（矩形）'], ['select','選択モード','建物を選択']]) {
      const parent = page.locator('#plan-tools [data-palette-tool=' + id + ']');
      const trigger = parent.getByRole('button');
      const menu = page.getByRole('menu',{name});
      await trigger.hover();
      await expect(page.getByRole('tooltip').locator('.tool-tooltip-detail')).toHaveText('長押し / ↓');
      await trigger.press('ArrowDown');
      await expect(menu.getByRole('menuitem').first()).toBeFocused();
      await page.keyboard.press('ArrowUp');
      await expect(menu.getByRole('menuitem',{name:option})).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(trigger).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(menu.getByRole('menuitem',{name:option})).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(menu).toBeHidden();
      await expect(parent).toHaveClass(/active/);
      await expect(page.locator('menu [data-plan-tool=' + (id === 'wall' ? 'pillar' : 'structure') + ']')).toHaveClass(/active/);
      await expect(id === 'wall' ? trigger : page.locator('#map-canvas')).toBeFocused();
      await expect(page.locator('#tool-tooltip')).toHaveAttribute('aria-hidden','true');
    }
  });

test('色を選ぶ共通一覧は約10件の高さで残りの色をスクロールできる', /** 単独の色選択と設定フォームで表示範囲と選択を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 1100 });
  const doc = createDocument(), facility = addFacility(doc, 2, 2);
  for (let i = 1; i <= 17; i++) doc.palettes.map.push({ id: `picker-${i}`, name: `確認色${i}`, color: `#3355${i.toString(16).padStart(2, '0')}` });
  doc.paint['24,20'] = 'forest';
  await load(page, doc);
  const rail = page.locator('.extension-panel-rail [data-panel=palette]');
  await rail.click();
  const panel = page.locator('.palette-editor:visible');
  const presets = panel.locator('.fixture-preset-list'), presetRows = presets.locator('.fixture-preset-row');
  await expect(presetRows).toHaveCount(18);
  await expect(presetRows.nth(7)).toBeInViewport({ ratio: 1 });
  await expect(presetRows.nth(8)).not.toBeInViewport();
  const add = panel.getByRole('button', {name:'追加する'}), before = await add.boundingBox();
  await presets.hover();
  await page.mouse.wheel(0, 1000);
  await presetRows.last().getByRole('button', {name:'確認色17', exact:true}).click();
  await expect(panel.getByRole('img', {name:'確認色17の色見本'})).toHaveCSS('background-color', 'rgb(51, 85, 17)');
  await expect(presetRows.last()).toBeInViewport();
  expect(await add.boundingBox()).toEqual(before);
  await expect(panel).not.toContainText(/#[0-9a-f]{6}/i);
  await rail.click();
  await selectFacility(page, facility);
  await page.getByRole('button', { name: '色を選択', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: '確定', exact: true });
  await expect(dialog.getByRole('heading', { name: '色を選択', exact: true })).toBeVisible();
  await chooseLastColor();
  await confirm.click();

  await page.getByRole('button', { name: '名称範囲', exact: true }).click();
  await clickCell(page, 32, 20);
  await expect(dialog.getByRole('heading', { name: '名称範囲を設定', exact: true })).toBeVisible();
  await chooseLastColor();
  await expect(dialog.getByLabel('名称', { exact: true })).toHaveValue('確認色17');
  await confirm.click();

  await clickCell(page, 24, 20);
  await page.getByRole('button', { name: '名称範囲に変換', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: '地形を名称範囲に変換', exact: true })).toBeVisible();
  await chooseLastColor();
  await expect(dialog.getByLabel('名称', { exact: true })).toHaveValue('確認色17');
  await confirm.click();
  await expect(dialog).toBeHidden();

  /** 一覧を最後までスクロールして色を選ぶ。@param なし @returns 完了 */
  async function chooseLastColor(): Promise<void> {
    const list = dialog.locator('wa-button-group.palette-list');
    const rows = list.locator('wa-button.palette-row');
    await expect(rows).toHaveCount(18);
    await expect(list).not.toContainText(/#[0-9a-f]{6}/i);
    await expect(rows.last().locator('.palette-swatch')).toHaveCSS('background-color', 'rgb(51, 85, 17)');
    await expect(rows.nth(9)).toBeInViewport({ ratio: .9 });
    await expect(rows.nth(10)).not.toBeInViewport({ ratio: .5 });
    await expect(confirm).toBeInViewport();
    await list.hover();
    await page.mouse.wheel(0, 1000);
    await expect(rows.last()).toBeInViewport();
    const lastColor = list.getByRole('button', { name: '確認色17', exact: true });
    await lastColor.click();
    await expect(lastColor).toHaveAttribute('aria-pressed', 'true');
  }
});

/** 拡張パネルのアイコンと名称の表示を確認する。@param page 画面 @param selector 対象のボタン列 @returns 完了 */
async function expectPanelIcons(page: Page, selector: string): Promise<void> {
  for (const [name, icon] of [['カラーパレット', 'palette'], ['下書き画像', 'photo-edit'], ['移動手段設定', 'run'], ['建具設定', 'home-2'], ['光源プリセット', 'bulb'], ['シナリオ構成', 'book'], ['コメント一覧', 'message']]) {
    const button = page.locator(selector).locator(`wa-button[data-label=${JSON.stringify(name)}]`); await expect(button).toHaveAttribute('data-icon', icon); await expect(button.locator('svg')).toBeVisible(); await expect(button).toHaveCSS('width', '36px'); await expect(button).toHaveCSS('height', '36px'); await button.hover(); await expect(page.getByRole('tooltip')).toContainText(name);
  }
}

/** 色見本・名称・並べ替え・削除の縦位置を調べる。@param rows 編集一覧の行 @returns 完了 */
async function expectPaletteRowAlignment(rows: import('@playwright/test').Locator): Promise<void> {
  await expect(rows.first().locator('.palette-swatch')).toBeVisible();
  const positions = await rows.evaluateAll(/** 色見本と各操作の中央を測る。@param items 一覧の行 @returns 行ごとの垂直位置 */ items =>
    items.map(/** 行の各部品を測る。@param row 行 @returns 中央の座標 */ row =>
      [...row.querySelectorAll('.palette-swatch, wa-button')].map(/** 中央を求める。@param control 部品 @returns 垂直位置 */ control => {
        const bounds = control.getBoundingClientRect();
        return bounds.y + bounds.height / 2;
      })));
  expect(positions[0]).toHaveLength(2);
  expect(positions[1]).toHaveLength(5);
  for (const [center, ...rest] of positions) for (const other of rest) expect(Math.abs(center - other)).toBeLessThanOrEqual(2);
}

test('三つのモードで共通パレットを開き現在のタブだけ編集する', /** モードごとのタブと実際の共有色を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, files } = await sampleWorkFiles(), blob = await createPackageZip(files), work = await WorkPackage.open(blob), document = (await work.loadRegion(region)).document;
  const facility = document.facilities.find(/** 間取りを持つ施設を選ぶ。@param item 施設 @returns 間取りがあるか */ item => !!item.floorplanId)!;
  await page.goto('/'); const chooser = page.waitForEvent('filechooser'); await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'work.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await expect(page.locator('.world-header').getByRole('button', { name: 'ワールドを閉じる' })).toHaveCount(0);
  await expect(page.locator('.world-header')).toHaveCSS('background-color', 'rgb(40, 44, 50)');
  await expect(page.locator('.world-toolbar')).toHaveCSS('background-color', 'rgb(40, 44, 50)');
  await expectPanelIcons(page, '.world-main .extension-panel-rail');
  await page.locator('.extension-panel-rail').getByRole('button', { name: 'カラーパレット' }).click();
  let dialog = page.locator('.palette-editor:visible'); await expect(dialog.getByRole('tab', { name: 'ワールド' })).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.getByRole('button', { name: /^(インポート|エクスポート)$/ })).toHaveCount(0);
  expect(await dialog.evaluate(/** モーダル表示か判定する。@param element パレット @returns モーダルか */ element => element.matches(':modal'))).toBe(false);
  const zoom = await page.locator('.world-zoom').locator('input').inputValue(); await page.locator('.world-toolbar').getByRole('button', { name: '拡大' }).click(); expect(await page.locator('.world-zoom').locator('input').inputValue()).not.toBe(zoom);
  await page.locator('.world-toolbar').getByRole('button', { name: '縮小' }).click();
  await dialog.getByRole('button', { name: '追加する' }).click(); await dialog.getByRole('textbox', { name: '名称' }).fill('ワールド色');
  await dialog.getByRole('button', { name: '確定' }).click();
  await expectPaletteRowAlignment(dialog.locator('.palette-row'));
  await dialog.getByRole('tab', { name: '地域', exact: true }).click(); await expect(dialog.getByRole('button', { name: '追加する' })).toBeDisabled(); await expect(dialog.locator('.palette-row')).toHaveCount(2);
  await expectPaletteRowAlignment(dialog.locator('.palette-row'));
  await dialog.getByRole('tab', { name: '間取り', exact: true }).click(); await expect(dialog.getByRole('button', { name: '追加する' })).toBeDisabled(); await expect(dialog.getByRole('button', { name: '確定' })).toBeDisabled();
  await expect(dialog.getByRole('status')).toHaveText('カラーパレットを反映しました。');
  await expect(dialog).toBeVisible();
  await clickWorld(page, 8, 12); await expect(page.getByRole('button', { name: '地域を編集' })).toBeEnabled(); await page.getByRole('button', { name: '地域を編集' }).click();
  await expect(page.locator('#map-tools .section h3')).toHaveText(['操作','地形','通行','設置物']); await expect(page.locator('#map-tools [data-action=comment-tool]')).toHaveAttribute('data-icon','message-circle');
  for (const [id,name,icon] of [['road','街道','road'], ['street','その他の道','road-curved']]) {
    const tool = page.locator('#map-tools [data-tool=' + id + ']');
    await expect(tool).toHaveAttribute('data-icon', icon);
    await expect(tool.locator('.tool-badge, .swatch')).toHaveCount(0);
    await expect(tool.getByRole('button')).toHaveAccessibleName(name);
    await tool.hover();
    const tooltip = page.getByRole('tooltip');
    await expect(tooltip.locator('strong')).toHaveText(name);
    await expect(tooltip.locator('.tool-tooltip-detail')).toHaveText('長押し / ↓');
    expect(await tooltip.locator('svg').innerHTML()).toBe(await tool.locator('svg').innerHTML());
  }
  await expect(page.locator('#map-tools [data-tool=earth] svg')).toHaveAttribute('stroke-width', '2');
  await expect(page.locator('#map-tools [data-tool=gravel] svg')).toHaveAttribute('stroke-width', '1');
  await expectNameTag(page, '#map-tools');
  await expectPanelIcons(page, '.workspace .extension-panel-rail');
  await expect(page.locator('.shell .toolbar')).toHaveCSS('background-color', 'rgb(40, 44, 50)');
  await expect(page.locator('.sidebar:has(#map-tools)')).toHaveCSS('background-color', 'rgb(40, 44, 50)');
  await expect(page.locator('#map-tools wa-button.active').first().getByRole('button')).toHaveCSS('background-color', 'rgb(53, 77, 61)');
  await expect(page.locator('#named-palette-panel').getByRole('button', { name: 'カラーパレットを表示' })).toHaveCount(0);
  dialog = page.locator('.palette-editor:visible');
  await expect(dialog.getByRole('tab', { name: '地域', exact: true })).toHaveAttribute('aria-selected', 'true'); await expect(dialog.getByRole('button', { name: '追加する' })).toBeEnabled();
  await expect(dialog.getByRole('button', { name: /^(インポート|エクスポート)$/ })).toHaveCount(0);
  await dialog.getByRole('tab', { name: 'ワールド' }).click(); await expect(dialog.locator('.palette-row').last().locator('.fixture-preset-name')).toHaveText('ワールド色'); await expect(dialog.getByRole('button', { name: '追加する' })).toBeDisabled(); await page.locator('.extension-panel-rail [data-panel=palette]').click();
  await selectFacility(page, facility); await enterFloorplan(page); await expect(page.locator('#plan-tools .section h3')).toHaveText(['操作','地形','通行','建築','床材','設置物']); await expect(page.locator('#plan-tools [data-action=comment-tool]')).toHaveAttribute('data-icon','message-circle'); await expectPanelIcons(page, '.workspace .extension-panel-rail'); await page.locator('.extension-panel-rail').getByRole('button', { name: 'カラーパレット' }).click(); dialog = page.locator('.palette-editor:visible');
  await expectNameTag(page, '#plan-tools');
  await expect(page.locator('.sidebar:has(#plan-tools)')).toHaveCSS('background-color', 'rgb(40, 44, 50)');
  await expect(page.locator('#plan-tools wa-button.active').first().getByRole('button')).toHaveCSS('background-color', 'rgb(53, 77, 61)');
  await expect(dialog.getByRole('tab', { name: '間取り', exact: true })).toHaveAttribute('aria-selected', 'true'); await expect(dialog.getByRole('button', { name: '追加する' })).toBeEnabled();
  await expect(dialog.getByRole('button', { name: /^(インポート|エクスポート)$/ })).toHaveCount(0);
  await expectPaletteRowAlignment(dialog.locator('.palette-row'));
  await dialog.getByRole('tab', { name: 'ワールド' }).click(); await expect(dialog.locator('.palette-row').last().locator('.fixture-preset-name')).toHaveText('ワールド色'); await expect(dialog.getByRole('button', { name: '追加する' })).toBeDisabled(); await page.locator('.extension-panel-rail [data-panel=palette]').click();
});

test('ワールドの共通テーマで選択・無効・フォーカスを区別し、見出しとEscapeで閉じる', /** 代表モーダルと拡張パネルのテーマおよび閉じる操作を狭いウィンドウで確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 720 });
  await beginWorld(page);
  const undo = page.locator('.world-header [data-world-command=undo]').getByRole('button');
  const normal = page.getByRole('button', { name: '計測', exact: true });
  const selected = page.getByRole('button', { name: '選択', exact: true });
  await expect(undo).toBeDisabled();
  await expect(page.locator('.world-header [data-world-command=undo]')).toHaveCSS('opacity', '0.5');
  await expect(selected).toHaveAttribute('aria-pressed', 'true');
  await expect(normal).toHaveAttribute('aria-pressed', 'false');
  const selectedColor = 'rgb(53, 77, 61)', normalColor = 'rgb(48, 53, 60)', focusColor = 'rgb(163, 195, 156)';
  await expect(selected).toHaveCSS('background-color', selectedColor);
  await expect(selected).toHaveCSS('box-shadow', 'none');
  await expect(normal).toHaveCSS('background-color', normalColor);
  await expect(page.locator('.world-tools')).toHaveCSS('background-color', 'rgb(40, 44, 50)');
  await expect(page.locator('.world-info')).toHaveCSS('background-color', 'rgb(40, 44, 50)');

  const rename = page.locator('.world-name').getByRole('button');
  await rename.click();
  const modal = page.getByRole('dialog', { name: '作品名を変更' });
  const modalClose = modal.locator('.dialog-actions').getByRole('button', { name: 'キャンセル', exact: true });
  await expect(modal.getByRole('button', { name: '閉じる' })).toHaveCount(0);
  const input = modal.getByLabel('作品名');
  await expect(input).toBeFocused();
  await expect(modal.locator('wa-input [part~=input-wrapper]')).toHaveCSS('outline-color', focusColor);
  await expect(modalClose).toBeInViewport();
  const primary = modal.getByRole('button', { name: '確定' });
  await expect(modal.locator('wa-button.themed-primary')).toBeVisible();
  await expect(primary).toHaveCSS('background-color', 'rgb(70, 107, 80)');
  await page.keyboard.press('Tab');
  await expect(modalClose).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(primary).toBeFocused();
  await expect(primary).toHaveCSS('outline-color', focusColor);
  await input.fill('仮の作品名');
  await modalClose.click();
  const warning = page.locator('dialog:modal').filter({ hasText: '未確定の編集を破棄しますか？' });
  await warning.getByRole('button', { name: 'キャンセル' }).click();
  await expect(input).toHaveValue('仮の作品名');
  await page.keyboard.press('Escape');
  await warning.getByRole('button', { name: '破棄' }).click();
  await expect(modal).toBeHidden();
  await expect(rename).toBeFocused();
  await rename.press('Enter');
  await input.fill('確定した作品名');
  await input.press('Enter');
  await expect(rename).toHaveAccessibleName('確定した作品名');
  await expect(rename).toBeFocused();
  await expect(undo).toBeEnabled();

  const toggle = page.getByRole('button', { name: 'カラーパレット', exact: true });
  await toggle.click();
  await page.mouse.move(350, 120);
  await expect(toggle).toHaveCSS('background-color', selectedColor);
  const palette = page.locator('.palette-editor:visible');
  const apply = palette.getByRole('button', { name: '確定', exact: true });
  const reset = palette.getByRole('button', { name: 'キャンセル', exact: true });
  await expect(palette.getByRole('button', { name: '閉じる', exact: true })).toHaveCount(0);
  await expect(apply).toBeDisabled();
  await expect(reset).toBeHidden();
  await expect(palette.locator('wa-button[data-palette-add]')).toBeVisible();
  await expect(palette.getByRole('button', { name: '追加する' })).toHaveCSS('background-color', normalColor);
  await expect(palette.getByRole('tab', { name: 'ワールド' })).toHaveCSS('background-color', selectedColor);
  await palette.getByRole('button', { name: '追加する' }).click();
  const name = palette.getByRole('textbox', { name: '名称' });
  await name.fill('仮の色');
  await expect(apply).toBeEnabled();
  await name.press('Escape');
  await expect(name).toHaveValue('仮の色');
  await reset.click();
  await expect(palette).toBeVisible();
  await expect(apply).toBeDisabled();
  await expect(reset).toBeHidden();
  await expect(palette.locator('.palette-row')).toHaveCount(1);
  await toggle.click();
  await expect(palette).toBeHidden();
  await expect(toggle).toBeFocused();

  const fixtureToggle = page.getByRole('button', { name: '建具設定', exact: true });
  await fixtureToggle.press('Enter');
  await expect(fixtureToggle).toHaveCSS('background-color', selectedColor);
  const fixture = page.getByRole('dialog', { name: '建具設定' });
  const fixtureTab = fixture.getByRole('tab', { name: '戸' });
  await expect(fixtureTab).toHaveCSS('background-color', selectedColor);
  await fixtureTab.press('Tab');
  await page.keyboard.press('Tab');
  const fixtureRow = fixture.locator('.fixture-preset-name[aria-pressed=true]').getByRole('button');
  await expect(fixtureRow).toBeFocused();
  await expect(fixtureRow).toHaveCSS('background-color', selectedColor);
  await expect(fixtureRow).toHaveCSS('box-shadow', 'none');
  await expect(fixtureRow).toHaveCSS('border-color', 'rgb(144, 174, 148)');
  await expect(fixtureRow).toHaveCSS('outline-color', focusColor);
  await expect(fixture.locator('wa-button.themed-primary').getByRole('button', { name: '確定', exact: true })).toBeVisible();
  await toggle.press('Enter');
  await palette.getByRole('button', { name: '追加する' }).click();
  await name.fill('確定した色');
  await name.press('Enter');
  await expect(palette.getByRole('status')).toHaveText('カラーパレットを反映しました。');
  await expect(apply).toBeDisabled();
  await expect(reset).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(palette).toBeVisible();
  await toggle.click();
  await expect(palette).toBeHidden();
  await expect(toggle).toBeFocused();
});

test('ワールドの共通アイコンパレットと描画域右上のブラシ操作', /** 選択ツールと表示位置の関係を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  const panel = page.locator('.world-brush-controls'), tools = page.locator('.world-tools');
  await expect(tools.getByRole('button', { name: '石垣', exact: true })).toHaveCount(0);
  await expect(panel).toBeHidden();
  for (const button of await tools.locator('[data-world-tool]').all()) { await expect(button).toHaveClass(/icon-tool/); await expect(button.locator('svg')).toHaveCount(1); }
  await tools.getByRole('button', { name: '森林', exact: true }).hover(); await expect(page.getByRole('tooltip')).toContainText('森林');
  await tools.getByRole('button', { name: '森林', exact: true }).click(); await expect(panel).toBeVisible();
  await expect(panel.locator('.world-active-tool')).toHaveText('森林 · フリー'); await expect(panel.getByRole('group', { name: '消去対象' })).toBeHidden();
  await panel.getByRole('slider', { name: 'ブラシサイズ' }).fill('3'); await expect(panel.locator('.world-brush-info')).toHaveText('3 × 3セル（6 km × 6 km）');
  const area = (await page.locator('.world-map-area').boundingBox())!, box = (await panel.boundingBox())!;
  expect(area.x + area.width - box.x - box.width).toBeCloseTo(22, 0);
  expect(box.y - area.y).toBeCloseTo(CANVAS_METRICS.rulerPx + 12, 0);
  await tools.getByRole('button', { name: '消しゴム', exact: true }).click(); await expect(panel.getByRole('group', { name: '消去対象' })).toBeVisible();
  for (const name of ['選択', '名称範囲', '計測']) { await tools.getByRole('button', { name, exact: true }).click(); await expect(panel).toBeHidden(); }
  await page.setViewportSize({ width: 1000, height: 720 }); await tools.getByRole('button', { name: '水域', exact: true }).click(); await expect(panel).toBeVisible();
  const narrowArea = (await page.locator('.world-map-area').boundingBox())!, narrowPanel = (await panel.boundingBox())!;
  expect(narrowArea.x + narrowArea.width - narrowPanel.x - narrowPanel.width).toBeCloseTo(22, 0);
  expect(narrowPanel.y - narrowArea.y).toBeCloseTo(CANVAS_METRICS.rulerPx + 12, 0);
});

/** 名称範囲のタグが設置物グループにあることを確認する。@param page 画面 @param selector パレットのセレクター @returns 完了 */
async function expectNameTag(page: Page, selector: string): Promise<void> {
  const tools = page.locator(selector);
  const placement = tools.locator('.section').filter({ has: page.getByRole('heading', { name: '設置物', exact: true }) });
  const tag = placement.locator('[data-icon=tag]');
  await expect(tag.locator('svg')).toBeVisible();
  await expect(tag.getByRole('button')).toHaveAccessibleName('名称範囲');
  for (const name of ['四角形で範囲選択', 'ブラシで範囲選択', '範囲に名称を設定', '範囲選択をクリア']) {
    await expect(tools.getByRole('button', { name, exact: true })).toHaveCount(0);
  }
}

test('ワールドのパレットは共通グループ順と指定アイコンを表示する', /** グループ順とコメントを確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  await expect(page.locator('.world-tools .section h3')).toHaveText(['操作','地形','通行','設置物']);
  await expectNameTag(page, '.world-tools');
  await expect(page.locator('.world-tools [data-world-tool=comment]')).toHaveAttribute('data-icon', 'message-circle'); await expect(page.locator('.world-tools [data-world-tool=comment] svg')).toBeVisible();
  await expect(page.locator('.world-tools [data-world-tool=stone]')).toHaveCount(0);
  await expect(page.locator('.world-tools [data-world-tool=set-route]')).toHaveAttribute('data-icon','arrow-fork');
  await expect(page.locator('.world-tools [data-world-tool=route]')).toBeEnabled();
  for (const name of ['街道', 'その他の道', 'トンネル', '線路', '線路の再接続']) await expect(page.locator('.world-tools').getByRole('button', { name, exact: true })).toHaveCount(0);
});

test('拡張パネルを右端で開閉し、未確定の編集は切替・閉じる操作で確認する', /** 配置と排他的な状態、3種類の入力の破棄と取消を確認する。@param fixtures ブラウザ画面 @returns 完了 */ async ({ page }) => {
  await beginWorld(page);
  const rail = page.locator('.extension-panel-rail'), panel = page.locator('.extension-panel');
  const palette = rail.getByRole('button', { name: 'カラーパレット', exact: true });
  const fixtures = rail.getByRole('button', { name: '建具設定', exact: true });
  const scenario = rail.getByRole('button', { name: 'シナリオ構成', exact: true });
  const comments = rail.getByRole('button', { name: 'コメント一覧', exact: true });
  const warning = page.locator('dialog:modal').filter({ hasText: '未確定の編集を破棄しますか？' });
  const canvas = page.locator('.world-map-area'), inspector = page.locator('.world-info');
  const width = (await canvas.boundingBox())!.width, right = (await inspector.boundingBox())!.width;
  const normalColor = await palette.evaluate(/** 通常の背景色を取得する。@param button ボタン @returns 背景色 */ button => getComputedStyle(button).backgroundColor);

  await expect(rail.getByRole('button')).toHaveCount(7);
  for (const [index, button] of [palette, rail.getByRole('button',{name:'下書き画像'}), rail.getByRole('button',{name:'移動手段設定'}), fixtures, rail.getByRole('button', {name:'光源プリセット'}), scenario, comments].entries()) {
    expect((await button.boundingBox())!.y).toBeGreaterThanOrEqual((await palette.boundingBox())!.y + index * 36);
    await expect(button).toHaveAttribute('aria-pressed', 'false');
  }
  await palette.click();
  await expect(panel.getByRole('heading', { name: 'カラーパレット', exact: true })).toHaveCSS('margin-bottom', '16px');
  await expect(palette).toHaveAttribute('aria-pressed', 'true');
  await expect(palette).not.toHaveCSS('background-color', normalColor);
  const bounds = (await panel.boundingBox())!, inspectorBox = (await inspector.boundingBox())!;
  expect(inspectorBox.width).toBe(right);
  expect(bounds.x).toBe(inspectorBox.x + right);
  expect(bounds.x + bounds.width).toBe((await rail.boundingBox())!.x);
  expect((await canvas.boundingBox())!.width + bounds.width).toBeCloseTo(width);

  await panel.getByRole('button', { name: '追加する' }).click();
  const name = panel.getByRole('textbox', { name: '名称' });
  await name.fill('仮の色');
  await expect(panel.getByRole('tab', { name: '地域', exact: true })).toBeDisabled();
  await fixtures.click();
  await warning.getByRole('button', { name: 'キャンセル' }).click();
  await expect(palette).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.getByRole('tab', { name: 'ワールド', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(name).toHaveValue('仮の色');
  await fixtures.click();
  await warning.getByRole('button', { name: '破棄' }).click();
  await expect(fixtures).toHaveAttribute('aria-pressed', 'true');
  await expect(palette).toHaveAttribute('aria-pressed', 'false');
  await expect(rail.locator('wa-button[aria-pressed=true]')).toHaveCount(1);
  await expect(panel.getByRole('heading', { name: '建具設定', exact: true })).toHaveCSS('margin-bottom', '16px');

  await panel.getByRole('button', { name: '追加する' }).click();
  const presetName = panel.getByRole('textbox', { name: 'プリセット名' });
  await presetName.fill('仮の建具');
  await fixtures.click();
  await warning.getByRole('button', { name: 'キャンセル' }).click();
  await expect(presetName).toHaveValue('仮の建具');
  await fixtures.click();
  await warning.getByRole('button', { name: '破棄' }).click();
  await expect(panel).toBeHidden();
  expect((await canvas.boundingBox())!.width).toBe(width);

  await scenario.click();
  await expect(panel.getByRole('heading', { name: 'シナリオ構成', exact: true })).toHaveCSS('margin-bottom', '16px');
  const layer = panel.getByLabel('第1層の名称');
  await layer.fill('仮の層');
  await scenario.click();
  await warning.getByRole('button', { name: 'キャンセル' }).click();
  await expect(layer).toHaveValue('仮の層');
  await comments.click();
  await warning.getByRole('button', { name: '破棄' }).click();
  await expect(panel.getByText('コメントはありません。')).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'コメント一覧', exact: true })).toHaveCSS('margin-bottom', '16px');
  await expect(comments).toHaveAttribute('aria-pressed', 'true');
  await scenario.click();
  await expect(layer).toHaveValue('');
  await palette.click();
  await expect(panel.locator('.palette-row')).toHaveCount(1);
  await palette.click();
  await expect(panel).toBeHidden();
});

for (const [id, name] of [
  ['palette', 'カラーパレット'], ['draft-images','下書き画像'], ['travel-modes','移動手段設定'], ['fixture-presets', '建具設定'], ['light-presets', '光源プリセット'], ['scenario-settings', 'シナリオ構成'], ['comments-list', 'コメント一覧'],
] as const) {
  test(`編集で${name}を展開したまま図面を往復する`, /** ワールドと地域・間取りの往復で同じパネルが開いているか確認する。@param fixtures ブラウザ画面 @returns 完了 */ async ({ page }) => {
    const { files } = await sampleWorkFiles();
    const blob = await createPackageZip(files);
    await page.goto('/');
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#empty-map').getByRole('button', { name: '作品を開く', exact: true }).click();
    await (await chooser).setFiles({ name: 'panels.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
    const button = page.locator(`.extension-panel-rail [data-panel="${id}"]`);
    const panel = page.locator('.extension-panel');
    /** パネルの種類と表示先を確認する。@param workspace 現在のレイアウト @param mode パレットのタブ名 @returns 完了 */
    async function expectPanel(workspace: string, mode: string): Promise<void> {
      await expect(page.locator(`${workspace} > .extension-panel`)).toBeVisible();
      await expect(panel.getByRole('heading', { name, exact: true })).toBeVisible();
      if (id === 'palette') await expect(panel.getByRole('tab', { name: mode, exact: true })).toHaveAttribute('aria-selected', 'true');
      if (['palette', 'draft-images', 'travel-modes','fixture-presets', 'light-presets'].includes(id)) {
        const list = panel.locator('.palette-list, .fixture-preset-list');
        const add = list.locator('+ wa-button');
        await expect(add.getByRole('button', { name: '追加する', exact: true })).toBeVisible();
        const listBox = (await list.boundingBox())!, addBox = (await add.boundingBox())!;
        expect(Math.abs(addBox.y - listBox.y - listBox.height)).toBeLessThanOrEqual(1);
      }
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.extension-panel-rail wa-button[aria-pressed=true]')).toHaveCount(1);
    }
    await clickWorld(page, 8, 12);
    const openRegion = page.getByRole('button', { name: '地域を編集', exact: true });
    await expect(openRegion).toBeEnabled();
    await button.click();
    await expectPanel('.world-main', 'ワールド');

    if (id === 'scenario-settings') {
      const layer = panel.getByLabel('第1層の名称');
      const original = await layer.inputValue();
      await layer.fill('未確定の層');
      const warning = page.locator('dialog:modal').filter({ hasText: '未確定の編集を破棄しますか？' });
      await openRegion.click();
      await warning.getByRole('button', { name: 'キャンセル' }).click();
      await expectPanel('.world-main', 'ワールド');
      await expect(layer).toHaveValue('未確定の層');
      await openRegion.click();
      await warning.getByRole('button', { name: '破棄' }).click();
      await expectPanel('.workspace', '地域');
      await expect(layer).toHaveValue(original);
    } else {
      await openRegion.click();
      await expectPanel('.workspace', '地域');
    }

    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2.5, y: 2.5 }) });
    await page.getByRole('button', { name: '間取りを編集', exact: true }).click();
    await expect(page.locator('#plan-tools')).toBeVisible();
    await expectPanel('.workspace', '間取り');

    await page.locator('[data-action=map-back]').click();
    await expect(page.locator('#map-tools')).toBeVisible();
    await expectPanel('.workspace', '地域');
    await page.locator('[data-action=world-back]').click();
    await expectPanel('.world-main', 'ワールド');
    await button.click();
    await expect(panel).toBeHidden();
  });
}
