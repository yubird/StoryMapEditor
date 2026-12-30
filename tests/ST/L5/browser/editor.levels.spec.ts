/**
 * @file 地下階の開放・撤去と階段や梯子の移動、各階の復元を確認する。
 * @see [階段・梯子の配置](../../../../docs/specs/L5/editor.connections.md)
 */
import { saved, readSavedModel, downloadWork, openSavedWork, openFixture } from '../../../helpers/editor-workspace.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { setSwitch } from '../../../helpers/switch.ts';
import { sortFixtureMasks } from '../../../helpers/package-codec.ts';
import { parseMapModel } from '../../../../src/features/persistence/map-reader.ts';
import { switchFloor, canvasPoint, enterFirstFloorplanAtOrigin } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { installConnection } from '../../../../src/features/floorplan/levels.ts';
import { key, point } from '../../../../src/utils/grid.ts';
import { floorAt } from '../../../../src/features/floorplan/floors.ts';
import { connectionCells } from '../../../../src/features/floorplan/levels.ts';
import type { Floorplan,LevelConnection } from '../../../../src/features/floorplan/model.ts';
import type { MapDocument } from '../../../../src/models/map.ts';

/** 現行配置の試験用梯子に親壁と接地床を用意して設置する。@param root 1階 @param c 梯子 @returns なし */
function installLadder(root:Floorplan,c:LevelConnection):void{
 const plan=floorAt(root,c.sourceLevel)!,n=root.division;
 c.parentWallId='mount-'+c.id;
 plan.walls.push({id:c.parentWallId,kind:'wall',start:point(4,c.origin.y*n,n),end:point(48,c.origin.y*n,n)});
 for(const at of connectionCells(c,n))plan.floors[at]??='wood';
 installConnection(root,c);
}
/** 地下接続を試す1階を作る。@param built 床を作るか @returns 文書 */
function documentWithPlan(built = true): MapDocument {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = [];
  for (let y = 4; y < 48; y++) for (let x = 4; x < 48; x++) { plan.site.push(key(x, y)); if (built) plan.floors[key(x, y)] = x < 24 ? 'wood' : 'tatami'; }
  for(const x of [5,7])plan.walls.push({id:`attachment-${x}`,kind:'wall',start:point(x*4,4,4),end:point(x*4,48,4)});
  return parseMapModel(JSON.stringify(doc));
}
/** 文書を読み込んで施設の間取りを開く。@param page 画面 @param doc 文書 @returns 完了 */
async function open(page: Page, doc: MapDocument): Promise<void> {
  await page.goto('/');
  await openFixture(page, doc, 'levels.smepkg');
  await enterFirstFloorplanAtOrigin(page, doc);
}
/** 基準セルをクリックする。@param page 画面 @param x 基準列 @param y 基準行 @returns 完了 */
async function clickCell(page: Page, x: number, y: number): Promise<void> { await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: x + .25, y: y + .25 }) }); }
/** 基準交点間をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page: Page, a: [number, number], b: [number, number]): Promise<void> { const box = (await page.locator('#map-canvas').boundingBox())!; await page.mouse.move(box.x + 32 + a[0] * 32, box.y + 32 + a[1] * 32); await page.mouse.down(); await page.mouse.move(box.x + 32 + b[0] * 32, box.y + 32 + b[1] * 32, { steps: 6 }); await page.mouse.up(); }
/** 消しゴムの対象を指定する。@param page 画面 @param target 対象 @returns 完了 */
async function erase(page: Page, target: string): Promise<void> { await page.getByRole('button', { name: '消しゴム', exact: true }).click(); for (const item of await page.locator('[data-erase-target]').all()) await setSwitch(item.getByRole('switch'), await item.getAttribute('data-erase-target') === target); }
/** 梯子・地下掘削・制限・保存・撤去・履歴を画面で確認する。@param fixture 画面 @returns 完了 */
async function workflow({ page }: { page: Page }): Promise<void> {
  const initial = documentWithPlan(); await open(page, initial); await expect(page.getByRole('button', { name: '地下1階', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '梯子', exact: true }).click(); await drag(page,[5,5],[6,5]);
  await expect(page.locator('#selection-actions')).toContainText('設置できます'); expect(await saved(page)).toEqual(initial);
  // 保存で設置プレビューが終了するため、確定する候補を作り直す。
  await drag(page,[5,5],[6,5]);
  await page.screenshot({ path: pngPath('floorplan-ladder-preview.png') });
  await page.getByRole('button', { name: '設置を確定' }).click(); const installed = await saved(page); const root = installed.facilities[0].floorplan!; expect(root.connections![0].direction).toBe('right'); expect(root.basement!.site).toHaveLength(16); expect(root.floors['20,20']).toBe('hole');
  const levels = page.locator('#floor-levels');
  await levels.getByRole('button', { name: '1階の階一覧' }).click();
  const basement = levels.getByRole('menuitem', { name: '地下1階', exact: true });
  await expect(basement).toBeVisible();
  const widths = await levels.evaluate(/** 階層メニューと開閉ボタンの幅を測る。@param dropdown 階層ドロップダウン @returns それぞれの幅 */ dropdown => ({
    menu: dropdown.shadowRoot!.querySelector<HTMLElement>('[part=menu]')!.offsetWidth,
    trigger: dropdown.querySelector<HTMLElement>('[slot=trigger]')!.offsetWidth,
  }));
  expect(widths.menu).toBeGreaterThan(widths.trigger);
  await basement.click(); await expect(levels.getByRole('menu')).toBeHidden();
  await expect(page.locator('#map-name')).toContainText('地下1階');
  const viewport = page.viewportSize()!;
  await page.setViewportSize({width:750,height:viewport.height});
  await expect(page.locator('#plan-tools [aria-haspopup=menu]:visible')).toHaveCount(9);
  for (const [tool, name, badge] of [['dig', '掘る', '掘'], ['fill', '埋める', '埋']]) {
    const button = page.locator(`#plan-tools [data-plan-tool=${tool}]`);
    await expect(button).toHaveAttribute('data-icon', 'shovel');
    await expect(button.locator('svg')).toBeVisible();
    await expect(button.locator('.tool-badge')).toHaveText(badge);
    await expect(button).toHaveAttribute('aria-haspopup','menu');
    const box = (await button.boundingBox())!, label = (await button.locator('.tool-badge').boundingBox())!;
    expect(label.x - box.x).toBeLessThanOrEqual(4);
    expect(label.x + label.width).toBeLessThanOrEqual(box.x + box.width - 9);
    await expect(button.getByRole('button')).toHaveAccessibleName(name);
  }
  await page.locator('#plan-tools').screenshot({path:pngPath('basement-tool-palette-narrow.png'),animations:'disabled'});
  await page.setViewportSize(viewport);
  for (const name of ['窓', '塀', '水域', '駅']) await expect(page.getByRole('button', { name, exact: true })).toBeHidden();
  await page.getByRole('button', { name: '掘る', exact: true }).click(); await expect(page.locator('#brush-controls')).toBeVisible(); await clickCell(page, 5, 6);
  await page.getByRole('button', { name: '石敷き', exact: true }).click(); await clickCell(page, 5, 6); let doc = await saved(page); expect(doc.facilities[0].floorplan!.basement!.floors['20,24']).toBe('stone');
  await erase(page, 'excavation'); await clickCell(page, 5, 6); await expect(page.locator('#toast')).toContainText('床'); expect(await saved(page)).toEqual(doc);
  await clickCell(page, 5, 5); await expect(page.locator('#toast')).toContainText('地下出口'); expect(await saved(page)).toEqual(doc);
  await page.getByRole('button', { name: '掘る', exact: true }).click(); await clickCell(page, 15, 5); expect(await saved(page)).toEqual(doc);
  await page.screenshot({ path: pngPath('floorplan-basement.png') });
  await page.getByRole('button', { name: '壁', exact: true }).click(); await drag(page, [5, 7], [6, 7]);
  await page.getByRole('button', { name: '戸', exact: true }).click(); await drag(page, [5.25, 7], [5.75, 7]); doc = await saved(page);
  expect(doc.facilities[0].floorplan!.basement!.walls).toHaveLength(1); expect(doc.facilities[0].floorplan!.basement!.fixtures).toHaveLength(1);
  await page.getByRole('button', { name: '埋める', exact: true }).click(); await clickCell(page, 5, 6); const filled = (await saved(page)).facilities[0].floorplan!.basement!;
  expect(filled.floors).toEqual({}); expect(filled.walls).toEqual([]); expect(filled.fixtures).toEqual([]); expect(filled.site).toHaveLength(16);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(doc);
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'PNG出力' }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); expect((await download).suggestedFilename()).toMatch(/^\d{4}-\d{2}-\d{2}_試験ワールド_新しい地域マップ_施設\.png$/);
  await switchFloor(page, '1階'); await page.getByRole('button', { name: '選択', exact: true }).click(); await clickCell(page, 5, 5); await page.locator('#selection-actions').getByRole('button', { name: /^(階段|梯子)を削除$/ }).click();
  await expect(page.getByRole('dialog')).toContainText('構造と掘った空間は残ります'); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click(); expect(await saved(page)).toEqual(doc);
  await page.locator('#selection-actions').getByRole('button', { name: /^(階段|梯子)を削除$/ }).click(); await page.getByRole('dialog').getByRole('button', { name: '接続を撤去' }).click();
  const savedWork = await downloadWork(page);
  let removed = await readSavedModel(savedWork); expect(removed.facilities[0].floorplan!.floors).toEqual(initial.facilities[0].floorplan!.floors); expect(removed.facilities[0].floorplan!.basement).toEqual(doc.facilities[0].floorplan!.basement);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(doc); await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect(await saved(page)).toEqual(removed);
  await page.goto('/');
  await openSavedWork(page, savedWork, 'levels.smepkg');
  await enterFirstFloorplanAtOrigin(page, removed);
  await switchFloor(page, '地下1階'); expect(await saved(page)).toEqual(removed);
}
/** 未建築・範囲外を拒否し、長押し種別と向きプレビューを検証する。@param fixture 画面 @returns 完了 */
async function placement({ page }: { page: Page }): Promise<void> {
  const blank = documentWithPlan(false); await open(page, blank); for (const name of ['梯子', '階段']) { const button = page.getByRole('button', { name, exact: true }); await expect(button).toBeVisible(); await expect(button).toBeDisabled(); } expect(await saved(page)).toEqual(blank);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 5, 5); await expect(page.getByRole('button', { name: '階段', exact: true })).toBeEnabled(); await expect(page.getByRole('button', { name: '梯子', exact: true })).toBeEnabled();
  await erase(page, 'floors'); await clickCell(page, 5, 5); await expect(page.getByRole('button', { name: '梯子', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await expect(page.getByRole('button', { name: '梯子', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); await expect(page.getByRole('button', { name: '階段', exact: true })).toBeDisabled();
  const initial = documentWithPlan(); await open(page, initial); const stairs = page.getByRole('button', { name: '階段', exact: true }); await stairs.click();
  await drag(page,[5,5],[7,5]); await page.screenshot({path:pngPath('floorplan-stairs-preview.png')});await page.getByRole('button',{name:'設置を確定'}).click();
  const doc=await saved(page),root=doc.facilities[0].floorplan!;expect(root.connections![0].stairKind).toBe('steep');expect(Object.values(root.floors).filter(isHole)).toHaveLength(32);
  await stairs.click();await drag(page,[11,5],[13,5]);await expect(page.getByRole('button',{name:'設置を確定'})).toBeDisabled();expect(await saved(page)).toEqual(doc);await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'設置を確定'})).toHaveCount(0);
  /** 穴のセルを数える。@param floor 床材 @returns 穴か */
  function isHole(floor: string | undefined): boolean { return floor === 'hole'; }
}
test('梯子から地下を解放・掘削と消去制約・保存・撤去・Undo／Redo', workflow);
test('未建築と範囲外の接続拒否・ドラッグで2m階段・キャンセル', placement);

/** 複数接続の一部を撤去し、消しゴムで維持して地下側の選択撤去を確認する。@param fixture 画面 @returns 完了 */
async function multipleConnections({ page }: { page: Page }): Promise<void> {
  await open(page, documentWithPlan()); await page.getByRole('button', { name: '梯子', exact: true }).click();
  await drag(page,[5,5],[6,5]); await page.getByRole('button', { name: '設置を確定' }).click();
  await drag(page,[7,5],[8,5]); await page.getByRole('button', { name: '設置を確定' }).click(); const both = await saved(page);
  await page.getByRole('button', { name: '選択', exact: true }).click(); await clickCell(page, 5, 5); await page.locator('#selection-actions').getByRole('button', { name: /^(階段|梯子)を削除$/ }).click();
  await expect(page.getByRole('dialog')).toContainText('構造が切り離されます');await page.getByRole('dialog').getByRole('button',{name:'接続を撤去',exact:true}).click(); const single = await saved(page); expect(single.facilities[0].floorplan!.connections).toHaveLength(1); expect(single.facilities[0].floorplan!.basement).toEqual(both.facilities[0].floorplan!.basement);
  await switchFloor(page, '地下1階'); await erase(page, 'connections');await expect(page.locator('[data-erase-target=connections]')).toHaveCount(0); await clickCell(page, 7, 5);await expect(page.getByRole('dialog')).toBeHidden();expect(await saved(page)).toEqual(single);await page.getByRole('button',{name:'選択',exact:true}).click();await clickCell(page,7,5);await page.locator('#selection-actions').getByRole('button',{name:/^(階段|梯子)を削除$/,exact:true}).click(); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click(); expect(await saved(page)).toEqual(single);
  await page.locator('#selection-actions').getByRole('button',{name:/^(階段|梯子)を削除$/,exact:true}).click(); await page.getByRole('dialog').getByRole('button', { name: '接続を撤去' }).click(); await expect(page.locator('#map-name')).toContainText('地下1階'); expect((await saved(page)).facilities[0].floorplan!.basement).toEqual(single.facilities[0].floorplan!.basement);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(single);
}
test('複数接続の一部撤去は地下を維持・消しゴム対象外・地下側選択撤去と取消', multipleConnections);

/** 全方向・両階・半幅・プレビューで開始三角形と終端の行き先を確認する。@param fixture 画面 @returns 完了 */
async function directionMarkers({ page }: { page: Page }): Promise<void> {
  await page.goto('/');
  const samples = await page.evaluate(
    /** 実際の描画関数で開始面を採色し、文字の位置と向きを取得する。@param なし @returns 描画別の結果 */
    async () => {
      const modulePath = '/src/features/floorplan/render.ts', { drawLevelConnections } = await import(modulePath), canvas = document.createElement('canvas'); canvas.width = 600; canvas.height = 600;
      const ctx = canvas.getContext('2d')!, results = [], original = ctx.fillText.bind(ctx);
      let label = { text: '', x: 0, y: 0, a: 0, b: 0 };
      /** 終端文字と回転を記録して描画する。@param text 文字 @param x 横位置 @param y 縦位置 @returns なし */
      ctx.fillText = function (text: string, x: number, y: number): void { const matrix = ctx.getTransform(); label = { text, x, y, a: matrix.a, b: matrix.b }; original(text, x, y); };
      for (const direction of ['top', 'bottom', 'left', 'right'] as const) for (const [kind, stairKind] of [['ladder', 'standard'], ['stairs', 'standard'], ['stairs', 'steep']] as const) for (const lower of [false, true]) for (const preview of [false, true]) for (const width of [1, .5] as const) {
        ctx.clearRect(0, 0, 600, 600);
        drawLevelConnections(ctx, [{ id: 'test', sourceLevel:1, kind, stairKind, direction, target: 0, width, origin: { x: 3, y: 3 }, previousFloors: {} }], 60, 0, 0, lower, preview);
        const dx = direction === 'left' ? -1 : direction === 'right' ? 1 : 0, dy = direction === 'top' ? -1 : direction === 'bottom' ? 1 : 0;
        const length=kind==='ladder'?width:stairKind==='standard'?3:2;
        const sx=180+(dx?0:width/2*60),sy=180+(dy?0:width/2*60);
        // 開始辺から少し内側の2点で青い三角形を検査する。
        results.push({direction,kind,lower,preview,width,start:[...ctx.getImageData(Math.round(sx+dx*2),Math.round(sy+dy*2),1,1).data],apex:[...ctx.getImageData(Math.round(sx+dx*Math.min(.1,length*.15)*60),Math.round(sy+dy*Math.min(.1,length*.15)*60),1,1).data],label:{...label},endX:sx+dx*length*.8*60,endY:sy+dy*length*.8*60});
      }
      return results;
    });
  for (const sample of samples) {
    expect(sample.start[2], JSON.stringify(sample)).toBeGreaterThan(sample.start[0] + 60);
    expect(sample.apex[2], JSON.stringify(sample)).toBeGreaterThan(sample.apex[0] + 60);
    expect(sample.label.text).toBe(sample.lower ? '上' : '下'); expect(sample.label.x).toBeCloseTo(sample.endX); expect(sample.label.y).toBeCloseTo(sample.endY);
    expect(sample.label.a).toBe(1); expect(sample.label.b).toBe(0);
  }
}
test('階段・梯子の開始面は薄い三角形・終端の上下は現在階基準で正立表示', directionMarkers);

/** キャンバスの基準座標にある画素を読む。@param page 画面 @param x 基準列 @param y 基準行 @returns RGBA */
async function canvasPixel(page: Page, x: number, y: number): Promise<number[]> {
  return page.locator('#map-canvas').evaluate(
    /** 実際の編集キャンバスの画素を端末の解像度に合わせて読む。@param canvas 描画要素 @param at 基準座標 @returns RGBA */
    (canvas: HTMLCanvasElement, at: { x: number; y: number }) => { const ratio = canvas.width / canvas.getBoundingClientRect().width; return [...canvas.getContext('2d')!.getImageData(Math.round((32 + at.x * 32) * ratio), Math.round((32 + at.y * 32) * ratio), 1, 1).data]; }, { x, y });
}
/** 地下の敷地境界と参考壁の初期表示・非編集性を確認する。@param fixture 画面 @returns 完了 */
async function referenceOverlay({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(), root = doc.facilities[0].floorplan!;
  root.walls.push({ id: 'reference-wall', kind: 'wall', start: point(8, 12, 4), end: point(16, 12, 4) }, { id: 'reference-fence', kind: 'fence', start: point(8, 32, 4), end: point(16, 32, 4) });
  installLadder(root, { id: 'reference-ladder', kind: 'ladder', stairKind: 'standard', direction: 'bottom', target: 0, sourceLevel: 1, width: 1, origin: { x: 5, y: 5 }, previousFloors: {} });
  await open(page, doc); await switchFloor(page, '地下1階');
  const wallVisible = await canvasPixel(page, 3, 3);
  await page.screenshot({ path: pngPath('floorplan-reference-overlay.png') });
  await clickCell(page, 3, 3); await expect(page.locator('#selection-actions').getByRole('button', { name: '壁を削除', exact: true })).toHaveCount(0);
  await page.keyboard.press('Delete');
  expect(wallVisible[2]).toBeGreaterThan(wallVisible[0]);expect(await saved(page)).toEqual(doc);

}
test('地下の敷地境界・1階壁の初期透過表示・参考壁は編集不可', referenceOverlay);

/** 半幅のメニュー、隣接する逆向き階段、梯子の保存と再読込を確認する。@param fixture 画面 @returns 完了 */
async function halfWidthWorkflow({ page }: { page: Page }): Promise<void> {
  await open(page, documentWithPlan());
  const stairs=page.getByRole('button',{name:'階段',exact:true});await stairs.click();await selectChoice(page.getByLabel('配置幅（m）',{exact:true}), '0.5');await drag(page,[5.25,5],[5.25,8]);await page.getByRole('button',{name:'設置を確定'}).click();
  await stairs.click();await drag(page,[4.75,7],[4.75,4]);await page.getByRole('button',{name:'設置を確定'}).click();
  const ladder=page.getByRole('button',{name:'梯子',exact:true});await ladder.click();await selectChoice(page.getByLabel('配置幅（m）',{exact:true}), '0.5');await drag(page,[7,5],[8,5]);await page.getByRole('button',{name:'設置を確定'}).click();
  const savedWork = await downloadWork(page);
  const doc = await readSavedModel(savedWork), root = doc.facilities[0].floorplan!;
  expect(root.connections).toHaveLength(3); for (const c of root.connections!) expect(c.width).toBe(0.5);
  expect(Object.values(root.floors).filter(isHole)).toHaveLength(52);
  /** 穴の床を数える。@param floor 床材 @returns 穴か */
  function isHole(floor: unknown): boolean { return floor === 'hole'; }
  await page.screenshot({ path: pngPath('floorplan-half-width.png') });
  await page.goto('/');
  await openSavedWork(page, savedWork, 'levels.smepkg');
  await enterFirstFloorplanAtOrigin(page, doc);
  expect(await saved(page)).toEqual(doc);

}
test('半幅の逆向き階段を隣接配置・半幅梯子・保存と再読込', halfWidthWorkflow);

/** 接続をCommand付きでドラッグする。@param page 画面 @param a 移動元 @param b 移動先 @returns 完了 */
async function dragConnection(page: Page, a: [number, number], b: [number, number]): Promise<void> {
  await page.keyboard.down('Meta'); await drag(page, a, b); await page.keyboard.up('Meta');
}
/** 両階からの接続移動・床保持・障害物による取消・履歴を確認する。@param fixture 画面 @returns 完了 */
async function moveWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(), root = doc.facilities[0].floorplan!;
  for (const x of [5, 9]) installLadder(root, { id: `ladder-${x}`, sourceLevel: 1, width: 1, kind: 'ladder', stairKind: 'standard', direction: 'bottom', target: 0, origin: { x, y: 5 }, previousFloors: {} });
  for (let y = 16; y < 32; y++) for (let x = 16; x < 44; x++) if (!root.basement!.site.includes(key(x, y))) root.basement!.site.push(key(x, y));
  root.basement!.walls.push({ id: 'obstacle', kind: 'wall', start: point(30, 20, 4), end: point(30, 24, 4) });
  for (let y = 20; y < 24; y++) for (const x of [24, 25, 26, 27, 32, 33, 34, 35]) root.basement!.floors[key(x, y)] = 'stone';
  await open(page, doc); await dragConnection(page, [5.5, 5.5], [6.5, 5.5]);
  const moved = await saved(page), plan = moved.facilities[0].floorplan!; expect(plan.connections![0].origin).toEqual({ x: 6, y: 5 }); expect(plan.floors['20,20']).toBe('wood'); expect(plan.floors['24,20']).toBe('hole'); expect(plan.basement!.floors).toEqual(root.basement!.floors);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  const undone = await saved(page);
  sortFixtureMasks(undone.facilities[0].floorplan!); sortFixtureMasks(root);
  expect(undone).toEqual(doc);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect(await saved(page)).toEqual(moved);
  await dragConnection(page, [6.5, 5.5], [7.5, 5.5]); await expect(page.locator('#toast')).toContainText('壁への取り付け・他の接続や建具との重なり'); expect(await saved(page)).toEqual(moved);
  await dragConnection(page, [6.5, 5.5], [9.5, 5.5]); await expect(page.locator('#toast')).toContainText('重なり'); expect(await saved(page)).toEqual(moved);
  await switchFloor(page, '地下1階'); await dragConnection(page, [6.5, 5.5], [8.5, 5.5]);
  const savedWork = await downloadWork(page);
  const undergroundMoved = await readSavedModel(savedWork); expect(undergroundMoved.facilities[0].floorplan!.connections![0].origin).toEqual({ x: 8, y: 5 }); expect(undergroundMoved.facilities[0].floorplan!.basement!.floors).toEqual(root.basement!.floors);
  await page.goto('/');
  await openSavedWork(page, savedWork, 'levels.smepkg');
  await enterFirstFloorplanAtOrigin(page, undergroundMoved);
  expect(await saved(page)).toEqual(undergroundMoved);
}
test('Commandドラッグで両階から接続移動・床保持・遮蔽物と他接続は警告取消・Undo／Redo', moveWorkflow);
