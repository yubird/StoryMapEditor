/**
 * @file 製品版でドラッグ配置した階段の幅と梯子の親壁が作品に保存されることを確認する。
 * @see [階段・梯子の配置](../../../../docs/specs/L5/editor.connections.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { approveSave, invokeMenu, quitApp } from '../../../helpers/desktop-editor.ts';

/** 製品版で新階段・壁付属梯子のドラッグ配置と可変幅保存を検証する。@param なし @returns 完了 */
async function nativeConnectionLayout():Promise<void>{
 const{point,rectangle}=await import('../../../../src/utils/grid.ts'),{selectFacility,enterFloorplan,canvasPoint}=await import('../../../helpers/canvas.ts'),env:Record<string,string>={};for(const[name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env}),directory=await mkdtemp(join(tmpdir(),'storymap-layout-')),path=join(directory,'layout.smepkg');
 try{const page=await application.firstWindow(),doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:63,y:63});for(const at of plan.site)plan.floors[at]='wood';plan.walls=[{id:'native-parent',kind:'wall',start:point(8,8,4),end:point(8,40,4)}];await page.locator('#file').setInputFiles({name:'layout.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await selectFacility(page,facility,doc.division);await enterFloorplan(page);
  /** 基準座標でドラッグする。@param a 始点 @param b 終点 @returns 完了 */
  async function drag(a:number[],b:number[]):Promise<void>{const from=await canvasPoint(page,{x:a[0],y:a[1]}),to=await canvasPoint(page,{x:b[0],y:b[1]}),box=(await page.locator('#map-canvas').boundingBox())!;await page.mouse.move(box.x+from.x,box.y+from.y);await page.mouse.down();await page.mouse.move(box.x+to.x,box.y+to.y,{steps:8});await page.mouse.up();}
  await page.getByRole('button',{name:'階段',exact:true}).click();await page.getByRole('button',{name:'上層へ',exact:true}).click();await drag([4.25,5.25],[7.25,5.25]);await selectChoice(page.getByLabel('配置幅（m）',{exact:true}), '1.25');await page.getByRole('button',{name:'設置を確定',exact:true}).click();await page.getByRole('button',{name:'梯子',exact:true}).click();await drag([2,3],[2.5,3]);await selectChoice(page.getByLabel('配置幅（m）',{exact:true}), '0.5');await page.getByRole('button',{name:'設置を確定',exact:true}).click();await application.evaluate(approveSave,path);await application.evaluate(invokeMenu,'save');await expect(page.locator('.region-modified')).toBeHidden();const result=JSON.parse((await decodeFixture(await readFile(path))).toString()).facilities[0].floorplan;expect(result.connections).toHaveLength(2);expect(result.connections[0]).toMatchObject({width:1.25,stairKind:'standard',origin:{x:4.25,y:4.75}});expect(result.connections[1]).toMatchObject({width:.5,parentWallId:'native-parent'});await page.screenshot({path:pngPath('native-connection-layout.png')});
 }finally{await application.evaluate(quitApp);await application.close();}
}

test('製品版で階段と壁付属梯子をドラッグ設置して可変幅と親壁を保存する',nativeConnectionLayout);
