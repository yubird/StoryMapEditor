/**
 * @file 連続した行や列を選んで削除したときの図面の変化と取消を確認する。
 * @see [地域・間取りの基本編集](../../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { selectFacility } from '../../../helpers/canvas.ts';
import {test,expect,type Page} from '@playwright/test';
import {encodeFixture,decodeFixture} from '../../../helpers/package-codec.ts';
import {readFile} from 'node:fs/promises';
import {createDocument,addFacility} from '../../../../src/features/map/document.ts';
import {createFloorplan} from '../../../../src/features/floorplan/document.ts';
import {VIEW_MARGIN} from '../../../../src/features/canvas/viewport.ts';
import type {MapDocument} from '../../../../src/models/map.ts';

/** 文書を読み込み、スクロールを原点に合わせる。@param page 画面 @param doc 文書 @returns 完了。 */
async function load(page:Page,doc:MapDocument):Promise<void>{await page.goto('/');await page.locator('#file').setInputFiles({name:'range.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);await page.locator('#stage').evaluate(reset,VIEW_MARGIN);}
/** 見出し位置をクリックする。@param page 画面 @param axis 軸 @param index 基準位置 @param shift Shiftを押すか @param right 右クリックか @returns 完了。 */
async function header(page:Page,axis:'x'|'y',index:number,shift=false,right=false):Promise<void>{const scale=Number.parseFloat((await page.locator('#zoom').locator('input').inputValue())!)/100*32;await page.locator('#map-canvas').click({position:{x:axis==='x'?32+(index+.5)*scale:16,y:axis==='y'?32+(index+.5)*scale:16},modifiers:shift?['Shift']:[],button:right?'right':'left'});}
/** 作業用の文書をダウンロードして読む。@param page 画面 @returns 文書。 */
async function saved(page:Page):Promise<MapDocument>{const pending=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();return JSON.parse((await decodeFixture(await readFile((await(await pending).path())!))).toString());}
/** 原点を表示する。@param el ステージ @param margin 余白 @returns なし。 */
function reset(el:HTMLElement,margin:number):void{el.scrollLeft=margin;el.scrollTop=margin;}
/** 外周の地形を含む複数列選択・確認キャンセル・削除・Undo/Redoを検証する。@param fixture 画面 @returns 完了。 */
async function mapWorkflow({page}:{page:Page}):Promise<void>{
  const doc=createDocument(20,20);doc.paint['78,0']='water';await load(page,doc);
  await header(page,'x',17);await header(page,'x',19,true);await expect(page.locator('#selection-info')).toContainText('列R〜T（3列）');
  const scale=Number.parseFloat((await page.locator('#zoom').locator('input').inputValue())!)/100*32;
  await page.locator('#map-canvas').click({position:{x:32+18.5*scale,y:100},button:'right'});await expect(page.locator('#selection-info')).toContainText('列R〜T（3列）');
  await header(page,'x',18,false,true);await expect(page.locator('#selection-info')).toContainText('列R〜T（3列）');await page.locator('#context').getByRole('button',{name:'列を削除',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'キャンセル',exact:true}).click();expect((await saved(page)).cols).toBe(20);
  await page.keyboard.press('Delete');await page.getByRole('dialog').getByRole('button',{name:'内容ごと削除',exact:true}).click();const cropped=await saved(page);expect(cropped.cols).toBe(17);expect(cropped.paint).toEqual({});
  await page.locator('#undo').click();const restored=await saved(page);expect(restored.cols).toBe(20);expect(restored.paint).toEqual(doc.paint);
  await page.locator('#redo').click();expect((await saved(page)).cols).toBe(17);
}
/** 間取りでも基点・逆選択・軸切替・右クリック一括削除とUndoが動く。@param fixture 画面 @returns 完了。 */
async function floorWorkflow({page}:{page:Page}):Promise<void>{
  const doc=createDocument(20,20),facility=addFacility(doc,2,2);facility.floorplan=createFloorplan(doc,facility,false);facility.floorplan.cols=20;facility.floorplan.rows=20;
  await load(page,doc);await selectFacility(page, facility);await enterFloorplan(page);await page.locator('#stage').evaluate(reset,VIEW_MARGIN);
  await header(page,'x',5);await header(page,'x',3,true);await expect(page.locator('#selection-info')).toContainText('列4〜6（3列）');
  await header(page,'x',7,true);await expect(page.locator('#selection-info')).toContainText('列6〜8（3列）');
  await header(page,'y',4,true);await expect(page.locator('#selection-info')).toContainText('行5を選択');await header(page,'y',7,true);await expect(page.locator('#selection-info')).toContainText('行5〜8（4行）');
  await header(page,'y',6,false,true);await page.locator('#context').getByRole('button',{name:'削除',exact:true}).click();expect((await saved(page)).facilities[0].floorplan!.rows).toBe(16);
  await page.locator('#undo').click();expect((await saved(page)).facilities[0].floorplan!.rows).toBe(20);
}
test('地域のShift列選択・外周切詰め・キャンセル・Undo/Redo',mapWorkflow);
test('間取りのShift行列選択と一括削除',floorWorkflow);

test('駅・線路を含む外周は確認画面を出さずに削除を拒否し履歴を増やさない',
  /** 端の駅と線路は別々の範囲に置いて調べる。@param fixture 画面 @returns 完了 */
  async({page})=>{
    const {point}=await import('../../../../src/utils/grid.ts');
    const doc=createDocument(20,20);
    addFacility(doc,0,6,'station').name='西駅';
    doc.trackLines=[{id:crypto.randomUUID(),start:point(74,4,4),end:point(78,4,4)}];
    doc.paint['0,0']='water';
    await load(page,doc);
    for(const [start,end,message] of [[0,1,'駅「西駅」'],[18,19,'線路']] as const){
      await header(page,'x',start);
      await header(page,'x',end,true);
      await page.keyboard.press('Delete');
      await expect(page.locator('#toast')).toContainText(message+'があるため');
      await expect(page.locator('dialog:modal')).toHaveCount(0);
      await expect(page.locator('#undo').getByRole('button')).toBeDisabled();
    }
    const after=await saved(page);
    expect(after.cols).toBe(20);
    expect(after.trackLines).toEqual(doc.trackLines);
    expect(after.facilities[0].name).toBe('西駅');
    expect(after.paint).toEqual(doc.paint);
  });
