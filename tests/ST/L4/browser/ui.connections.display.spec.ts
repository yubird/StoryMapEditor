/**
 * @file 階段と梯子の表示が出力先や画素密度にかかわらず壁と重ならないことを確認する。
 * @see [階段・梯子の配置](../../../../docs/specs/L5/editor.connections.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import {test,expect,type Page} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
/** 階段側面と梯子の角寄せを画面・PNG・DPR別に描画して検証する。@param fixture 画面 @returns 完了 */
async function display({page}:{page:Page}):Promise<void>{await page.goto('/');const result=await page.evaluate(
 /** 壁の色を保ち、グリッド外へ本体が伸びず、保存値を変更しないことを調べる。@param なし @returns 採色結果と画像 */
 async()=>{const mapPath='/src/features/map/document.ts',planPath='/src/features/floorplan/document.ts',renderPath='/src/features/floorplan/render.ts',levelsPath='/src/features/floorplan/levels.ts',gridPath='/src/utils/grid.ts';const{createDocument,addFacility}=await import(mapPath),{createFloorplan}=await import(planPath),{drawFloorplan}=await import(renderPath),{installConnection}=await import(levelsPath),{point,rectangle}=await import(gridPath);const doc=createDocument(),root=createFloorplan(doc,addFacility(doc,2,2),false);root.entrances=[];root.site=rectangle({x:0,y:0},{x:63,y:63});for(const at of root.site)root.floors[at]='wood';root.walls=[{id:'top',kind:'wall',start:point(8,8,4),end:point(16,8,4)},{id:'bottom',kind:'wall',start:point(8,12,4),end:point(16,12,4)},{id:'parent',kind:'wall',start:point(24,8,4),end:point(24,12,4)},{id:'side',kind:'wall',start:point(20,8,4),end:point(24,8,4)}];installConnection(root,{id:'stairs',kind:'stairs',stairKind:'steep',width:1,direction:'right',sourceLevel:1,target:2,origin:{x:2,y:2},previousFloors:{}});installConnection(root,{id:'ladder',kind:'ladder',stairKind:'steep',width:1,direction:'left',sourceLevel:1,target:2,origin:{x:6,y:2},parentWallId:'parent',previousFloors:{}});const before=JSON.stringify(root),canvas=document.createElement('canvas'),results=[];let png='';
 for(const ratio of [1,2])for(const grid of [true,false]){canvas.width=1024*ratio;canvas.height=640*ratio;const ctx=canvas.getContext('2d')!;ctx.setTransform(ratio,0,0,ratio,0,0);drawFloorplan(ctx,root,128,0,0,grid);
  /** 採色する。@param x 画面画素X @param y 画面画素Y @returns RGB */
  function pixel(x:number,y:number):number[]{return Array.from(ctx.getImageData(x*ratio,y*ratio,1,1).data).slice(0,3);}
  results.push({stairWall:pixel(338,260),stairBody:pixel(338,280),ladderWall:pixel(762,320),ladderSide:pixel(710,260),ladderBody:pixel(710,300),outside:pixel(632,323)});if(ratio===1&&!grid)png=canvas.toDataURL('image/png').split(',')[1];}
 return{results,unchanged:before===JSON.stringify(root),png};}
 );for(const pixels of result.results){expect(pixels.stairWall).toEqual([111,159,201]);expect(pixels.stairBody).toEqual([104,97,88]);expect(pixels.ladderWall).toEqual([111,159,201]);expect(pixels.ladderSide).toEqual([111,159,201]);expect(pixels.ladderBody).toEqual([104,97,88]);expect(pixels.outside).toEqual([184,115,59]);}expect(result.unchanged).toBe(true);await writeFile(pngPath('connection-display.png'),Buffer.from(result.png,'base64'));}
test('階段と角の梯子は壁を覆わず配置範囲内に収まり画面・PNG・高DPIで一致する',display);
