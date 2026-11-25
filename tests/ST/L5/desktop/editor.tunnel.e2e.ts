import { enterRegionFromWorld, canvasPoint } from '../../../helpers/canvas.ts';
import { createDocument } from '../../../../src/features/map/document.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { packageMapDocument } from '../../../../src/features/persistence/package-file.ts';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { approveOpen, invokeMenu, quitApp, workRegionStore, focusPage } from '../../../helpers/desktop-editor.ts';

/** パッケージ版で隧道の保存と削除後の保存を確認する。@param なし @returns 完了 */
async function nativeTunnel():Promise<void>{
  const {point}=await import('../../../../src/utils/grid.ts');
  const doc=createDocument(32,32);for(let x=8;x<=48;x++)for(let y=12;y<=16;y++)doc.paint[`${x},${y}`]='road';
  doc.trackLines=[{id:'line',start:point(8,26,4),end:point(48,26,4)}];
  const directory=await mkdtemp(join(tmpdir(),'storymap-tunnel-')),path=join(directory,'tunnel.smepkg'),bytes=await encodeFixture(JSON.stringify(doc));await writeFile(path,bytes);
  const env:Record<string,string>={};for(const[key,value]of Object.entries(process.env))if(key!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[key]=value;
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try{
    const page=await application.firstWindow();await expect(page.locator('#empty-map')).toBeVisible();await focusPage(application,page);await application.evaluate(approveOpen,path);await application.evaluate(invokeMenu,'open');await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'隧道を設置',exact:true}).click();
    for(const x of [12,44])await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:(x+.5)/4,y:14.5/4})});
    const dot=await canvasPoint(page,{x:26.5/4,y:14.5/4}),box=(await page.locator('#map-canvas').boundingBox())!;await page.mouse.move(box.x+dot.x,box.y+dot.y);await page.mouse.down();await page.mouse.move(box.x+dot.x,box.y+dot.y+8,{steps:4});await page.mouse.up();
    const beforeGuide=await page.locator('#map-canvas').evaluate(/** 変更前のキャンバス画像を取得する。@param canvas 描画先 @returns 画像 */canvas=>(canvas as HTMLCanvasElement).toDataURL());
    const guide=await canvasPoint(page,{x:28.5/4,y:14.5/4});await page.mouse.move(box.x+guide.x,box.y+guide.y+6);await page.mouse.down();await page.mouse.move(box.x+guide.x,box.y+guide.y+8,{steps:4});await page.mouse.up();
    await expect.poll(/** ガイド操作後の画像を確認する。@param なし @returns 画像 */()=>page.locator('#map-canvas').evaluate(/** キャンバス画像を取得する。@param canvas 描画先 @returns 画像 */canvas=>(canvas as HTMLCanvasElement).toDataURL())).not.toBe(beforeGuide);
    await expect(page.getByRole('button',{name:'ガイドを確定',exact:true})).toBeEnabled();await page.getByRole('button',{name:'ガイドを確定',exact:true}).click();await expect(page.locator('#selection-info')).toContainText('隧道\n道路');await expect.poll(/** 保存メニューの同期を待つ。@param なし @returns 有効か */()=>application.evaluate(/** 保存メニューの状態を返す。@param electron Electron API @returns 有効か */({Menu})=>!!Menu.getApplicationMenu()?.getMenuItemById('save')?.enabled)).toBe(true);await application.evaluate(invokeMenu,'save');await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');await mkdir('output/tunnel-preview',{recursive:true});await writeFile('output/tunnel-preview/work-v8.0.smepkg',await readFile(path));const savedTunnel=packageMapDocument(await workRegionStore(new Blob([await readFile(path)])));expect(savedTunnel.tunnels).toHaveLength(1);
    await mkdir('output/tunnel-preview',{recursive:true});await page.screenshot({path:'output/tunnel-preview/native.png'});
    await page.getByRole('button',{name:'隧道を削除',exact:true}).click();
    await page.getByRole('button',{name:'隧道を設置',exact:true}).click();for(const x of [12,44])await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:(x+.5)/4,y:26.5/4})});
    await page.getByRole('button',{name:'選択',exact:true}).click();const portal=await canvasPoint(page,{x:44.5/4,y:26.5/4});await page.locator('#map-canvas').click({position:{x:portal.x,y:portal.y+7}});await expect(page.locator('#selection-info')).toContainText('隧道\n軌道');await page.keyboard.press('Delete');
    await application.evaluate(invokeMenu,'save');await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    const work=await WorkPackage.open(new Blob([await readFile(path)])), files=await work.copyFiles();expect(JSON.parse(new TextDecoder().decode(files.get('manifest.json'))).fileInfo.format).toEqual({formatVersion:8,subsetVersion:0});
  }finally{await application.evaluate(quitApp);await application.close();}
}

test('製品版で隧道を保存し削除後も通常保存できる',nativeTunnel);
