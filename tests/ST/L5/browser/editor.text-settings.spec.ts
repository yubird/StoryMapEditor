import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { selectFacility, selectCanvasAt, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { parseMapModel } from '../../../../src/features/persistence/files.ts';
import { point } from '../../../../src/utils/grid.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import type { MapDocument } from '../../../../src/models/map.ts';
/** 保存結果を検証する。@param page 画面 @returns 文書 */
async function saved(page:Page):Promise<MapDocument>{const pending=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();return parseMapModel((await decodeFixture(await readFile((await(await pending).path())!))).toString());}
/** 行き先の選択・右ペイン・常時表示・上下左右・フォント・移動・保存を検証する。@param fixture 画面 @returns 完了 */
async function directions({page}:{page:Page}):Promise<void>{
  const doc=createDocument(16,16);for(let y=8;y<40;y++)for(let x=8;x<40;x++)doc.paint[`${x},${y}`]='street';doc.directions=[{id:'exit:west',name:'板倉宿を経てさらに西国の街々へ',position:point(16.5,16.5,4),warning:false}];
  await page.goto('/');await page.locator('#file').setInputFiles({name:'exit.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);
  const canvas=page.locator('#map-canvas');await canvas.click({position:{x:164,y:164}});await expect(page.locator('#selection-info')).toContainText(`行き先：${doc.directions[0].name}`);await expect(page.locator('#selection-details')).toContainText('X=4 SX=0.5');
  const actions = page.locator('#selection-actions'), dialog = page.getByRole('dialog');
  const settings = actions.getByRole('button', { name: '表示を設定', exact: true });
  const toggle = dialog.getByRole('switch', { name: '行き先を常に表示', exact: true });
  await expect(actions.locator('wa-button')).toHaveText(['表示を設定', '行き先を削除']);
  const north = await page.getByRole('button', { name: '北の向きを選択', exact: true }).boundingBox();
  const northLabel = await page.locator('.inspector label:has(#north)').boundingBox();
  expect(north!.x - northLabel!.x).toBeCloseTo(8);
  await settings.click();
  await expect(dialog.locator('h3.section-heading')).toHaveText('行き先');
  await expect(toggle).not.toBeChecked();
  await dialog.getByLabel('名称', { exact: true }).fill('津山往来から遥かな城下町まで省略しない行き先');
  await toggle.press('Space');
  const gap = dialog.getByRole('spinbutton', { name: 'オフセット量' });
  await expect(gap).toHaveValue('0');
  for (const invalid of ['-1', '11', '2.5']) {
    await gap.fill(invalid);
    await dialog.getByRole('button', { name: '確定', exact: true }).click();
    await expect(dialog).toBeVisible();
  }
  await gap.fill('9');
  await gap.hover();
  await page.mouse.wheel(0, -100);
  await expect(gap).toHaveValue('10');
  await page.mouse.wheel(0, -100);
  await expect(gap).toHaveValue('10');
  await page.mouse.wheel(0, 100);
  await expect(gap).toHaveValue('9');
  await expect(dialog.getByLabel('フォントサイズ（8〜72）')).toHaveValue('20');
  await dialog.getByLabel('フォントサイズ（8〜72）').fill('28');
  for (const side of ['上', '左', '右', '下']) await selectChoice(dialog.getByLabel('表示位置', { exact: true }), side);
  await selectChoice(dialog.getByLabel('文字方向', { exact: true }), '縦書き');
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await page.locator('#undo').click();
  await selectCanvasAt(page, { x: 4.125, y: 4.125 });
  await settings.click();
  await expect(dialog.getByLabel('名称')).toHaveValue(doc.directions[0].name);
  await expect(toggle).not.toBeChecked();
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await page.locator('#redo').click();
  let result = await saved(page);
  expect(result.directions[0]).toMatchObject({ labelGap: 9, showLabel: true, fontSize: 28, labelSide: 'bottom', writing: 'vertical' });
  const box=(await canvas.boundingBox())!;await page.mouse.move(box.x+164,box.y+164);await page.mouse.down();await page.mouse.move(box.x+196,box.y+164,{steps:3});await page.mouse.up();await expect(page.locator('#selection-details')).toContainText('X=5 SX=0.5');
  await page.locator('#undo').click();await selectCanvasAt(page, { x: 4.125, y: 4.125 });await expect(page.locator('#selection-details')).toContainText('X=4 SX=0.5');
  result = await saved(page); await page.reload();
  await page.locator('#file').setInputFiles({ name: 'roundtrip.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(result)) });
  await enterRegionFromWorld(page); await selectCanvasAt(page, { x: 4.125, y: 4.125 });
  await settings.click(); await expect(gap).toHaveValue('9'); await expect(toggle).toBeChecked(); await expect(dialog.getByLabel('表示位置', { exact: true })).toHaveValue('下');
  await expect(dialog.getByLabel('文字方向', { exact: true })).toHaveValue('縦書き'); await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await page.screenshot({path:pngPath('direction-label-settings.png')});
  await actions.getByRole('button', { name: '行き先を削除' }).click(); expect((await saved(page)).directions).toEqual([]);
  await page.locator('#undo').click(); expect((await saved(page)).directions).toEqual(result.directions);
}
/** 両モードで範囲の新しい初期値と補足の編集・保存・Undoを検証する。@param fixture 画面 @returns 完了 */
async function subtitles({page}:{page:Page}):Promise<void>{
  for(const floor of [false,true]){
    const doc=createDocument(16,16),facility=addFacility(doc,2,2);facility.floorplan=createFloorplan(doc,facility,false);facility.floorplan.entrances=[];
    await page.goto('/');await page.locator('#file').setInputFiles({name:'subtitle.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);
    if(floor){await selectFacility(page, facility, doc.division);await enterFloorplan(page);}
    await page.locator('#stage').evaluate(resetView,VIEW_MARGIN);await page.getByRole('button', { name:'名称範囲を置く', exact:true }).click();
    await page.locator('#map-canvas').click({ position:{ x:190, y:190 } });
    const dialog=page.getByRole('dialog');await expect(dialog.getByLabel(`フォントサイズ（${floor ? 4 : 8}〜72）`)).toHaveValue(floor ? '16' : '20');await expect(dialog.getByRole('switch', { name: '名称範囲を常に表示', exact: true })).toBeChecked();await expect(dialog.getByRole('switch', { name: '半透明', exact: true })).not.toBeChecked();await dialog.getByLabel('名称',{exact:true}).fill('信濃屋');await dialog.getByLabel('補足',{exact:true}).fill('神通具');await dialog.getByRole('button',{name:'確定',exact:true}).click();
    let result=await saved(page),label=(floor?result.facilities[0].floorplan!.labels!:result.labels)[0];expect(label).toMatchObject({name:'信濃屋',subtitle:'神通具',fontSize:floor?16:20,showRange:true,translucent:false});
    await selectCanvasAt(page, { x: label.label.X + label.label.SX / 4, y: label.label.Y + label.label.SY / 4 });await expect(page.locator('#selection-info')).toContainText('名称範囲：信濃屋（神通具）');await page.getByRole('button',{name:'表示を設定',exact:true}).click();await dialog.getByLabel('補足',{exact:true}).fill('');await dialog.getByRole('button',{name:'確定',exact:true}).click();await expect(page.locator('#selection-info')).toContainText('名称範囲：信濃屋');await expect(page.locator('#selection-info')).not.toContainText('（）');result=await saved(page);expect((floor?result.facilities[0].floorplan!.labels!:result.labels)[0].subtitle).toBe('');
    await page.locator('#undo').click();result=await saved(page);expect((floor?result.facilities[0].floorplan!.labels!:result.labels)[0].subtitle).toBe('神通具');await page.screenshot({path:pngPath(`subtitle-${floor?'plan':'map'}.png`)});
  }
}
/** 原点へ表示を戻す。@param stage 領域 @param margin 余白 @returns なし */
function resetView(stage:HTMLElement,margin:number):void{stage.scrollLeft=margin;stage.scrollTop=margin;}
/** 全文ラベルと補足の文字サイズ・位置を実Canvas命令で確認する。@param fixture 画面 @returns 完了 */
async function drawing({page}:{page:Page}):Promise<void>{await page.goto('/');const result=await page.evaluate(drawText);expect(result.title).toMatchObject({font:'500 20px system-ui, sans-serif',text:'信濃屋'});expect(result.subtitle).toMatchObject({font:'500 12px system-ui, sans-serif',text:'神通具'});expect(result.subtitle.y-result.title.y).toBe(20);expect(result.directions).toHaveLength(4);for(const value of result.directions)expect(value.text).toBe(result.fullName);expect(result.vertical).toHaveLength(16);for(let i=0;i<4;i++){const chars=result.vertical.slice(i*4,i*4+4);expect(chars.map(charText).join('')).toBe('板倉宿へ');expect(chars[3].y-chars[0].y).toBe(60);expect(chars[3].x).toBe(chars[0].x);}
  /** 描画文字を取り出す。@param value 命令 @returns 文字 */
  function charText(value:{text:string}):string{return value.text;}
}
/** 描画文字を記録し、行き先が省略されないことも確認する。@param なし @returns 描画命令 */
async function drawText(){
  const renderPath='/src/features/canvas/render.ts',directionPath='/src/features/directions/appearance.ts';const {drawLabel}=await import(renderPath),{drawDirectionName}=await import(directionPath);const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')!,calls:Array<{text:string;font:string;x:number;y:number}>=[],original=ctx.fillText.bind(ctx);
  /** テキスト命令を記録する。@param text 文字 @param x 横 @param y 縦 @returns なし */
  function record(text:string,x:number,y:number):void{const at=ctx.getTransform().transformPoint({x,y});calls.push({text,font:ctx.font,x:at.x,y:at.y});original(text,x,y);}
  ctx.fillText=record;drawLabel(ctx,'信濃屋',{X:2,Y:2,SX:0,SY:0},20,{x:0,y:0,width:40,height:40},{division:4},32,0,0,'horizontal','神通具');const title=calls[0],subtitle=calls[1],fullName='遠く離れた街道を経てさらに先の城下まで省略しない行き先';
  for(const side of ['top','bottom','left','right'] as const)drawDirectionName(ctx,{id:'marker',name:fullName,position:{X:0,Y:0,SX:0,SY:0},warning:false,showLabel:true,fontSize:20,labelSide:side},32,100,100);
  const directions=calls.slice(2);calls.length=0;for(const side of ['top','bottom','left','right'] as const)drawDirectionName(ctx,{id:'vertical',name:'板倉宿へ',position:{X:0,Y:0,SX:0,SY:0},warning:false,showLabel:true,fontSize:20,labelSide:side,writing:'vertical'},32,100,100);
  return{title,subtitle,fullName,directions,vertical:calls};
}
/** 四方向の追加間隔を、実Canvas上の文字の移動量で検証する。@param fixture ブラウザ @returns 完了 */
async function markerSpacing({page}: {page: Page}): Promise<void> {
  await page.goto('/');
  const offsets = await page.evaluate(measureGaps);
  for (const { dx, dy, side, scale } of offsets) {
    const gap = 7.5 * scale / 32;
    expect(dx).toBeCloseTo(side === 'left' ? -gap : side === 'right' ? gap : 0);
    expect(dy).toBeCloseTo(side === 'top' ? -gap : side === 'bottom' ? gap : 0);
  }
}
/** 追加間隔だけを変えたときの描画座標の差を返す。@param なし @returns 方向・倍率別の差 */
async function measureGaps() {
  const path = '/src/features/directions/appearance.ts', {drawDirectionName} = await import(path);
  const ctx = document.createElement('canvas').getContext('2d')!, offsets = [];
  let first = new DOMPoint();
  ctx.fillText = record;
  /** 文字の中心を描画座標へ変換する。@param text 文字 @param x 横 @param y 縦 @returns なし */
  function record(text: string, x: number, y: number): void { first = ctx.getTransform().transformPoint({ x, y }); }
  for (const scale of [16,32,64]) for (const side of ['left','right','top','bottom']) for (const writing of ['horizontal','vertical']) {
    const marker = { name:'旗', showLabel:true, writing, labelSide:side, labelGap:0 };
    drawDirectionName(ctx, marker, scale, 90, 120);
    const from = first;
    drawDirectionName(ctx, {...marker,labelGap:7.5}, scale, 90, 120);
    offsets.push({scale, side, dx:first.x-from.x, dy:first.y-from.y});
  }
  return offsets;
}
test('点の名称は追加間隔に応じて指定側だけに移動する', markerSpacing);
test('行き先の選択と右ペイン表示設定・移動・保存・Undo',directions);
test('両モードの新規名称範囲の既定値・補足・保存・Undo',subtitles);
test('名称20と次行補足12、行き先全文の四方向表示',drawing);
/** 施設の補足入力・消去・Undo・保存を検証する。@param fixture 画面 @returns 完了 */
async function facilitySubtitle({page}:{page:Page}):Promise<void>{
  const doc=createDocument(16,16),facility=addFacility(doc,2,2);await page.goto('/');await page.locator('#file').setInputFiles({name:'facility.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);await selectFacility(page, facility, doc.division);
  await page.getByRole('button',{name:'表示を設定',exact:true}).click();let dialog=page.getByRole('dialog');await dialog.getByLabel('名称',{exact:true}).fill('信濃屋');await dialog.getByLabel('補足',{exact:true}).fill('神通具');await dialog.getByRole('button',{name:'確定',exact:true}).click();let result=await saved(page);expect(result.facilities[0]).toMatchObject({name:'信濃屋',subtitle:'神通具'});
  await expect(page.locator('#selection-info')).toContainText('施設：信濃屋（神通具）');
  await page.getByRole('button',{name:'表示を設定',exact:true}).click();dialog=page.getByRole('dialog');await expect(dialog.getByLabel('補足',{exact:true})).toHaveValue('神通具');await dialog.getByLabel('補足',{exact:true}).fill('');await dialog.getByRole('button',{name:'確定',exact:true}).click();expect((await saved(page)).facilities[0].subtitle).toBe('');await page.locator('#undo').click();result=await saved(page);expect(result.facilities[0].subtitle).toBe('神通具');
  await page.reload();await page.locator('#file').setInputFiles({name:'roundtrip.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(result))});await enterRegionFromWorld(page);await selectFacility(page, facility, doc.division);await page.getByRole('button',{name:'表示を設定',exact:true}).click();await expect(page.getByRole('dialog').getByLabel('補足',{exact:true})).toHaveValue('神通具');
}
test('施設の名称補足・消去・Undo・再読込',facilitySubtitle);
/** 駅名と補足の全文表示と、横書き・縦書きの実形状重なりを確認する。@param fixture 画面 @returns 完了 */
async function stationOverflow({page}:{page:Page}):Promise<void>{await page.goto('/');const result=await page.evaluate(checkStationOverflow);expect(result.station).toBe('新屋敷町停留場');expect(result.note).toBe('東側乗り換え口');expect(result.vertical).toBe('新屋敷町停留場東側乗り換え口');expect(result.facility).toBe('…');expect(result.hiddenHit).toBe(false);expect(result.zoomHit).toBe(false);expect(result.partial).toBe(true);expect(result.detached).toBe(false);expect(result.verticalPartial).toBe(true);expect(result.verticalDetached).toBe(false);expect(result.hit).toBe(true);}
/** 共通描画と駅名称の位置判定を実Canvasで検証する。@param なし @returns 検証結果 */
async function checkStationOverflow(){
  const renderPath='/src/features/canvas/render.ts',geometryPath='/src/features/placed-assets/station-label.ts';const {drawPlacedLabels}=await import(renderPath),{stationLabelBounds,stationLabelOverlaps,stationLabelAt}=await import(geometryPath);const ctx=document.createElement('canvas').getContext('2d')!,texts:string[]=[];
  /** 描画された文字を記録する。@param text 文字 @returns なし */
  function record(text:string):void{texts.push(text);}ctx.fillText=record;
  const station={id:'station',kind:'station',writing:'horizontal',name:'新屋敷町停留場',subtitle:'東側乗り換え口',origin:{X:2,Y:2,SX:0,SY:0},label:{X:2,Y:2,SX:2,SY:2},cells:['0,0','1,0','2,0','3,0','0,1','0,2','0,3'],fontSize:20,entrances:[],brushed:true,appeared:true};drawPlacedLabels(ctx,{division:4,facilities:[station]},32,0,0);const [stationText,note]=texts;texts.length=0;drawPlacedLabels(ctx,{division:4,facilities:[{...station,kind:'facility'}]},32,0,0);
  const b=stationLabelBounds(station,4)[0],half=b.width/2,partial=stationLabelOverlaps(station,4,{x:12+half-.1,y:8.5}),detached=stationLabelOverlaps(station,4,{x:12+half+.1,y:8.5}),hit=stationLabelAt(station,4,{x:b.x+.1,y:b.y+.1});const hiddenHit=stationLabelAt(station,4,{x:b.x+b.width+.1,y:b.y+.1}),zoomHit=stationLabelAt(station,4,{x:10,y:10},8);const facility=texts[0];texts.length=0;station.writing='vertical';drawPlacedLabels(ctx,{division:4,facilities:[station]},32,0,0);const v=stationLabelBounds(station,4)[0],verticalPartial=stationLabelOverlaps(station,4,{x:8.5,y:12+v.height/2-.1}),verticalDetached=stationLabelOverlaps(station,4,{x:8.5,y:12+v.height/2+.1});return{station:stationText,facility,note,vertical:texts.join(''),partial,detached,verticalPartial,verticalDetached,hit,hiddenHit,zoomHit};
}
test('駅名と補足を全文表示し、枠外の文字を含めて選択と部分重なりを判定する',stationOverflow);

test('既存の小数オフセットは他の設定だけを変えても保存値を保つ', /** 現行形式の数値を入力制限で丸めないことを確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = createDocument(16, 16);
  doc.paint['16,16'] = 'street';
  doc.directions.push({ id: 'direction:gap', name: '東口', position: point(16.5, 16.5, 4), warning: false, labelGap: 12.5 });
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'gap.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) });
  await enterRegionFromWorld(page);
  await selectCanvasAt(page, { x: 4.125, y: 4.125 });
  await page.getByRole('button', { name: '表示を設定', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('spinbutton', { name: 'オフセット量' })).toHaveAttribute('placeholder', '12.5');
  await dialog.getByLabel('名称', { exact: true }).fill('西口');
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  expect((await saved(page)).directions[0]).toMatchObject({ name: '西口', labelGap: 12.5 });
});
