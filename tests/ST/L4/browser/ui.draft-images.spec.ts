/**
 * @file 下書き画像が編集時の背景としてだけ表示されることを確認する。
 * @see [描画域仕様](../../../../docs/specs/L4/ui.drawing-area.md)
 */
import {test,expect} from '@playwright/test';

test('下書きは背景の上で透過し、通常・低倍率とも地形の下に描き、画像出力には描かない',/** 編集時の重なりと出力の画素を比較する。@param fixtures ブラウザ @returns 完了 */ async ({page})=>{
  await page.goto('/');
  const samples=await page.evaluate(/** 同じ地図を異なる条件で描画する。@param なし @returns 各画素 */ async ()=>{
    const render='/src/features/canvas/render.ts', model='/src/features/map/document.ts';
    const {drawDocument}=await import(render), {createDocument}=await import(model);
    const doc=createDocument(64,64,4);
    for(let y=8;y<40;y++)for(let x=8;x<40;x++)doc.paint[x+','+y]='water';
    const source=document.createElement('canvas');
    source.width=source.height=64;
    const origin=source.getContext('2d')!;
    origin.fillStyle='red';origin.fillRect(0,0,32,64);
    const layer={image:await createImageBitmap(source),placement:{x:0,y:0,baseWidth:64,scale:1,rotation:0,opacity:30}};
    const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
    const ctx=canvas.getContext('2d')!;
    const result=[];
    for(const scale of [1,8]){
      /** 描画条件を切り替えてセル中央の色を取得する。@param x 列 @param display 編集表示 @param draft 下書きあり @param filter 地形を薄くするか @returns 緑成分 */
      function green(x:number,display=true,draft=true,filter=false):number{
        drawDocument(ctx,doc,scale,0,0,display,undefined,undefined,undefined,filter?new Set(['water']):undefined,draft?layer:undefined);
        return ctx.getImageData(Math.floor((x+.5)*scale),Math.floor(4.5*scale),1,1).data[1];
      }
      result.push({empty:green(15),transparent:green(50),covered:green(4),plainCover:green(4,true,false),filtered:green(4,true,true,true),plain:green(15,true,false),output:green(15,false),plainOutput:green(15,false,false)});
    }
    layer.image.close();
    return result;
  });
  for(const s of samples){
    expect(s.empty).toBeLessThan(s.plain);
    expect(s.transparent).toBe(s.plain);
    expect(s.covered).toBe(s.plainCover);
    expect(s.filtered).toBeLessThan(s.covered);
    expect(s.filtered).toBeGreaterThan(s.empty);
    expect(s.output).toBe(s.plainOutput);
  }
});

test('ワールド・地域・間取りで種類別の透過とリセットを切り替えても下書きの不透明度を保つ',/** 下書きの有無で画素を比較する。@param fixtures ブラウザ @returns 完了 */ async ({page})=>{
  await page.goto('/');
  const results=await page.evaluate(/** 地形2種と床材2種を別々に切り替える。@param なし @returns 条件ごとの比較結果 */ async ()=>{
    const mapPath='/src/features/map/document.ts',planPath='/src/features/floorplan/document.ts',worldPath='/src/features/world/editing.ts';
    const renderPath='/src/features/canvas/render.ts',floorPath='/src/features/floorplan/render.ts',filterPath='/src/features/selection-filter/model.ts';
    const {createDocument,addFacility}=await import(mapPath),{createFloorplan}=await import(planPath),{worldState}=await import(worldPath);
    const {drawDocument}=await import(renderPath),{drawFloorplan}=await import(floorPath),filter=await import(filterPath);
    const region=createDocument(64,64), plan=createFloorplan(region,addFacility(region,40,40),false);
    const world=worldState({name:'試験',cols:64,rows:64,north:'top',cellKilometers:2,wideWorldApproved:false}).drawing;
    const canvas=document.createElement('canvas');canvas.width=canvas.height=384;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='red';ctx.fillRect(0,0,384,384);
    const layer={image:await createImageBitmap(canvas),placement:{x:0,y:0,baseWidth:12,scale:1,rotation:0,opacity:30}};
    const samples=[];
    for (const [mode,doc] of [['world',world],['region',region],['floorplan',plan]] as const) {
      const floor=mode==='floorplan',keys=floor?['floor-wood','floor-tatami']:['water','forest'];
      for(let y=2*doc.division;y<6*doc.division;y++) for(let x=2*doc.division;x<8*doc.division;x++){
        const first=x<5*doc.division;
        if(floor)doc.floors[x+','+y]=first?'wood':'tatami';
        else doc.paint[x+','+y]=first?'water':'forest';
      }
      /** 空白と塗りつぶしの中央を採色する。@param draft 下書きあり @returns 緑成分 */
      function sample(draft:boolean):number[]{
        const hidden=filter.displayExcluded.size?filter.displayExcluded:undefined, image=draft?layer:undefined;
        if(floor)drawFloorplan(ctx,doc,32,0,0,true,undefined,undefined,undefined,[],{},undefined,undefined,undefined,undefined,false,hidden,image);
        else drawDocument(ctx,doc,32,0,0,true,undefined,undefined,undefined,hidden,image);
        return [3,6,9].map(/** グリッド線を避ける。@param x 列 @returns 緑成分 */ x=>ctx.getImageData(x*32+12,108,1,1).data[1]);
      }
      filter.resetSelectionFilter();
      const original=sample(true);
      for (const off of [[],[keys[0]],[keys[1]],keys]) {
        const restore=filter.beginDraftFilter(new Set(off));
        const shown=sample(true),plain=sample(false);
        restore();
        filter.excluded.add(keys[0]);
        const normal=sample(true);
        filter.resetSelectionFilter();
        samples.push({mode,off,keys,shown,plain,original,normal,reset:sample(true)});
      }
    }
    layer.image.close();
    return samples;
  });
  for (const s of results) {
    expect(s.reset,s.mode).toEqual(s.original);
    expect(s.shown[2]).toBe(s.original[2]);
    expect(s.shown[2]).toBeLessThan(s.plain[2]);
    expect(s.normal[1]).toBe(s.original[1]);
    expect(s.normal[0]).not.toBe(s.original[0]);
    for (const [i,key] of s.keys.entries()) {
      if(s.off.includes(key))expect(s.shown[i],s.mode+' '+key).toBeLessThan(s.plain[i]);
      else expect(s.shown[i],s.mode+' '+key).toBe(s.plain[i]);
    }
  }
});
