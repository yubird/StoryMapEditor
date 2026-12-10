import { pngPath } from '../../../helpers/evidence.ts';
import { enterRegionFromWorld, canvasPoint } from '../../../helpers/canvas.ts';
import { createDocument } from '../../../../src/features/map/document.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { approveOpen, invokeMenu, quitApp, savedNativeDocument, focusPage } from '../../../helpers/desktop-editor.ts';

/** パッケージ版でトンネルの保存と削除後の保存を確認する。@param なし @returns 完了 */
async function nativeTunnel():Promise<void>{
  const {point}=await import('../../../../src/utils/grid.ts');
  const doc=createDocument(32,32);for(let x=8;x<=48;x++)for(let y=12;y<=16;y++)doc.paint[`${x},${y}`]='road';
  doc.trackLines=[{id:'line',start:point(8,26,4),end:point(48,26,4)}];
  const directory=await mkdtemp(join(tmpdir(),'storymap-tunnel-')),path=join(directory,'tunnel.smepkg'),bytes=await encodeFixture(JSON.stringify(doc));await writeFile(path,bytes);
  const env:Record<string,string>={};for(const[key,value]of Object.entries(process.env))if(key!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[key]=value;
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try{
    const page=await application.firstWindow();await expect(page.locator('#empty-map')).toBeVisible();await focusPage(application,page);await application.evaluate(approveOpen,path);await application.evaluate(invokeMenu,'open');await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'トンネルを設置',exact:true}).click();
    for(const x of [12,44])await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:(x+.5)/4,y:14.5/4})});
    await expect(page.locator('#selection-info')).toHaveText('トンネル');
    const beforeDeletion = await savedNativeDocument(application, path);
    expect(beforeDeletion.tunnels).toHaveLength(1);
    await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    await page.screenshot({path:pngPath('tunnel-native.png')});
    await page.getByRole('button',{name:'トンネルを削除',exact:true}).click();
    await page.getByRole('button',{name:'トンネルを設置',exact:true}).click();for(const x of [12,44])await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:(x+.5)/4,y:26.5/4})});
    await page.getByRole('button',{name:'選択',exact:true}).click();const portal=await canvasPoint(page,{x:44.5/4,y:26.5/4});await page.locator('#map-canvas').click({position:{x:portal.x,y:portal.y+7}});await expect(page.locator('#selection-info')).toHaveText('トンネル');await page.keyboard.press('Delete');
    const afterDeletion = await savedNativeDocument(application, path);
    expect(afterDeletion.tunnels === undefined ? [] : afterDeletion.tunnels).toEqual([]);
    await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
  }finally{await application.evaluate(quitApp);await application.close();}
}

test('製品版でトンネルを保存し削除後も通常保存できる',nativeTunnel);
