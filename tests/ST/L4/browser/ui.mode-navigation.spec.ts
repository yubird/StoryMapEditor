/**
 * @file モードの切替時に表示位置や未保存の編集を保ち、ブラウザの履歴と入力先を切り替える動作を確認する。
 * @see [モード一覧](../../../../docs/specs/L4/ui.modes.md)
 * @see [作品内の履歴操作](../../../../docs/specs/L5/editor.work-history.md)
 */
import { singleFloorplanFixture } from '../../../helpers/package.ts';
import { selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { refreshPlanEntrances } from '../../../../src/features/floorplan/entrances.ts';
import { rectangle } from '../../../../src/utils/grid.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';

/** スクロール位置を取得する。@param page 画面 @returns 位置 */
async function scroll(page: Page): Promise<{ left: number; top: number }> { return page.locator('#stage').evaluate(read); }
/** ステージの位置を読む。@param stage ステージ @returns 位置 */
function read(stage: HTMLElement): { left: number; top: number } { return { left: stage.scrollLeft, top: stage.scrollTop }; }
/** 地域で任意の位置へスクロールする。@param stage ステージ @returns なし */
function pan(stage: HTMLElement): void { stage.scrollTo(850, 900); }
/** 倍率欄の数値が末尾まで表示できる幅を確認する。@param input 倍率入力 @returns 完了 */
async function expectZoomTextFits(input: import('@playwright/test').Locator): Promise<void> {
  const widths = await input.evaluate(/** 数値の実際の文字幅と入力欄の描画幅を測る。@param node 倍率入力 @returns 文字幅と描画幅 */ node => {
    const field = node as HTMLInputElement, style = getComputedStyle(field), text = document.createElement('span');
    text.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
    text.style.font = style.font;
    text.style.fontVariantNumeric = style.fontVariantNumeric;
    text.textContent = field.value;
    document.body.append(text);
    const required = text.getBoundingClientRect().width;
    text.remove();
    // Chromium の版によって数値欄の clientWidth に余白を含むかが異なる。
    const available = field.getBoundingClientRect().width
      - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth)
      - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return { required, available, overflow: field.scrollWidth - field.clientWidth };
  });
  expect(widths.available).toBeGreaterThanOrEqual(widths.required);
  expect(widths.overflow).toBe(0);
}
/** 主入口が表示中心へ来ることを検証する。@param page 画面 @param entrance 主入口 @returns 完了 */
async function centered(page: Page, entrance: { x: number | null; y: number | null }): Promise<void> {
  const actual = await scroll(page), size = await page.locator('#stage').boundingBox();
  expect(Math.abs(VIEW_MARGIN + 32 + entrance.x! * 32 - actual.left - size!.width / 2)).toBeLessThanOrEqual(1);
  expect(Math.abs(VIEW_MARGIN + 32 + entrance.y! * 32 - actual.top - size!.height / 2)).toBeLessThanOrEqual(1);
}
/** 主入口へ移動し、間取りで表示を変えても地域の位置と倍率を復元する。@param fixture 画面 @returns 完了 */
async function roundtrip({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(128, 128), facility = addFacility(doc, 20, 20), plan = createFloorplan(doc, facility, false);
  facility.name = '長船屋'; facility.floorplan = plan; plan.cols = 128; plan.rows = 128;
  plan.site = rectangle({ x: 280, y: 280 }, { x: 399, y: 399 }); refreshPlanEntrances(plan);
  const entrance = plan.entrances[0]; expect(entrance.number).toBe(1); expect(entrance.x).not.toBeNull();
  await page.goto('/'); await expect(page).toHaveTitle('StoryMapEditor'); await page.locator('#file').setInputFiles({ name: 'viewport.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page);
  await expect(page).toHaveTitle(`StoryMapEditor - ${doc.name}`);
  await expect(page.locator('#map-info dt')).toHaveText(['セル', '基準セル', '広さ']);
  await page.getByRole('button', { name: '拡大', exact: true }).click(); await page.locator('#stage').evaluate(pan); const original = await scroll(page); await expect(page.locator('#zoom').locator('input')).toHaveValue('125');
  for (let i = 0; i < 2; i++) {
    await page.locator('#map-tools').getByRole('button',{name:'ルート探索',exact:true}).click();
    const x = VIEW_MARGIN + 32 + 20.5 * 40 - original.left, y = VIEW_MARGIN + 32 + 20.5 * 40 - original.top;
    await page.locator('#map-canvas').click({ button: 'right', position: { x, y } }); await page.locator('#context').getByRole('button', { name: '間取りを編集', exact: true }).click();
    await expect(page).toHaveTitle('StoryMapEditor - 長船屋');
    await expect(page.locator('.level-breadcrumb')).toHaveText('1階');
    await expect(page.locator('.level-breadcrumb [slot=trigger]')).toHaveCount(0);
    await expect(page.locator('#map-name')).toContainText('1階'); await expect(page.locator('#zoom').locator('input')).toHaveValue('100'); await centered(page, entrance);
    await page.getByRole('button', { name: '縮小', exact: true }).click(); await page.locator('#stage').evaluate(pan);
    await page.locator('[data-action=map-back]').click(); await expect(page.locator('#zoom').locator('input')).toHaveValue('125'); expect(await scroll(page)).toEqual(original);
    await expect(page.locator('#map-tools [data-tool=select]')).toHaveAttribute('aria-pressed','true');
  }
  await page.locator('#map-name [data-action=rename]').click();
  await expect(page.getByRole('dialog', { name: '地域名を変更' }).getByLabel('名前')).toHaveValue(doc.name);
  await page.getByRole('dialog', { name: '地域名を変更' }).getByRole('button', { name: 'キャンセル', exact: true }).click();
  expect(await scroll(page)).toEqual(original);
}
test('間取りは主入口を表示し、地域へ戻るたびに元のズームとスクロールを復元する', roundtrip);

test('間取りのパンくずで施設名を変更し、未保存のまま地域へ戻る', /** 間取り内から改名しても上位へ移動できることを確認する。@param page ブラウザー画面 @returns 完了 */ async ({ page }) => {
  const doc = createDocument(64, 64), facility = addFacility(doc, 4, 4);
  facility.name = '旧施設名'; facility.floorplan = createFloorplan(doc, facility, false);
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'breadcrumb.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) });
  const worldZoom = page.locator('.world-zoom');
  await expect(worldZoom.locator('[slot=end]')).toHaveText('%');
  await worldZoom.getByRole('spinbutton', { name: 'ズーム倍率' }).fill('125.5');
  await worldZoom.getByRole('spinbutton').press('Enter');
  await page.getByRole('button', { name: '縮小', exact: true }).click();
  await expect(worldZoom.getByRole('spinbutton')).toHaveValue('100.4');
  const ratio = worldZoom.getByRole('spinbutton');
  await ratio.hover();
  await page.mouse.wheel(0, -100);
  await expect(ratio).toHaveValue('100.4');
  await ratio.focus();
  await page.mouse.wheel(0, -100);
  await expect(ratio).toHaveValue('125.5');
  await page.mouse.wheel(0, 100);
  await expect(ratio).toHaveValue('100.4');
  await expectZoomTextFits(worldZoom.getByRole('spinbutton'));
  await enterRegionFromWorld(page);
  await expectZoomTextFits(page.locator('#zoom').getByRole('spinbutton'));
  await selectFacility(page, facility, doc.division);
  await enterFloorplan(page);
  const crumbs = page.locator('#map-name'), rename = crumbs.locator('[data-action=rename]');
  await expect(crumbs.locator('wa-breadcrumb-item')).toHaveCount(4);
  await expect(crumbs.locator('wa-breadcrumb-item').last().locator('[part=separator]')).toBeHidden();
  await expect(crumbs.locator('wa-breadcrumb-item .breadcrumb-divider:visible')).toHaveCount(3);
  const gaps = await crumbs.locator('wa-breadcrumb-item .breadcrumb-divider:visible').evaluateAll(
    /** 区切り記号から隣接するボタンや階名の外縁までを測る。@param dividers 表示中の区切り記号 @returns 各区切りの左右の余白 */ dividers => dividers.map(
      /** ひとつの区切り記号の左右を測る。@param divider 区切り記号 @returns 左右の余白 */ divider => {
        const item = divider.parentElement!, bounds = divider.getBoundingClientRect();
        const left = item.querySelector('[slot=start], [slot=trigger]')!.getBoundingClientRect();
        const right = item.nextElementSibling!.querySelector('[slot=start], [slot=trigger]')!.getBoundingClientRect();
        return [bounds.left - left.right, right.left - bounds.right];
      }
    )
  );
  expect(gaps).toEqual([[8, 8], [8, 8], [8, 8]]);
  await rename.click();
  const dialog = page.getByRole('dialog', { name: '間取りの名称を変更' });
  await expect(dialog.getByLabel('名前')).toHaveValue('旧施設名');
  await dialog.getByLabel('名前').fill('改名した施設');
  await dialog.getByRole('button', { name: '確定' }).click();
  await expect(rename).toHaveText('改名した施設');
  await expect(page).toHaveTitle('StoryMapEditor - 改名した施設');
  await expect(crumbs.locator('wa-breadcrumb-item')).toHaveCount(4);
  await page.locator('#undo').click();
  await expect(rename).toHaveText('旧施設名');
  await page.locator('#redo').click();
  await expect(rename).toHaveText('改名した施設');
  const zoom = page.locator('#zoom').getByRole('spinbutton');
  await zoom.fill('16.4'); await zoom.press('Enter');
  await expect(zoom).toHaveValue('16.4');
  await expectZoomTextFits(zoom);
  await page.getByRole('button', { name: '拡大', exact: true }).click();
  await expect(zoom).toHaveValue('20.5');
  await expectZoomTextFits(zoom);
  await zoom.fill('92.8');
  await zoom.press('Enter');
  await page.getByRole('button', { name: '拡大', exact: true }).click();
  await expect(page.locator('#zoom').getByRole('spinbutton')).toHaveValue('116');
  await crumbs.locator('[data-action=map-back]').click();
  await expect(page.locator('#map-tools')).toBeVisible();
  await selectFacility(page, facility, doc.division);
  await expect(page.locator('#selection-info')).toContainText('改名した施設');
});

/** モードへ入るたびに履歴が区切られ、非表示の編集へ戻れないことを確認する。@param fixture 画面 @returns 完了 */
async function historyBoundary({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(64, 64), facility = addFacility(doc, 4, 4);
  facility.id = 'boundary'; facility.floorplan = createFloorplan(doc, facility, false); facility.floorplan.entrances = [];
  facility.floorplan.site = rectangle({ x: 0, y: 0 }, { x: 63, y: 63 });
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'boundary.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) });
  await enterRegionFromWorld(page);
  await page.getByRole('button', { name: '土', exact: true }).click();
  await page.locator('#map-canvas').click({ position: { x: 100, y: 100 } });
  await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
  await selectFacility(page, facility, doc.division);
  await page.locator('#selection-actions').getByRole('button', { name: '間取りを編集', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('履歴は破棄されます');
  await page.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(page.locator('#undo').getByRole('button')).toBeEnabled(); await expect(page.locator('#map-name')).not.toContainText('1階');
  await page.locator('#selection-actions').getByRole('button', { name: '間取りを編集', exact: true }).click();
  await page.getByRole('button', { name: '履歴を破棄して切り替える', exact: true }).click();
  await expect(page.locator('#undo').getByRole('button')).toBeDisabled(); await expect(page.locator('#redo').getByRole('button')).toBeDisabled();
  await page.getByRole('button', { name: '壁', exact: true }).click();
  const canvas = await page.locator('#map-canvas').boundingBox();
  await page.mouse.move(canvas!.x + 100, canvas!.y + 100); await page.mouse.down();
  await page.mouse.move(canvas!.x + 200, canvas!.y + 100); await page.mouse.up();
  await expect(page.locator('#undo').getByRole('button')).toBeEnabled(); await page.locator('#undo').click();
  await expect(page.locator('#undo').getByRole('button')).toBeDisabled(); await expect(page.locator('#redo').getByRole('button')).toBeEnabled();
  // キーボードから追加でUndoしても地域の履歴には届かない。
  await page.keyboard.press('ControlOrMeta+z'); await expect(page.locator('#redo').getByRole('button')).toBeEnabled();
  // 未保存変更が残る状態で、保存を要求しない復帰と履歴境界を確認する。
  await page.locator('#redo').click(); await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
  await page.locator('[data-action=map-back]').click();
  await expect(page.locator('#map-tools')).toBeVisible();
  await expect(page.locator('#undo').getByRole('button')).toBeDisabled(); await expect(page.locator('#redo').getByRole('button')).toBeDisabled();
  await page.getByRole('button', { name: '土', exact: true }).click();
  await page.locator('#map-canvas').click({ position: { x: 200, y: 100 } });
  await expect(page.locator('#undo').getByRole('button')).toBeEnabled(); await page.locator('#undo').click();
  await expect(page.locator('#undo').getByRole('button')).toBeDisabled(); await expect(page.locator('#redo').getByRole('button')).toBeEnabled();
  await selectFacility(page, facility, doc.division);
  await page.locator('#selection-actions').getByRole('button', { name: '間取りを編集', exact: true }).click();
  await page.getByRole('button', { name: '履歴を破棄して切り替える', exact: true }).click();
  await expect(page.locator('#undo').getByRole('button')).toBeDisabled(); await expect(page.locator('#redo').getByRole('button')).toBeDisabled();
}
test('地域と間取りへ入った時点をUndo／Redoの境界にする', historyBoundary);

/** 各モードの右ペインで、通常幅と狭幅のラベル、値、操作の位置を検証する。@param fixture 画面 @returns 完了 */
async function stackedInspector({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(32, 32), facility = addFacility(doc, 4, 4);
  facility.name = '釜屋（牛のせ飯）';
  facility.floorplan = createFloorplan(doc, facility, false);
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'inspector.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) });
  await expectStackedInspector(page, '.world-info', 'ワールドサイズ');
  await expect(page.locator('.world-selection')).toHaveText('選択されていません');
  await enterRegionFromWorld(page);
  await expect(page.locator('#selection-info')).toHaveText('選択されていません');
  await selectFacility(page, facility, doc.division);
  await expect(page.locator('#selection-info')).toContainText(facility.name);
  await expectStackedInspector(page, '.inspector', '地域サイズ');
  await enterFloorplan(page);
  await expectStackedInspector(page, '.inspector', '間取りサイズ');
}

/** 見出しの区切り線、値の字下げ、ボタンの縦並びを確認する。@param page 画面 @param selector ペイン @param title サイズブロック名 @returns 完了 */
async function expectStackedInspector(page: Page, selector: string, title: string): Promise<void> {
  const pane = page.locator(selector);
  const heading = pane.getByRole('heading', { name: title, exact: true });
  await expect(heading).toBeVisible();
  for (const width of [700, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(pane.locator('.inspector-details dd').nth(4)).not.toBeEmpty();
    const fields = pane.locator('.inspector-details > div:not([hidden])');
    const positions = await pane.evaluate(
      /** 再描画で項目が差し替わる前に取得と測定を一緒に行う。@param panel ペイン @returns 項目名と値の位置 */ panel => Array.from(panel.querySelectorAll('.inspector-details > div:not([hidden])'),
        /** 1項目の位置を読む。@param item 表示項目 @returns 項目名と値の位置 */ item => ({
          label: item.querySelector('dt')!.getBoundingClientRect().toJSON(),
          value: item.querySelector('dd')!.getBoundingClientRect().toJSON()
        })
      )
    );
    expect(positions.length).toBeGreaterThanOrEqual(5);
    for (const { label, value } of positions) {
      expect(value.y).toBeGreaterThanOrEqual(label.y + label.height - 0.5);
      expect(value.x).toBeGreaterThan(label.x);
      expect(value.width).toBeGreaterThan(label.width * 0.85);
    }
    await expect(fields.first().locator('dt')).toHaveCSS('font-size', '13px');
    await expect(heading).toHaveCSS('font-size', '13px');
    await expect(fields.nth(1)).toHaveCSS('border-top-width', '0px');
    await expect(heading.locator('..')).toHaveCSS('border-left-width', '0px');
    const dividerWidths = await heading.evaluate(
      /** 見出しの左右にある区切り線の太さを読む。@param element 見出し @returns 左右の線幅 */ element => [
        getComputedStyle(element, '::before').borderTopWidth,
        getComputedStyle(element, '::after').borderTopWidth
      ]
    );
    expect(dividerWidths).toEqual(['1px', '1px']);
    await expect(pane.getByRole('button', { name: '北の向きを選択', exact: true })).toBeVisible();
    const actions = pane.locator('.inspector-edit button:visible');
    if (title === '地域サイズ') await expect(actions.nth(1)).toBeVisible();
    if (await actions.count() > 1) {
      const first = (await actions.nth(0).boundingBox())!;
      const second = (await actions.nth(1).boundingBox())!;
      expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
    }
  }
}

test('右ペインの項目名と値を3モードで縦に揃える', stackedInspector);

test('各図面で待機中のツールをEscapeで解除し、キー入力を図面に戻す', /** ツール表示と次のEnterの入力先を確認する。@param page 画面 @returns 完了 */ async ({ page }) => {
  const { region, facility } = singleFloorplanFixture();
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'tools.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(region)) });
  for (const mode of ['world', 'region', 'floorplan']) {
    if (mode === 'region') await enterRegionFromWorld(page);
    if (mode === 'floorplan') { await selectFacility(page, facility); await enterFloorplan(page); }
    const palette = page.locator(mode === 'world' ? '.world-tools' : mode === 'region' ? '#map-tools' : '#plan-tools');
    const canvas = mode === 'world' ? page.getByLabel('ワールド表示キャンバス') : page.locator('#map-canvas');
    for (const name of ['名称範囲', '水域', '計測']) {
      const tool = palette.getByRole('button', { name, exact: true });
      await tool.click(); await expect(tool).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('Escape');
      await expect(canvas).toBeFocused();
      await expect(canvas).toHaveCSS('outline-style', 'none');
      await expect(page.getByRole('tooltip')).toBeHidden();
      await page.keyboard.press('Enter');
      await expect(palette.locator('.active')).toHaveCount(1);
      await expect(palette.getByRole('button', { name: '選択', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(tool).toHaveAttribute('aria-pressed', 'false');
    }
  }
});

test('地域からワールドを経て再入場すると探索・計測・ブラシを解除して選択に戻る', /** 選択ツール、右ペインと次の入力を確認する。@param fixture 画面 @returns 完了 */ async ({page})=>{
  const doc=createDocument(32,32);
  for(let x=0;x<=12;x++)doc.paint[`${x},4`]='road';
  await page.goto('/');
  await page.locator('#file').setInputFiles({name:'roundtrip.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
  await enterRegionFromWorld(page);
  const palette=page.locator('#map-tools'),info=page.locator('#selection-info'),canvas=page.locator('#map-canvas');
  for(const name of ['ルート探索','計測','水域']){
    await palette.getByRole('button',{name,exact:true}).click();
    if(name==='ルート探索'){
      await canvas.click({position:{x:36,y:68}});
      await canvas.click({position:{x:132,y:68}});
      await page.keyboard.press('Enter');
      await expect(info).toContainText('行程 24m');
    }
    await page.locator('[data-action=world-back]').click();
    await expect(page.locator('.world-tools [data-world-tool=select]')).toHaveAttribute('aria-pressed','true');
    await enterRegionFromWorld(page);
    await expect(palette.getByRole('button',{name:'選択',exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(palette.locator('.active')).toHaveCount(1);
    await expect(info).toHaveText('選択されていません');
    await expect(page.getByRole('button',{name:'ルート探索を解除'})).toHaveCount(0);
    await canvas.click({position:{x:36,y:68}});
    await expect(info).not.toContainText('到着点');
  }
  await page.locator('[data-action=world-back]').click();
  await page.locator('.world-tools [data-world-tool=route]').click();
  await page.getByLabel('ワールド表示キャンバス').click({button:'right',position:{x:72,y:72}});
  await page.locator('.world-context [data-world-command=open-region]').click();
  await page.locator('[data-action=world-back]').click();
  await expect(page.locator('.world-tools [data-world-tool=select]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.world-info').getByRole('button',{name:'ルート探索を解除'})).toHaveCount(0);
});
