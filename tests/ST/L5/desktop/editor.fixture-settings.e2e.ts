/**
 * @file 製品版で標準建具を配置し、確認画面で変えた設定を保存して復元できることを確認する。
 * @see [戸・窓の配置と設定](../../../../docs/specs/L5/editor.fixtures.md)
 */
import { enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { encodeFixture, decodeFixture, makeTestFixture as makeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { approveSave, invokeMenu, quitApp, resetNativeView } from '../../../helpers/desktop-editor.ts';

/** 新建具の標準設置・右ペイン設定・塀上の戸・保存復元を製品版で確認する。@param なし @returns 完了 */
async function nativeFixtureSettings():Promise<void>{
  const {point}=await import('../../../../src/utils/grid.ts');
  const env:Record<string,string>={};for(const [name,value] of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  const directory=await mkdtemp(join(tmpdir(),'storymap-fixtures-')),path=join(directory,'fixtures.smepkg');
  try{
    const page=await application.firstWindow(),doc=createDocument(32,32),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,true);facility.floorplan=plan;plan.entrances=[];
    plan.walls=[{id:'window-wall',kind:'wall',start:point(4,8,4),end:point(28,8,4)},{id:'door-wall',kind:'wall',start:point(4,16,4),end:point(28,16,4)},{id:'gate-fence',kind:'fence',start:point(4,24,4),end:point(28,24,4)}];
    plan.fixtures=[makeFixture(plan.walls[2],4,'door',4,4)];
    await page.locator('#file').setInputFiles({name:'current-fixtures.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
    await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    await page.locator('#map-canvas').click({position:{x:112,y:112}});await page.getByRole('button',{name:'間取りを編集',exact:true}).click();await expect(page.locator('#plan-tools')).toBeVisible();await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    await expect(page.locator('[data-plan-tool=gate]')).toHaveCount(0);await expect(page.locator('#fixture-material-menu')).toHaveCount(0);
    /** 分割セル位置をクリックする。@param x 横 @param y 縦 @returns 完了 */
    async function click(x:number,y:number):Promise<void>{await page.locator('#map-canvas').click({position:{x:32+x*8,y:32+y*8}});}
    /** 分割セル位置間をドラッグする。@param a 始点 @param b 終点 @returns 完了 */
    async function drag(a:number[],b:number[]):Promise<void>{const box=(await page.locator('#map-canvas').boundingBox())!;await page.mouse.move(box.x+32+a[0]*8,box.y+32+a[1]*8);await page.mouse.down();await page.mouse.move(box.x+32+b[0]*8,box.y+32+b[1]*8,{steps:8});await page.mouse.up();}
    await page.getByRole('button',{name:'窓',exact:true}).click();await drag([8,8],[12,8]);
    await page.getByRole('button',{name:'戸',exact:true}).click();await drag([8,16],[12,16]);await drag([16,24],[20,24]);
    await page.locator('#plan-tools').getByRole('button',{name:'選択',exact:true}).click();await click(10,8);
    await page.getByRole('button',{name:'建具を設定',exact:true}).click();let dialog=page.getByRole('dialog',{name:'建具を設定'});
    await expect(dialog.getByRole('img',{name:'窓の正面図'})).toBeVisible();await expect(dialog.getByRole('switch', { name: '雨戸機構あり', exact: true })).toBeChecked();
    await dialog.getByRole('switch', { name: '雨戸機構あり', exact: true }).press('Space');await dialog.getByRole('button',{name:'確定',exact:true}).click();
    await click(10,16);await page.getByRole('button',{name:'建具を設定',exact:true}).click();dialog=page.getByRole('dialog',{name:'建具を設定'});
    await expect(dialog.getByRole('img',{name:'戸の正面図'})).toBeVisible();await dialog.getByRole('button',{name:'標準的な木戸',exact:true}).click();await dialog.getByRole('button',{name:'プリセットを適用'}).click();await dialog.getByRole('button',{name:'確定',exact:true}).click();
    await application.evaluate(approveSave,path);await application.evaluate(invokeMenu,'save');await expect(page.locator('.region-modified')).toBeHidden();
    const saved=JSON.parse((await decodeFixture(await readFile(path))).toString()),fixtures=saved.facilities[0].floorplan.fixtures;
    expect(fixtures).toHaveLength(4);for(const item of fixtures)expect(item).not.toHaveProperty('fixtureVersion');
    expect(fixtures[1].kind).toBe('window');expect(fixtures[1].configuration).toMatchObject({sillHeightCm:80,openingHeightCm:60,treatment:'materials'});expect(fixtures[1].shutters).toBe(false);expect(fixtures[1]).not.toHaveProperty('shutterState');
    expect(fixtures[2].configuration).toMatchObject({sillHeightCm:0,openingHeightCm:180,treatment:'materials'});
    await page.locator('#file').setInputFiles({name:'normalized.smepkg',mimeType:'application/x-smepkg',buffer:await readFile(path)});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);
    await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);await page.locator('#map-canvas').click({position:{x:112,y:112}});await page.getByRole('button',{name:'間取りを編集',exact:true}).click();await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    await click(10,8);await page.getByRole('button',{name:'建具を設定',exact:true}).click();dialog=page.getByRole('dialog',{name:'建具を設定'});await expect(dialog.getByRole('switch', { name: '雨戸機構あり', exact: true })).not.toBeChecked();await dialog.getByRole('button',{name:'キャンセル',exact:true}).click();
  }finally{await application.evaluate(quitApp);await application.close();}
}

test('標準建具の配置・確認画面での変更・保存復元',nativeFixtureSettings);
