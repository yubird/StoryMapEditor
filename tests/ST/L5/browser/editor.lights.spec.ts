import { structureDocument } from '../../../helpers/structure.ts';
import { load } from '../../../helpers/editor-workspace.ts';
import { canvasPoint, selectFacility, switchFloor, enterFloorplan } from '../../../helpers/canvas.ts';
import { clickCell as planClick, drag, chooseErase } from '../../../helpers/floorplan-editor.ts';
import { test, expect, type Page } from '@playwright/test';
import { startMap, clickCell } from '../../../helpers/region-editor.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';

/** 拡張パネルから設置面の異なる共有プリセットを登録する。@param page 編集画面 @param surfaces 登録する設置面 @returns 完了 */
async function addPresets(page: Page, ...surfaces: string[]) {
  const rail = page.locator('[data-panel=light-presets]'), panel = page.locator('#extension-panel');
  await rail.click();
  for (const surface of surfaces) {
    await panel.getByRole('button',{name:'追加する'}).click();
    await panel.getByRole('textbox',{name:'プリセット名'}).fill(surface+'灯');
    await selectChoice(panel.getByLabel('設置面',{exact:true}),surface);
  }
  await panel.getByRole('button',{name:'確定',exact:true}).click();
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
  await selectChoice(panel.getByLabel('光量',{exact:true}),'5 W');
  await panel.getByRole('button',{name:'確定',exact:true}).click();
  await rail.click();
  await page.locator('#map-tools').getByRole('button',{name:'光源',exact:true}).click();
  await clickCell(page,4,4);
  await pick(page,'標準的な光源');
  await expect(page.locator('#selection-info')).toHaveText('光源：標準的な光源');
  await expect(page.locator('#selection-details')).toContainText('140 cm');
  await page.getByRole('button',{name:'光源を編集'}).click();
  const dialog=page.locator('dialog:modal');
  await dialog.getByRole('button',{name:'庭の灯り',exact:true}).click();
  await expect(page.locator('#selection-info')).toHaveText('光源：庭の灯り');
  await expect(page.locator('#selection-details')).toContainText('5 W');
  await page.getByRole('button',{name:'光源を削除'}).click();
  await expect(page.locator('#selection-info')).toHaveText('選択されていません');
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
