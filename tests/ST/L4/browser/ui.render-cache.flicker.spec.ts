/**
 * @file ブラシで塗った地域の画像生成を待つ間も、隣接する半透明の名称範囲がちらつかないことを確認する。
 * @see [描画キャッシュ・共通寸法](../../../../docs/specs/L4/ui.render-cache.md)
 */
import { test, expect, type Page } from '@playwright/test';
/** 編集セル以外の名称範囲が画像生成待ちと完成後で同じ画素を保つか調べる。@param fixture 画面 @returns 完了 */
async function stableRanges({ page }: { page: Page }): Promise<void> {
  await page.goto('/');
  for (const settings of [{scale:32,ratio:1},{scale:32,ratio:2},{scale:10.48576,ratio:2}]) {
    const result = await page.evaluate(compareFrames,settings);
    expect(result.pendingChanges).toBe(0); expect(result.finishedChanges).toBe(0); expect(result.canonicalChanges).toBe(0);
  }
}
/** 同じブロックの離れた位置を塗り、隣の半透明名称範囲の画素を比較する。@param settings 表示倍率と端末倍率 @returns 変更画素数 */
async function compareFrames(settings:{scale:number;ratio:number}) {
  const renderPath = '/src/features/canvas/render.ts', mapPath = '/src/features/map/document.ts', blockPath = '/src/features/canvas/map-blocks.ts', rasterPath = '/src/features/canvas/raster.ts';
  const { drawDocument } = await import(renderPath), { createDocument } = await import(mapPath), { invalidateMapCell } = await import(blockPath), { rasterIdle } = await import(rasterPath);
  const canvas = document.createElement('canvas'); canvas.id = 'map-canvas'; canvas.width = 512; canvas.height = 512; document.body.append(canvas); const ctx = canvas.getContext('2d')!, doc = createDocument(32,32), {scale,ratio}=settings, step=scale/4;ctx.setTransform(ratio,0,0,ratio,0,0);
  for (let y=0;y<64;y++) for (let x=0;x<64;x++) doc.paint[`${x},${y}`] = x%2 ? 'forest' : 'earth';
  const cells = []; for(let y=8;y<32;y++)for(let x=8;x<32;x++)cells.push(`${x},${y}`);
  doc.labels = [{id:'adjacent',name:'隣の範囲',cells,label:{X:4,Y:4,SX:0,SY:0},fontSize:18,showRange:true,translucent:true,fillColor:'#6eaaa9'}];
  /** 隣接範囲の画素を取得する。@param なし @returns RGBA */
  function pixels():Uint8ClampedArray{return ctx.getImageData(Math.ceil(9*step*ratio),Math.ceil(9*step*ratio),Math.floor(22*step*ratio),Math.floor(22*step*ratio)).data;}
  /** RGBAの変わった画素を数える。@param a 前 @param b 後 @returns 変更数 */
  function changed(a:Uint8ClampedArray,b:Uint8ClampedArray):number{let count=0;for(let i=0;i<a.length;i+=4)if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2]||a[i+3]!==b[i+3])count++;return count;}
  try {
    drawDocument(ctx,doc,scale,0,0,true);await rasterIdle();drawDocument(ctx,doc,scale,0,0,true);const baseline=pixels();
    let pendingChanges=0,finishedChanges=0;
    // 生成済み画像を連続で補修し、追加・変更・消去のどれでも隣接範囲を維持する。
    for(const material of ['water','forest',undefined,'earth'] as const){
      if(material)doc.paint['1,1']=material;else delete doc.paint['1,1'];invalidateMapCell(doc,'1,1');drawDocument(ctx,doc,scale,0,0,true);pendingChanges+=changed(baseline,pixels());
      await rasterIdle();drawDocument(ctx,doc,scale,0,0,true);finishedChanges+=changed(baseline,pixels());
    }
    const patched=ctx.getImageData(0,0,512,512).data, canonical=document.createElement('canvas');canonical.width=512;canonical.height=512;const reference=canonical.getContext('2d')!;reference.setTransform(ratio,0,0,ratio,0,0);
    drawDocument(reference,structuredClone(doc),scale,0,0,true);
    return {pendingChanges,finishedChanges,canonicalChanges:changed(patched,reference.getImageData(0,0,512,512).data)};
  }finally{canvas.remove();}
}
test('地域ブラシの生成待ちでも隣接する半透明名称範囲はちらつかない',stableRanges);
