import { selectChoice } from '../../../helpers/dropdown.ts';
import { setSwitch } from '../../../helpers/switch.ts';
import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { point } from '../../../../src/utils/grid.ts';
import { canvasPoint, selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { createEndpointTunnel } from '../../../../src/features/tunnel/endpoints.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';

/** 分割セルの中心をクリックする。@param page 画面 @param x 横セル @param y 縦セル @returns 完了 */
async function clickCell(page: Page, x: number, y: number): Promise<void> { await page.locator('#map-canvas').click({ position: await canvasPoint(page, {x:(x+.5)/4,y:(y+.5)/4}) }); }
/** 両モードでトンネルの作成・属性・選択・削除・保存を確認する。@param page 画面 @param mode モード @returns 完了 */
async function workflow(page: Page, mode: 'map' | 'plan'): Promise<void> {
  const doc=createDocument(32,32), facility=addFacility(doc,1,1);facility.floorplan=createFloorplan(doc,facility,false);
  if (mode==='map') doc.tunnels=[createEndpointTunnel({x:12.5,y:14.5},{x:44.5,y:14.5},12)];
  for(const surface of [doc,facility.floorplan]) surface.paint['26,14']='water';
  await page.goto('/');await page.locator('#file').setInputFiles({name:'tunnel.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);
  if(mode==='plan'){await selectFacility(page,facility);await enterFloorplan(page);await page.locator('#stage').evaluate(/** 左上へスクロールする。@param stage 領域 @param margin 余白 @returns なし */(stage,margin)=>stage.scrollTo(margin,margin),VIEW_MARGIN);}
  const drawing = page.locator('#map-canvas');
  await drawing.evaluate(/** 選択枠とハンドルの実描画数を描画ごとに記録する。@param canvas キャンバス @returns なし */ (canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext('2d')!, stroke = ctx.strokeRect.bind(ctx);
    const frames = new Set<string>(), handles = new Set<string>();
    ctx.strokeRect = /** 選択枠の描画を数える。@param x 横位置 @param y 縦位置 @param w 幅 @param h 高さ @returns なし */ (x, y, w, h) => {
      stroke(x, y, w, h);
      if (ctx.strokeStyle !== '#26734c' || ctx.lineWidth !== 1.5) return;
      if (!frames.size && !handles.size) queueMicrotask(/** 一描画分を確定する。@param なし @returns なし */ () => {
        canvas.dataset.selectionCounts = [frames.size, handles.size].join(',');
        frames.clear(); handles.clear();
      });
      const corner = ctx.getTransform().transformPoint({ x, y });
      (w === 6 && h === 6 ? handles : frames).add([corner.x, corner.y].join(','));
    };
  });
  const tunnelTool = page.getByRole('button', { name: 'トンネルを設置', exact: true });
  if (mode==='plan') {
  await tunnelTool.click(); await clickCell(page, 8, 14);
  await page.keyboard.press('Escape'); await expect(tunnelTool).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape'); await expect(page.getByRole('button', { name: '選択', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button',{name:'トンネルを設置',exact:true}).click();await clickCell(page,12,14);await clickCell(page,44,14);
  await expect(drawing).toHaveAttribute('data-selection-counts', '2,0');
  }
  const box = (await page.locator('#map-canvas').boundingBox())!;
  await page.getByRole('button',{name:'選択',exact:true}).click();
  await clickCell(page,12,14);
  await expect(drawing).toHaveAttribute('data-selection-counts', '1,4');
  const actions = page.locator('#selection-actions > [data-action]'), canvas = page.locator('#map-canvas');
  await expect(actions).toHaveText(['表示を設定', 'トンネルを削除']);
  const start = await canvasPoint(page, { x: 12.5 / 4, y: 14.5 / 4 });
  const cx = box.x + start.x, cy = box.y + start.y;
  await page.mouse.move(cx - 12, cy - 16);
  await expect(canvas).toHaveCSS('cursor', /image\/svg/);
  const firstCursor = await canvas.evaluate(/** カーソルを得る。@param node キャンバス @returns CSS値 */ node => node.style.cursor);
  await page.mouse.move(cx + 12, cy - 16);
  await expect(canvas).toHaveCSS('cursor', /image\/svg/);
  await expect(canvas).not.toHaveCSS('cursor', firstCursor);
  await page.mouse.down();
  await page.mouse.move(cx + 16, cy + 12, { steps: 8 });
  await page.mouse.up();
  const settings = page.getByRole('button', { name: '表示を設定', exact: true });
  await settings.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: '表示を設定', exact: true })).toBeVisible();
  await dialog.getByLabel('名称', { exact: true }).fill('');
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await expect(dialog).toBeHidden();
  await settings.click();
  await expect(dialog.getByLabel('名称', { exact: true })).toHaveValue('');
  await dialog.getByLabel('名称', { exact: true }).fill('試用トンネル');
  await dialog.getByLabel('補足', { exact: true }).fill('坑口と破線');
  await expect(dialog.locator('wa-number-input[name=size]')).toHaveJSProperty('min', mode === 'map' ? 8 : 4);
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await page.evaluate(/** 名称の実際の描画位置を記録する。@param なし @returns なし */()=>{const original=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=/** 名称の中心を記録する。@param text 文字列 @param x 横位置 @param y 縦位置 @param maxWidth 最大幅 @returns なし */function(text:string,x:number,y:number,maxWidth?:number):void{if(text==='試用トンネル'&&this.canvas.id==='map-canvas')(window as unknown as {tunnelLabel:{x:number;y:number}}).tunnelLabel={x,y};if(maxWidth===undefined)original.call(this,text,x,y);else original.call(this,text,x,y,maxWidth);};});
  await page.getByRole('button',{name:'選択',exact:true}).click();await clickCell(page,52,52);
  await expect.poll(/** 名称が描画されるのを待つ。@param なし @returns 位置 */()=>page.evaluate(/** 記録位置を返す。@param なし @returns 位置 */()=>(window as unknown as {tunnelLabel?:{x:number;y:number}}).tunnelLabel)).toBeTruthy();
  const initialLabel=await page.evaluate(/** 名称位置を返す。@param なし @returns 位置 */()=>(window as unknown as {tunnelLabel:{x:number;y:number}}).tunnelLabel);
  await page.locator('#map-canvas').click({position:initialLabel});await expect(page.locator('#selection-info')).toContainText('試用トンネル');
  await expect(actions).toHaveText(['表示を設定', 'トンネルを削除']);
  await expect(drawing).toHaveAttribute('data-selection-counts', '2,0');
  await page.mouse.move(cx + 16, cy + 12);
  await expect(canvas).not.toHaveCSS('cursor', /image\/svg/);
  await page.keyboard.down('Meta');await page.mouse.move(box.x+initialLabel.x,box.y+initialLabel.y);await page.mouse.down();await page.mouse.move(box.x+initialLabel.x+30,box.y+initialLabel.y-20,{steps:4});await page.mouse.up();await page.keyboard.up('Meta');
  await expect.poll(/** 移動後の描画を待つ。@param なし @returns 横位置 */()=>page.evaluate(/** 横位置を返す。@param なし @returns 横位置 */()=>(window as unknown as {tunnelLabel:{x:number;y:number}}).tunnelLabel.x)).toBeCloseTo(initialLabel.x+30,0);
  await clickCell(page,52,52);await page.locator('#map-canvas').click({position:{x:initialLabel.x+30,y:initialLabel.y-20}});await expect(page.locator('#selection-info')).toContainText('試用トンネル');
  await page.getByRole('button',{name:'戻す',exact:true}).click();await expect.poll(/** Undo後の描画を待つ。@param なし @returns 横位置 */()=>page.evaluate(/** 横位置を返す。@param なし @returns 横位置 */()=>(window as unknown as {tunnelLabel:{x:number;y:number}}).tunnelLabel.x)).toBeCloseTo(initialLabel.x,0);
  const portal = await canvasPoint(page, { x: 44.5 / 4, y: 14.5 / 4 });
  const target = await canvasPoint(page, { x: 48.5 / 4, y: 18.5 / 4 });
  await page.mouse.move(box.x + portal.x, box.y + portal.y);
  await page.mouse.down();
  await page.mouse.move(box.x + target.x, box.y + target.y, { steps: 4 });
  await page.mouse.up();
  const saved = page.waitForEvent('download');
  await page.getByRole('button',{name:'保存',exact:true}).click();
  const savedFile = await saved;
  await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  await page.getByRole('button',{name:'選択',exact:true}).click();await clickCell(page,48,18);await expect(page.getByRole('button',{name:'トンネルを削除',exact:true})).toBeVisible();await page.keyboard.press('Delete');await expect(page.getByRole('button',{name:'トンネルを削除',exact:true})).toBeHidden();await page.getByRole('button',{name:'戻す',exact:true}).click();
  const restored = JSON.parse((await decodeFixture(await readFile((await savedFile.path())!))).toString());
  const tunnel = (mode === 'plan' ? restored.facilities[0].floorplan : restored).tunnels[0];
  expect(tunnel.end.x - tunnel.start.x).toBeCloseTo(36);
  expect(tunnel.end.y - tunnel.start.y).toBeCloseTo(4);
  expect(tunnel.start.angleDeg).toBe(90); expect(tunnel.end.angleDeg).toBe(180);
  expect(tunnel).not.toHaveProperty('path');
}
for (const mode of ['map','plan'] as const) test(mode + 'で既存形式のトンネルを回転、名称調整、削除・Undoして保存する',
  /** 両図面の編集を確認する。@param fixture 画面 @returns 完了 */ async ({page}) => workflow(page,mode));

/** トンネルのある地域・間取りで空白列削除とUndo／Redoを操作する。@param page 画面 @param mode 対象 @returns 完了 */
async function tunnelGridWorkflow(page:Page,mode:'map'|'plan'):Promise<void>{
  const doc=createDocument(24,24),facility=addFacility(doc,1,1);facility.floorplan=createFloorplan(doc,facility,false);facility.floorplan.cols=24;facility.floorplan.rows=24;const surface=mode==='map'?doc:facility.floorplan;
  for(let x=8;x<=40;x++)for(let y=12;y<=16;y++)surface.paint[`${x},${y}`]='road';const tunnel=createEndpointTunnel({x:12.5,y:14.5},{x:36.5,y:14.5},12);tunnel.label={x:6,y:9};surface.tunnels=[tunnel];const original=tunnel.start.x;
  await page.goto('/');await page.locator('#file').setInputFiles({name:'grid.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);if(mode==='plan'){await selectFacility(page,facility);await enterFloorplan(page);}
  await page.locator('#stage').evaluate(/** 左上へ移動する。@param stage 表示領域 @param margin 余白 @returns なし */(stage,margin)=>stage.scrollTo(margin,margin),VIEW_MARGIN);
  await page.locator('#map-canvas').click({position:{x:48,y:16}});await page.keyboard.press('Delete');
  /** 保存されたトンネルの位置を取得する。@param なし @returns 坑口と名前 */
  async function savedPosition():Promise<{x:number;label:number}>{const pending=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();const downloaded=await pending,restored=JSON.parse((await decodeFixture(await readFile((await downloaded.path())!))).toString());const saved=mode==='map'?restored.tunnels[0]:restored.facilities[0].floorplan.tunnels[0];return{x:saved.start.x,label:saved.label.x};}
  expect(await savedPosition()).toEqual({x:original-4,label:6});await page.locator('#undo').click();expect(await savedPosition()).toEqual({x:original,label:6});await page.locator('#redo').click();expect(await savedPosition()).toEqual({x:original-4,label:6});
}
test('地域でトンネルを空白列の削除とUndo・Redoに追従する',/** 地域操作を検証する。@param fixture 画面 @returns 完了 */async({page})=>tunnelGridWorkflow(page,'map'));
test('間取りでトンネルを空白列の削除とUndo・Redoに追従する',/** 間取り操作を検証する。@param fixture 画面 @returns 完了 */async({page})=>tunnelGridWorkflow(page,'plan'));

test('トンネルの補足は縦書きで左、横書きで下に表示されクリックできる', /** 描画とヒット判定の位置を両方向で確認する。@param fixture 画面 @returns 完了 */ async ({page}) => {
  await page.goto('/');
  const results=await page.evaluate(/** 実描画から名前と補足の位置を取得する。@param なし @returns 方向別の描画結果 */async()=>{
    const modulePath='/src/features/tunnel/render.ts', {drawTunnels,hitTunnelLabel}=await import(modulePath), values=[];
    for(const writing of ['vertical','horizontal'])for(const scale of [16,32]){
      const canvas=document.createElement('canvas');canvas.width=400;canvas.height=400;const ctx=canvas.getContext('2d')!, points:Record<string,{x:number;y:number}>={}, original=ctx.fillText.bind(ctx);
      ctx.fillText=/** 名前・補足の実際の描画座標を記録する。@param text 文字 @param x 横 @param y 縦 @param maxWidth 最大幅 @returns なし */function(text:string,x:number,y:number,maxWidth?:number):void{const m=this.getTransform();points[text]={x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f};if(maxWidth===undefined)original(text,x,y);else original(text,x,y,maxWidth);};
      const tunnel={id:'t',start:{x:4,y:10,angleDeg:0},end:{x:20,y:10,angleDeg:180},name:'名',subtitle:'補',fontSize:20,writing,label:{x:10,y:20}};
      drawTunnels(ctx,{division:4,cellMeters:8,cols:40,rows:40,paint:{},tunnels:[tunnel]},scale,40,40);const note=points['補'];values.push({writing,scale,name:points['名'],note,selected:hitTunnelLabel(ctx,tunnel,scale/4,scale,40,40,note)});
    }return values;
  });
  for(const result of results){expect(result.selected).toBe(true);if(result.writing==='vertical'){expect(result.note.x).toBeLessThan(result.name.x);expect(result.note.y).toBeCloseTo(result.name.y);}else{expect(result.note.x).toBeCloseTo(result.name.x);expect(result.note.y).toBeGreaterThan(result.name.y);}}
});
