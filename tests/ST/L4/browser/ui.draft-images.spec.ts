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
