import { createEndpointTunnel } from '../../../../src/features/tunnel/endpoints.ts';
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
  for(let x=13;x<44;x++) for(let y=20;y<32;y++) doc.paint[`${x},${y}`]='mountain';
  doc.tunnels=[createEndpointTunnel({x:12.5,y:14.5},{x:44.5,y:14.5},12)];
  doc.trackLines=[{id:'line',start:point(8,26,4),end:point(22,26,4)}];
  const directory=await mkdtemp(join(tmpdir(),'storymap-tunnel-')),path=join(directory,'tunnel.smepkg'),bytes=await encodeFixture(JSON.stringify(doc));await writeFile(path,bytes);
  const env:Record<string,string>={};for(const[key,value]of Object.entries(process.env))if(key!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[key]=value;
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try{
    const page=await application.firstWindow();await expect(page.locator('#empty-map')).toBeVisible();await focusPage(application,page);await application.evaluate(approveOpen,path);await application.evaluate(invokeMenu,'open');await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'トンネルを設置',exact:true}).click();
    const canvas=page.locator('#map-canvas');
    /** 分割セル座標を押す。@param x 横位置 @param y 縦位置 @returns 完了 */
    async function click(x:number,y:number):Promise<void> { await canvas.click({position:await canvasPoint(page,{x:x/4,y:y/4})}); }
    await click(23.5,26.5); await expect(page.locator('#selection-info')).toContainText('始点の坑口');
    await click(44,26.5); await expect(page.locator('#selection-info')).toContainText('経路の下書き');
    const middle=await canvasPoint(page,{x:34/4,y:26.5/4}), bend=await canvasPoint(page,{x:34/4,y:22.5/4}), box=(await canvas.boundingBox())!;
    await page.mouse.move(box.x+middle.x,box.y+middle.y); await page.mouse.down();
    /** 制御点中央の実描画色を取得する。@param なし @returns RGB値 */
    async function bendColor(): Promise<number[]> {
      return canvas.evaluate(/** CSS座標を描画バッファへ換算する。@param node キャンバス @param at 制御点中心 @returns RGB値 */ (node: HTMLCanvasElement, at) => {
        const x = Math.floor(at.x * node.width / node.clientWidth), y = Math.floor(at.y * node.height / node.clientHeight);
        return Array.from(node.getContext('2d')!.getImageData(x, y, 1, 1).data.slice(0, 3));
      }, bend);
    }
    const highlight = [255, 212, 92], normal = [255, 255, 255];
    await page.mouse.move(box.x+bend.x,box.y+bend.y,{steps:6});
    await expect.poll(bendColor).toEqual(highlight);
    await page.mouse.up();
    await page.mouse.move(box.x+bend.x+8,box.y+bend.y);
    await expect.poll(bendColor).toEqual(normal);
    await page.mouse.move(box.x+bend.x+5,box.y+bend.y);
    await expect.poll(bendColor).toEqual(highlight);
    await page.mouse.move(box.x-1,box.y+bend.y);
    await expect.poll(bendColor).toEqual(normal);
    await page.mouse.move(box.x+bend.x,box.y+bend.y);
    await expect.poll(bendColor).toEqual(highlight);
    await page.screenshot({path:pngPath('tunnel-native.png')});
    const insert = await canvasPoint(page,{x:39/4,y:24.5/4});
    const crossing = await canvasPoint(page,{x:24/4,y:20/4});
    await page.mouse.move(box.x+insert.x,box.y+insert.y); await page.mouse.down();
    await page.mouse.move(box.x+crossing.x,box.y+crossing.y,{steps:5}); await page.mouse.up();
    await expect(page.locator('#status')).toContainText('経路が自身と交差または接触');
    await page.mouse.move(box.x+bend.x,box.y+bend.y);
    await expect.poll(bendColor).toEqual(highlight);
    await canvas.click({position:bend,button:'right'}); await expect(page.locator('#selection-info')).toContainText('経路の下書き');
    const endPortal = await canvasPoint(page,{x:44/4,y:26.5/4});
    const movedPortal = await canvasPoint(page,{x:44/4,y:30.5/4});
    /** 坑口の弧の中央が琥珀色か調べる。@param at 坑口の画面座標 @returns 琥珀色の画素があるか */
    async function highlightedPortal(at: {x:number;y:number}): Promise<boolean> {
      return canvas.evaluate(/** 坑口の中央付近を読み取る。@param node キャンバス @param point 坑口中心 @returns 強調色があるか */ (node: HTMLCanvasElement, point) => {
        const ratio = node.width/node.clientWidth, radius = Math.ceil(7*ratio);
        const pixels = node.getContext('2d')!.getImageData(Math.round(point.x*ratio)-radius,Math.round(point.y*ratio)-radius,radius*2,radius*2).data;
        for (let i=0;i<pixels.length;i+=4) if (pixels[i]===255 && pixels[i+1]===212 && pixels[i+2]===92) return true;
        return false;
      }, at);
    }
    await page.mouse.move(box.x+endPortal.x,box.y+endPortal.y-7);
    await expect.poll(highlightedPortal.bind(null,endPortal)).toBe(true);
    await page.mouse.down();
    await page.mouse.move(box.x+movedPortal.x,box.y+movedPortal.y-7,{steps:6});
    await expect.poll(highlightedPortal.bind(null,movedPortal)).toBe(true);
    await page.mouse.up();
    await expect.poll(highlightedPortal.bind(null,endPortal)).toBe(false);
    await page.mouse.move(box.x+movedPortal.x,box.y+movedPortal.y);
    await page.mouse.down();
    await page.mouse.move(box.x+movedPortal.x+32,box.y+movedPortal.y,{steps:4});
    await page.mouse.up();
    await expect(page.locator('#status')).toContainText('坑口を置けない');
    await page.mouse.move(box.x+movedPortal.x,box.y+movedPortal.y);
    await expect.poll(highlightedPortal.bind(null,movedPortal)).toBe(true);
    await page.keyboard.press('Escape'); await expect(page.getByRole('button',{name:'トンネルを設置',exact:true})).toHaveAttribute('aria-pressed','true');
    await page.keyboard.press('Escape'); await expect(page.getByRole('button',{name:'選択',exact:true})).toHaveAttribute('aria-pressed','true');
    await click(44.5,14.5); await expect(page.locator('#selection-info')).toContainText('トンネル');
    const beforeDeletion = await savedNativeDocument(application, path);
    expect(beforeDeletion.tunnels).toHaveLength(1); expect(beforeDeletion.paint['23,26']).toBe('mountain');
    await page.getByRole('button',{name:'トンネルを削除',exact:true}).click();
    const afterDeletion = await savedNativeDocument(application, path);
    expect(afterDeletion.tunnels === undefined ? [] : afterDeletion.tunnels).toEqual([]);
    await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
  }finally{await application.evaluate(quitApp);await application.close();}
}

test('製品版で山と線路から経路を下書きし、既存坑口の保存と削除ができる',nativeTunnel);
