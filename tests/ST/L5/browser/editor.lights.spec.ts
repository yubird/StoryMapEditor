import { enclosure, structureDocument } from '../../../helpers/structure.ts';
import { deleteUpperFloor } from '../../../../src/features/floorplan/levels.ts';
import { load } from '../../../helpers/editor-workspace.ts';
import { canvasPoint, selectFacility, switchFloor, enterFloorplan } from '../../../helpers/canvas.ts';
import { clickCell as planClick, drag, chooseErase } from '../../../helpers/floorplan-editor.ts';
import { test, expect, type Page } from '@playwright/test';
import { startMap, clickCell, saved } from '../../../helpers/region-editor.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';

/** 拡張パネルから設置面の異なる共有プリセットを登録する。@param page 編集画面 @param surfaces 登録する設置面 @returns 完了 */
async function addPresets(page: Page, ...surfaces: string[]) {
  const rail = page.locator('[data-panel=light-presets]'), panel = page.locator('#extension-panel');
  await rail.click();
  for (const surface of surfaces) {
    await panel.getByRole('button',{name:'追加する'}).click();
    await panel.getByRole('textbox',{name:'プリセット名'}).fill(surface+'灯');
    await selectChoice(panel.getByLabel('設置面',{exact:true}),surface);
    await panel.getByRole('button',{name:'確定',exact:true}).click();
  }
  await rail.click();
}

/** 設置先一覧で名前を選んで確定する。@param page 画面 @param name プリセット名 @returns 完了 */
async function pick(page: Page, name: string) {
  await page.getByRole('dialog',{name:'光源を設置'}).getByRole('button',{name,exact:true}).click();
}

test('地域に光源を置き、拡張パネルで作ったプリセットを適用して削除する', /** 光源の通常の編集経路を確認する。@param fixtures 画面 @returns 完了 */ async ({page}) => {
  await startMap(page);
  const rail=page.locator('[data-panel=light-presets]'), panel=page.locator('#extension-panel');
  await rail.click();
  await panel.getByRole('button',{name:'追加する'}).click();
  await panel.getByRole('textbox',{name:'プリセット名'}).fill('庭の灯り');
  await selectChoice(panel.getByLabel('明るさの目安',{exact:true}),'5');
  await panel.getByRole('button',{name:'確定',exact:true}).click();
  await rail.click();
  await page.locator('#map-tools').getByRole('button',{name:'光源',exact:true}).click();
  await clickCell(page,4,4);
  await pick(page,'標準的な光源');
  await expect(page.locator('#selection-info')).toHaveText('光源：標準的な光源');
  await expect(page.locator('#selection-details')).toContainText('140 cm');
  await page.getByRole('button',{name:'光源を編集'}).click();
  const dialog=page.locator('dialog:modal');
  await expect(dialog.getByRole('button',{name:'庭の灯り',exact:true})).toHaveAccessibleDescription(/5 WのLEDランプ相当/);
  await dialog.getByRole('button',{name:'庭の灯り',exact:true}).click();
  await expect(page.locator('#selection-info')).toHaveText('光源：庭の灯り');
  await expect(page.locator('#selection-details')).toContainText('明るさの目安：5 WのLEDランプ相当');
  const installed = (await saved(page)).lights!;
  expect(installed).toMatchObject([{name:'庭の灯り',watts:5,cell:{x:4,y:4}}]);
  await page.getByRole('button',{name:'光源を削除'}).click();
  await expect(page.locator('#selection-info')).toHaveText('選択されていません');
  await page.keyboard.press('Control+z');
  expect((await saved(page)).lights).toEqual(installed);
  await page.keyboard.press('Control+Shift+z');
  expect((await saved(page)).lights ?? []).toEqual([]);
});

test('間取りの壁際と家具の上で設置面が変わり、壁灯の不適合な貼り付けを拒否する', /** 壁・天井・消去対象を同じ図面で確認する。@param fixtures 画面 @returns 完了 */ async ({page}) => {
  const doc=structureDocument();
  await load(page,doc); await selectFacility(page,doc.facilities[0]); await enterFloorplan(page);
  await addPresets(page,'壁・塀','天井');
  const light=page.locator('#plan-tools').getByRole('button',{name:'光源',exact:true});
  await light.click();
  await planClick(page,8.2,14.5);
  await pick(page,'壁・塀灯');
  await expect(page.locator('#selection-details')).toContainText('壁・塀');
  await page.keyboard.press('Control+c'); await page.keyboard.press('Control+v');
  await planClick(page,22.5,10.5);
  await expect(page.locator('#status')).toContainText('壁・塀');
  await page.keyboard.press('Escape'); await light.click();
  await planClick(page,10.5,10.5);
  await pick(page,'天井灯');
  await expect(page.locator('#selection-details')).toContainText('天井');
  await expect(page.locator('#selection-details')).toContainText('220 cm');
  await chooseErase(page,'lights'); await planClick(page,10.5,10.5);
  await page.locator('#plan-tools').getByRole('button',{name:'選択',exact:true}).click();
  await planClick(page,10.5,10.5);
  await expect(page.locator('#selection-info')).toContainText('机');
});

test('選択色と壁面・内角の切り口をキャンバス上で確認する', /** 壁内部の画素を保ち同じ光源の選択色が変わるか調べる。@param fixtures 画面 @returns 完了 */ async ({page}) => {
  const doc=structureDocument();
  await load(page,doc); await selectFacility(page,doc.facilities[0]); await enterFloorplan(page);
  await addPresets(page,'壁・塀');
  await page.locator('#zoom input').fill('300');
  await page.locator('#zoom input').press('Enter');
  const canvas=page.locator('#map-canvas');
  await page.locator('#stage').evaluate(/** 部屋を左上から表示する。@param stage スクロール領域 @returns なし */ stage=>stage.scrollTo(480,480));
  await page.locator('#plan-tools').getByRole('button',{name:'光源',exact:true}).click();
  const at=await canvasPoint(page,{x:2,y:2});
  /** 内角セルを壁領域と床領域に分けた画素列を取得する。@param なし @returns 色の比較値 */
  async function pixels() {
    return canvas.evaluate(/** DPRに合わせて光源の領域を採色する。@param node キャンバス @param origin 内角 @returns 色別の座標と壁画素 */ (node,origin)=>{
      const c=node as HTMLCanvasElement, ctx=c.getContext('2d')!, dpr=c.width/c.getBoundingClientRect().width;
      const sample=ctx.getImageData(Math.round(origin.x*dpr),Math.round(origin.y*dpr),Math.floor(24*dpr),Math.floor(24*dpr));
      let yellow=0, cyan=0; const wall:number[]=[];
      for(let y=0;y<sample.height;y++)for(let x=0;x<sample.width;x++){
        const i=(y*sample.width+x)*4, [r,g,b]=sample.data.subarray(i,i+3);
        if(x<8*dpr || y<8*dpr)wall.push(r,g,b);
        if(r>180 && g>150 && b<150)yellow++;
        if(r<135 && g>160 && b>200)cyan++;
      }
      return {wall,yellow,cyan};
    },at);
  }
  const before=await pixels();
  await planClick(page,8.6,8.6);
  await pick(page,'壁・塀灯');
  await expect(page.locator('#selection-details')).toContainText('壁・塀');
  const selected=await pixels();
  expect(selected.wall).toEqual(before.wall); expect(selected.cyan).toBeGreaterThan(before.cyan);
  await planClick(page,11.5,9.5);
  await page.keyboard.press('Escape');
  const normal=await pixels();
  expect(normal.wall).toEqual(before.wall); expect(normal.yellow).toBeGreaterThan(before.yellow);
  expect(normal.cyan).toBe(before.cyan);
});

test('光源と階段をどちらから設置しても重ならず、建具の区間と壁厚に応じてプリセットを無効にする', /** 光源と階段の操作を検証する。@param fixtures 画面 @returns 完了 */
async ({page}) => {
  const doc = structureDocument();
  await load(page,doc); await selectFacility(page,doc.facilities[0]); await enterFloorplan(page);
  await addPresets(page,'壁・塀');
  await page.locator('#plan-tools').getByRole('button',{name:'光源',exact:true}).click();
  const dialog = page.getByRole('dialog',{name:'光源を設置'});
  await planClick(page,11.5,8.2);
  await expect(dialog.getByRole('button',{name:'壁・塀灯'})).toBeDisabled();
  await expect(dialog).toContainText('建具と重なる');
  await dialog.getByRole('button',{name:'キャンセル'}).click();
  await planClick(page,22.5,8.2);
  await pick(page,'壁・塀灯');
  await page.getByRole('button',{name:'窓を置く',exact:true}).click();
  await drag(page,[21,8],[25,8]);
  await expect(page.locator('#status')).toContainText('壁面光源に重なる');
  await page.locator('#plan-tools').getByRole('button',{name:'光源',exact:true}).click();
  await planClick(page,8.9,18.5);
  await expect(dialog.getByRole('button',{name:'標準的な光源'})).toBeDisabled();
  await expect(dialog).toContainText('壁・塀がかかる');
  await page.keyboard.press('Escape');
  await planClick(page,15.5,14.5);
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('#status')).toContainText('階段・梯子');
  await planClick(page,20.5,20.5);
  await pick(page,'標準的な光源');
  await expect(page.locator('#selection-details')).toContainText('地面・床');
  await page.getByRole('button',{name:'階段を置く',exact:true}).click();
  await page.getByRole('button',{name:'上層へ',exact:true}).click();
  await drag(page,[16,20],[24,20]);
  await expect(page.locator('#selection-actions')).toContainText('光源に重なる');
  await expect(page.getByRole('button',{name:'設置を確定'})).toBeDisabled();
});

test('同じ屋内位置でも直上階の床材に応じて天井プリセットを選べる階が変わる', /** 一階から二階へ移って設置候補を比較する。@param fixtures 画面 @returns 完了 */ async ({page}) => {
  const doc = structureDocument();
  enclosure(doc.facilities[0].floorplan!.upperFloors![1],'third-room',18,18,24,24);
  await load(page,doc); await selectFacility(page,doc.facilities[0]); await enterFloorplan(page);
  await addPresets(page,'天井');
  const light = page.locator('#plan-tools').getByRole('button',{name:'光源',exact:true});
  await light.click();
  await planClick(page,20.5,20.5);
  await pick(page,'天井灯');
  await switchFloor(page,'2階');
  await light.click();
  await planClick(page,20.5,20.5);
  const dialog = page.getByRole('dialog',{name:'光源を設置'});
  await expect(dialog.getByRole('button',{name:'天井灯'})).toBeDisabled();
  await expect(dialog).toContainText('直上階の同じ位置に床材がない');
  await expect(dialog.getByRole('button',{name:'標準的な光源'})).toBeEnabled();
});

test('蔵の吹き抜けの同じ位置で1階は天井灯を選べず最上階の2階は設置できる', /** 部屋未登録で板床の途切れた最上階を検証する。@param fixtures 画面 @returns 完了 */ async ({page}) => {
  const doc = structureDocument(), root = doc.facilities[0].floorplan!;
  deleteUpperFloor(root,3);
  const upper = root.upperFloors![0];
  upper.rooms = [];
  for (let y = 21; y < 32; y++) for (let x = 16; x < 26; x++) delete upper.floors[`${x},${y}`];
  await load(page,doc); await selectFacility(page,doc.facilities[0]); await enterFloorplan(page);
  await addPresets(page,'天井');
  const light = page.locator('#plan-tools').getByRole('button',{name:'光源',exact:true});
  await light.click(); await planClick(page,24.5,25.5);
  const dialog = page.getByRole('dialog',{name:'光源を設置'});
  await expect(dialog.getByRole('button',{name:'天井灯'})).toBeDisabled();
  await dialog.getByRole('button',{name:'キャンセル'}).click();
  await switchFloor(page,'2階');
  await light.click(); await planClick(page,24.5,25.5);
  await pick(page,'天井灯');
  await expect(page.locator('#selection-info')).toHaveText('光源：天井灯');
  await expect(page.locator('#selection-details')).toContainText('天井');
});

test('同じ敷地の別棟と母屋の平屋部分に天井灯を設置できる', /** 2階の外壁を境に吹き抜けの下と平屋を区別する。@param fixtures 画面 @returns 完了 */ async ({page}) => {
  const doc = structureDocument(), upper = doc.facilities[0].floorplan!.upperFloors![0];
  upper.rooms = [];
  for (const wall of upper.walls) {
    for (const end of [wall.start,wall.end]) if (end.X === 8) end.X = 7;
  }
  for (let y = 8; y < 32; y++) for (let x = 28; x < 32; x++) delete upper.floors[`${x},${y}`];
  delete upper.floors['27,24'];
  await load(page,doc); await selectFacility(page,doc.facilities[0]); await enterFloorplan(page);
  await addPresets(page,'天井');
  await page.locator('#plan-tools').getByRole('button',{name:'光源',exact:true}).click();
  await planClick(page,27.5,24.5);
  const dialog = page.getByRole('dialog',{name:'光源を設置'});
  await expect(dialog.getByRole('button',{name:'天井灯'})).toBeDisabled();
  await dialog.getByRole('button',{name:'キャンセル'}).click();
  for (const [x,y] of [[28.5,24.5],[63.5,11.5]]) {
    await planClick(page,x,y);
    await pick(page,'天井灯');
    await expect(page.locator('#selection-info')).toHaveText('光源：天井灯');
  }
});

test('光源プリセットが40件でも行の高さを保ち末尾までスクロールできる', /** 登録件数による行の縮小と追加ボタンの移動を検出する。@param fixtures ブラウザー画面 @returns 完了 */ async ({ page }) => {
  await startMap(page);
  await page.locator('[data-panel=light-presets]').click();
  const panel = page.getByRole('dialog', { name: '光源プリセット' });
  const list = panel.locator('.fixture-preset-list'), rows = list.locator('.fixture-preset-name');
  const add = panel.getByRole('button', { name: '追加する', exact: true });
  const standardHeight = (await rows.first().boundingBox())!.height;
  for (let i = 1; i < 40; i++) { await add.click(); await panel.getByRole('button', { name: '確定', exact: true }).click(); }
  await expect(rows).toHaveCount(40);
  await expect(add).toBeDisabled();
  const heights = await rows.evaluateAll(/** 各行の表示高さを取得する。@param elements 全行 @returns CSSピクセル単位の高さ */ elements =>
    elements.map(/** 行の高さを測る。@param element 行 @returns 高さ */ element => element.getBoundingClientRect().height));
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(standardHeight - 1);
  const bounds = (await list.boundingBox())!, eighth = (await rows.nth(7).boundingBox())!, ninth = (await rows.nth(8).boundingBox())!;
  expect(eighth.y + eighth.height).toBeLessThanOrEqual(bounds.y + bounds.height);
  expect(ninth.y).toBeGreaterThanOrEqual(bounds.y + bounds.height - 1);
  const before = await add.boundingBox();
  await rows.last().scrollIntoViewIfNeeded();
  expect(await list.evaluate(/** 一覧内のスクロール量を取得する。@param element 一覧 @returns 縦方向の移動量 */ element => element.scrollTop)).toBeGreaterThan(0);
  expect(await add.boundingBox()).toEqual(before);
  await rows.last().click();
  await expect(panel.locator('.preset-summary dd').first()).toHaveText('新しい光源');
  await expect(panel.getByRole('textbox')).toHaveCount(0);
});

test('光源プリセットは標準の位置を保ち追加分を並べ替え・削除できる', /** 一覧順と保存後の状態を確認する。@param context ブラウザー @returns 完了 */ async ({page}) => {
  await startMap(page);
  await addPresets(page,'天井','壁・塀');
  const rail = page.locator('[data-panel=light-presets]'), panel = page.locator('#extension-panel');
  await rail.click();
  await panel.getByRole('button',{name:'壁・塀灯を上へ'}).click();
  const names = panel.locator('.fixture-preset-name');
  await expect(names).toHaveText(['標準的な光源','壁・塀灯','天井灯']);
  await expect(panel.getByRole('button',{name:'壁・塀灯を上へ'})).toBeDisabled();
  await panel.getByRole('button',{name:'壁・塀灯', exact:true}).click();
  await panel.getByRole('button',{name:'編集', exact:true}).click();
  await panel.getByRole('textbox',{name:'プリセット名'}).fill('変更した壁灯');
  await panel.getByRole('button',{name:'確定', exact:true}).click();
  await expect(panel.locator('.preset-summary dd')).toContainText(['変更した壁灯', '壁・塀']);
  await panel.getByRole('button',{name:'キャンセル'}).click();
  await expect(names).toHaveText(['標準的な光源','天井灯','変更した壁灯']);
  await panel.getByRole('button',{name:'天井灯を削除'}).click();
  await panel.getByRole('button',{name:'確定',exact:true}).click();
  await rail.click(); await rail.click();
  await expect(names).toHaveText(['標準的な光源','変更した壁灯']);
});
