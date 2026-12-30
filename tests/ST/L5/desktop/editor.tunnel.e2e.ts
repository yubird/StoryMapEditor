/**
 * @file 製品版で山のトンネルを編集し、坑口の変更を保存できることを確認する。
 * @see [地域のトンネル編集](../../../../docs/specs/L5/editor.tunnel.md)
 */
import { createEndpointTunnel, setTunnelPath } from '../../../../src/features/tunnel/endpoints.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { enterRegionFromWorld, clickSubdivision, canvasPoint } from '../../../helpers/canvas.ts';
import { createDocument } from '../../../../src/features/map/document.ts';
import { parseMapModel } from '../../../../src/features/persistence/map-reader.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { approveOpen, invokeMenu, quitApp, savedNativeDocument, focusPage } from '../../../helpers/desktop-editor.ts';

/** パッケージ版でトンネルの保存と削除後の保存を確認する。@param なし @returns 完了 */
async function nativeTunnel():Promise<void>{
  const {point}=await import('../../../../src/utils/grid.ts');
  const doc=createDocument(32,32);for(let x=12;x<44;x++)for(let y=12;y<=16;y++)doc.paint[`${x},${y}`]='mountain';
  for(let x=13;x<44;x++) for(let y=20;y<32;y++) doc.paint[`${x},${y}`]='mountain';
  const tunnel = createEndpointTunnel({x:12,y:14.5}, {x:44,y:14.5}, 12);
  setTunnelPath(tunnel, [tunnel.start, {x:20,y:14.5}, {x:28,y:13.5}, {x:36,y:14.5}, tunnel.end]);
  tunnel.portalSize = '中'; tunnel.name = 'トンネル'; tunnel.subtitle = '備考'; doc.tunnels = [tunnel];
  doc.trackLines=[{id:'line',start:point(8,26,4),end:point(22,26,4)}];
  const directory=await mkdtemp(join(tmpdir(),'storymap-tunnel-')),path=join(directory,'tunnel.smepkg'),bytes=await encodeFixture(JSON.stringify(doc));await writeFile(path,bytes);
  const env:Record<string,string>={};for(const[key,value]of Object.entries(process.env))if(key!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[key]=value;
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try{
    const page=await application.firstWindow();await expect(page.locator('#empty-map')).toBeVisible();await focusPage(application,page);await application.evaluate(approveOpen,path);await application.evaluate(invokeMenu,'open');await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'トンネル',exact:true}).click();
    const canvas=page.locator('#map-canvas');
    await clickSubdivision(page, 23.5,26.5); await expect(page.locator('#selection-info')).toContainText('始点の坑口');
    await clickSubdivision(page, 44,26.5); await expect(page.locator('#selection-info')).toContainText('経路の下書き');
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
    await page.keyboard.press('Escape'); await expect(page.getByRole('button',{name:'トンネル',exact:true})).toHaveAttribute('aria-pressed','true');
    await page.keyboard.press('Escape'); await expect(page.getByRole('button',{name:'選択',exact:true})).toHaveAttribute('aria-pressed','true');
    await clickSubdivision(page, 44,14.5); await expect(page.locator('#selection-info')).toContainText('トンネル');
    const beforeDeletion = await savedNativeDocument(application, path);
    expect(parseMapModel(JSON.stringify(beforeDeletion)).tunnels).toEqual([tunnel]);
    expect(beforeDeletion.tunnels![0].controls).toHaveLength(3); expect(beforeDeletion.paint['23,26']).toBe('mountain');
    // ファイル更新後も画面の保存処理が続くため、操作が再開してから削除する。
    await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    const deleteButton = page.getByRole('button', {name: 'トンネルを削除', exact: true});
    await deleteButton.click();
    await expect(deleteButton).toBeHidden();
    const afterDeletion = await savedNativeDocument(application, path);
    expect(afterDeletion.tunnels === undefined ? [] : afterDeletion.tunnels).toEqual([]);
    await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
  }finally{await application.evaluate(quitApp);await application.close();}
}

test('製品版で山と線路から経路を下書きし、既存坑口の保存と削除ができる',nativeTunnel);

test('山トンネルを確定・再編集・保存して開き直す', /** 確定と取消、他経路の拒否、保存往復を出力アプリで確認する。@param なし @returns 完了 */ async () => {
  const doc = createDocument(24,24);
  for (let x=12;x<44;x++) for (let y=8;y<36;y++) doc.paint[`${x},${y}`]='mountain';
  const path = join(await mkdtemp(join(tmpdir(),'mountain-route-')),'山.smepkg');
  await writeFile(path,await encodeFixture(JSON.stringify(doc)));
  const env: Record<string,string> = {};
  for (const [key,value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const app = await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try {
    const page = await app.firstWindow();
    await expect(page.locator('#empty-map')).toBeVisible();
    await focusPage(app,page);
    /** 作品を開いて地域へ入る。@param なし @returns 完了 */
    async function open(): Promise<void> {
      await app.evaluate(approveOpen,path); await app.evaluate(invokeMenu,'open');
      await enterRegionFromWorld(page);
    }
    await open();
    const canvas = page.locator('#map-canvas'), actions = page.locator('#selection-actions');
    const tool = page.getByRole('button',{name:'トンネル',exact:true});
    await tool.click(); await clickSubdivision(page, 12,22.5); await clickSubdivision(page, 44,22.5);
    await clickSubdivision(page, 25.5,22.5);
    await actions.getByRole('button',{name:'確定',exact:true}).click();
    const edit = actions.getByRole('button',{name:'トンネルを編集'});
    await expect(edit).toBeVisible();
    await edit.click(); await clickSubdivision(page, 33.5,22.5); await actions.getByRole('button',{name:'キャンセル'}).click();
    await expect(edit).toBeVisible();
    await edit.click(); await clickSubdivision(page, 30.5,22.5); await actions.getByRole('button',{name:'確定',exact:true}).click();
    await expect(edit).toBeVisible();
    await actions.getByRole('button',{name:'表示を設定'}).click();
    const dialog = page.getByRole('dialog');
    await selectChoice(dialog.locator('select[name=portalSize]'),'大');
    await dialog.getByRole('button',{name:'確定',exact:true}).click();
    await tool.click(); await clickSubdivision(page, 25.5,8); await clickSubdivision(page, 25.5,36);
    await actions.getByRole('button',{name:'確定',exact:true}).click();
    await expect(page.locator('#status')).toContainText('別のトンネル');
    await actions.getByRole('button',{name:'キャンセル'}).click();
    const saved = await savedNativeDocument(app,path);
    expect(saved.tunnels).toHaveLength(1);
    expect(saved.tunnels![0].controls).toEqual([{x:25.5,y:22.5},{x:30.5,y:22.5}]);
    expect(saved.tunnels![0].start).toEqual({x:12,y:22.5});
    expect(saved.tunnels![0].portalSize).toBe('大');
    await open();
    const entrance = await canvasPoint(page,{x:12/4,y:22.5/4});
    const exit = await canvasPoint(page,{x:44/4,y:22.5/4});
    const midpoint = await canvasPoint(page,{x:28/4,y:22.5/4});
    /** 坑口の弧と経路中央に選択色が描かれているかを調べる。@param なし @returns 入口・出口・点線の順の判定 */
    async function selectionColors(): Promise<boolean[]> {
      return canvas.evaluate(/** 実描画の画素を調べる。@param element 地域キャンバス @param areas 検査する画面領域 @returns 各領域に選択色があるか */
        (element: HTMLCanvasElement, areas) => {
          const ctx = element.getContext('2d')!, ratio = element.width / element.clientWidth;
          return areas.map(/** 検査領域に緑の描線があるか判定する。@param area 座標と寸法 @returns 選択色の有無 */ area => {
            const pixels = ctx.getImageData(Math.floor(area.x*ratio), Math.floor(area.y*ratio),
              Math.ceil(area.width*ratio), Math.ceil(area.height*ratio)).data;
            for (let i=0; i<pixels.length; i+=4) {
              if (pixels[i] === 8 && pixels[i+1] === 118 && pixels[i+2] === 79) return true;
            }
            return false;
          });
        }, [
          {x:entrance.x-2,y:entrance.y+4,width:16,height:6},
          {x:exit.x-14,y:exit.y+4,width:16,height:6},
          {x:midpoint.x-10,y:midpoint.y-2,width:20,height:4}
        ]);
    }
    await expect.poll(selectionColors).toEqual([false,false,false]);
    await clickSubdivision(page, 12,22.5); await expect.poll(selectionColors).toEqual([true,true,true]);
    await clickSubdivision(page, 8,6); await expect.poll(selectionColors).toEqual([false,false,false]);
    await clickSubdivision(page, 44,22.5); await expect.poll(selectionColors).toEqual([true,true,true]);
    await edit.click(); await expect(actions.getByRole('button',{name:'確定',exact:true})).toBeVisible();
    await expect.poll(selectionColors).toEqual([false,false,false]);
  } finally { await app.evaluate(quitApp); await app.close(); }
});
