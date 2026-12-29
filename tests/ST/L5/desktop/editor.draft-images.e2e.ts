/**
 * @file 下書き画像の登録・配置・調整と使用先の確認、保存と再読込を製品版で検証する。
 * @see [下書き画像調整](../../../../docs/specs/L5/editor.draft-image-adjustment.md)
 */
import { test, expect, _electron, type Page } from '@playwright/test';
import { readFile, writeFile, mkdir, truncate } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { crc32 } from 'node:zlib';
import { approveSave, focusPage, invokeMenu, quitApp, replayNativeHistory, resetNativeView, waitForNativeMenu } from '../../../helpers/desktop-editor.ts';
import { DraftRegistry } from '../../../../src/desktop/draft-images.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { encodeTilePng } from '../../../../src/features/persistence/tile-png.ts';
import { sampleWorkFiles, clickWorld, worldCell } from '../../../helpers/world-editor.ts';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { structureDocument } from '../../../helpers/structure.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { canvasPoint, enterRegionFromWorld, enterFloorplan, selectFacility, switchFloor } from '../../../helpers/canvas.ts';

/** 下書きの登録先を試験ごとに分けて本体を起動する。@param directory 設定の保存先 @returns 起動した本体 */
function launchEditor(directory:string) {
  const env:Record<string,string>={};
  for(const [key,value] of Object.entries(process.env)) if(key!=='ELECTRON_RUN_AS_NODE' && value!==undefined) env[key]=value;
  env.STORYMAP_SETTINGS_DIR=directory;
  return _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
}

test('下書き画像の割り当て・調整・参照切れと再指定を3モードで保存する', /** 実際の画像とローカル登録を使って操作する。@param fixtures 実行環境 @param info 試験出力 @returns 完了 */ async ({},info) => {
  test.setTimeout(90000);
  const directory=resolve(info.outputDir), file=join(directory,'original.png'), save=join(directory,'saved.smepkg');
  await mkdir(directory,{recursive:true});
  const pixels=new Uint8Array(128*128);
  for (let y=0;y<128;y++) for (let x=0;x<128;x++) {
    const coast=87+Math.sin(y/14)*12-y*.3, river=Math.abs(y-66-8*Math.cos(x/13));
    pixels[y*128+x]=x>coast || river<3 ? 2 : x>coast-4 || river<5 ? 3 :
      (Math.hypot(x-31,y-25)<22 || Math.hypot(x-8,y-98)<31) ? 4 : 1;
  }
  const png=await encodeTilePng(128,128,pixels,['#000000','#b8cf93','#83c1db','#f5deaa','#699e7c']);
  await writeFile(file,png);
  const registry=new DraftRegistry(directory);
  const longPath=join(directory,'資料','旧市街の地図と施設の間取り図','中央通りの商店 平面図（改訂版）.png');
  registry.add(longPath);
  const app=await launchEditor(directory);
  try {
    const page=await app.firstWindow();
    page.setDefaultTimeout(5500);
    const source=join(directory,'source.smepkg');
    await writeFile(source,new Uint8Array(await (await createPackageZip((await sampleWorkFiles()).files)).arrayBuffer()));
    await page.locator('#file').setInputFiles(source);
    const panel=page.locator('.draft-panel'), toggle=panel.getByRole('switch'), adjust=panel.getByRole('button',{name:'下書き画像を調整'});
    await page.locator('[data-panel=draft-images]').click();
    await app.evaluate(/** 画像選択を承認する。@param electron API @param path 選択画像 @returns なし */ ({dialog},path)=>{
      dialog.showOpenDialog=/** テスト画像を返す。@param なし @returns 選択結果 */ async ()=>({canceled:false,filePaths:[path]});
    },file);
    await panel.getByText('追加する',{exact:true}).click();
    await expect(panel.locator('.fixture-preset-name')).toHaveText('下書き1');
    await expect(panel.locator('.draft-thumbnail')).toBeVisible();
    // Macの対応表に旧登録を残したまま、作品から外したPNGを同じパスで選び直す。
    const priorId=await panel.locator('.fixture-preset-row').getAttribute('data-draft-id');
    expect(priorId).toBeTruthy();
    await panel.getByRole('button',{name:'下書き1を削除'}).click();
    await expect(panel.locator('.fixture-preset-row')).toHaveCount(0);
    await panel.getByText('追加する',{exact:true}).click();
    await expect(panel.locator('.draft-thumbnail')).toBeVisible();
    await expect(panel.locator('.fixture-preset-row')).not.toHaveAttribute('data-draft-id',priorId!);
    await expect(panel.locator('.section-heading')).toHaveText('形式参照用の作品');
    await panel.getByText('編集',{exact:true}).click();
    await panel.getByLabel('別名',{exact:true}).fill('共通原図');
    await panel.getByRole('button',{name:'確定',exact:true}).click();
    await panel.getByText('現在のワールドに割り当て').click();
    await expect(toggle).toBeChecked();
    const panelBox=(await page.locator('.extension-panel').boundingBox())!, rail=(await page.locator('.extension-panel-rail').boundingBox())!;
    await page.screenshot({path:join(directory,'panel.png'),scale:'css',animations:'disabled',clip:{x:panelBox.x,y:panelBox.y,width:rail.x+rail.width-panelBox.x,height:Math.min(600,panelBox.height)}});
    await replayNativeHistory(app,page,'undo');
    await expect(toggle).toBeDisabled();
    await replayNativeHistory(app,page,'redo');
    await expect(toggle).toBeChecked();
    await panel.getByText('追加する',{exact:true}).click();
    await panel.getByText('現在のワールドに割り当て').click();
    await expect(panel.locator('.draft-current')).toHaveText('下書き1');
    await replayNativeHistory(app,page,'undo');
    await expect(panel.locator('.draft-current')).toHaveText('共通原図');
    await panel.getByRole('button',{name:'下書き1を上へ移動'}).click();
    await expect(panel.locator('.fixture-preset-name')).toHaveText(['下書き1','共通原図']);
    await expect(panel.locator('.draft-current')).toHaveText('共通原図');
    await panel.getByRole('button',{name:'キャンセル',exact:true}).click();
    await expect(panel.locator('.fixture-preset-name')).toHaveText(['共通原図','下書き1']);
    await panel.getByRole('button',{name:'共通原図を下へ移動'}).click();
    await panel.getByRole('button',{name:'確定',exact:true}).click();
    await expect(panel.locator('.fixture-preset-name')).toHaveText(['下書き1','共通原図']);
    await panel.getByRole('button',{name:'下書き1を削除'}).click();
    await expect(panel.locator('.fixture-preset-name')).toHaveText('共通原図');
    /** 調整の前後に通常のフィルターを開く。@param なし @returns フィルター画面 */
    async function openFilter():Promise<Page>{
      await focusPage(app,page);
      await waitForNativeMenu(app,'selection-filter');
      const opened=app.waitForEvent('window',{timeout:5000});
      await app.evaluate(invokeMenu,'selection-filter');
      const filter=await opened;
      await expect(filter.locator('section > wa-checkbox')).toHaveCount(35);
      return filter;
    }
    const temporary=panel.locator('.draft-filter');
    /** パネル内の全項目とグループがオフで、専用ボタンがないことを確認する。@param なし @returns 完了 */
    async function allOff():Promise<void>{
      await expect(temporary.locator('section > wa-checkbox')).toHaveCount(35);
      await expect(temporary.getByRole('checkbox',{name:'草',exact:true})).not.toBeChecked();
      await expect(temporary.locator('h4 wa-checkbox')).toHaveCount(5);
      await expect(temporary.getByRole('checkbox',{checked:false})).toHaveCount(40);
      await expect(temporary.getByRole('button')).toHaveCount(0);
    }
    /** 別ウィンドウを開かずに調整を開始する。@param なし @returns 完了 */
    async function beginAdjustment():Promise<void>{
      const windows=app.windows().length;
      await adjust.click();
      await allOff();
      expect(app.windows()).toHaveLength(windows);
    }
    /** 確認欄の列数と横方向の収まりを調べる。@param なし @returns 列数と横あふれ */
    async function layout():Promise<number[]>{
      return temporary.evaluate(/** 項目の配置を測定する。@param list 一覧 @returns 列数と横あふれ */ list=>{
        const columns=getComputedStyle(list.querySelector('section')!).gridTemplateColumns.split(' ').length;
        let overflow=list.scrollWidth-list.clientWidth;
        for (const box of list.querySelectorAll('section > wa-checkbox')) overflow=Math.max(overflow,box.scrollWidth-box.clientWidth);
        return [columns,overflow];
      });
    }
    /** 地域記号の青い部分を採色し、調整中の透過を確かめる。@param なし @returns 赤成分 */
    async function markerRed():Promise<number>{
      const point=await worldCell(page,8,12);
      return page.getByLabel('ワールド表示キャンバス').evaluate(/** 中心の白丸を避けて読んだ画素を返す。@param element キャンバス @param point 地域位置 @returns 赤成分 */ (element,point)=>{
        const canvas=element as HTMLCanvasElement,rect=canvas.getBoundingClientRect(),ratio=canvas.width/rect.width;
        return canvas.getContext('2d')!.getImageData((point.x-rect.x+4)*ratio,(point.y-rect.y)*ratio,1,1).data[0];
      },point);
    }
    await expect.poll(markerRed).toBe(40);
    const existing=await openFilter();
    await existing.getByText('水域',{exact:true}).click();
    await existing.getByRole('button',{name:'確定'}).click();
    const water=page.locator('.world-tools [data-world-tool=water]');
    await expect(water).toHaveAttribute('disabled','');
    await existing.getByText('山',{exact:true}).click();
    await expect(existing.getByRole('button',{name:'確定'})).toBeEnabled();
    await focusPage(app,page);
    await beginAdjustment();
    await expect(existing.locator('.filter-lock')).toBeVisible();
    await expect.poll(layout).toEqual([3,0]);
    await expect.poll(markerRed).toBeGreaterThan(190);
    const dialog=panel.locator('.draft-settings'), overlay=page.locator('.draft-area');
    await temporary.getByText('水域',{exact:true}).click();
    await expect(temporary.getByRole('checkbox',{name:'草',exact:true})).not.toBeChecked();
    await page.mouse.move(100,100);
    const area=(await page.locator('.extension-panel').boundingBox())!;
    const terrain=(await temporary.locator('section').first().boundingBox())!;
    await page.screenshot({path:join(directory,'draft-adjust.png'),scale:'css',animations:'disabled',clip:{x:area.x,y:area.y,width:area.width,height:terrain.y+terrain.height-area.y+6}});
    await temporary.getByText('水域',{exact:true}).click();
    /** 調整中も通常のホイール処理で図面だけをズームする。@param world ワールドの場合 @returns 完了 */
    async function zoomDraft(world=false):Promise<void>{
      await expect(page.locator('dialog:modal')).toHaveCount(0);
      await expect(page.locator(world?'.world-tools':'.workspace > .sidebar:not(.inspector)')).toBeHidden();
      await expect(page.locator('.draft-editing .canvas-tool-overlays')).toBeHidden();
      const frame=overlay.locator('.draft-frame');
      const stage = page.locator(world ? '.world-stage' : '#stage');
      const box = (await stage.boundingBox())!;
      const edge = CANVAS_METRICS.rulerPx;
      const original = await stage.evaluate(
        /** 枠の上辺と左辺を見出しの下に移す。@param node 表示枠 @returns 元の位置 */
        node => {
          const previous = { left: node.scrollLeft, top: node.scrollTop };
          const rect = node.getBoundingClientRect(), image = node.querySelector('.draft-frame')!.getBoundingClientRect();
          node.scrollBy(image.x - rect.x - 12, image.y - rect.y - 12);
          return previous;
        });
      await expect.poll(
        /** 調整枠の移動を待つ。@param なし @returns 左上位置 */
        async () => {
          const at = (await frame.boundingBox())!;
          return Math.abs(at.x - box.x - 12) + Math.abs(at.y - box.y - 12);
        }).toBeLessThan(2);
      for (const handle of await overlay.locator('[data-handle]').all()) {
        const at = (await handle.boundingBox())!;
        expect(at.x - box.x).toBeGreaterThanOrEqual(edge);
        expect(at.y - box.y).toBeGreaterThanOrEqual(edge);
      }
      const clip = { x: box.x, y: box.y, width: edge, height: edge };
      const corner = await page.screenshot({ clip });
      expect((await page.screenshot({ clip, style: '.draft-frame { visibility: hidden !important; }' })).equals(corner)).toBe(true);
      await stage.evaluate(
        /** 後続のズーム試験に備えて戻す。@param node 表示枠 @param at 元の位置 @returns なし */
        (node, at) => node.scrollTo(at), original);
      const width=(await frame.boundingBox())!.width;
      await overlay.hover();
      await page.keyboard.down('Meta');
      await page.mouse.wheel(0,100);
      await expect.poll(/** ズームアウトを待つ。@param なし @returns 枠の幅 */ async ()=> (await frame.boundingBox())!.width).toBeLessThan(width);
      await page.mouse.wheel(0,-100);
      await page.keyboard.up('Meta');
      await expect.poll(/** 表示倍率の復元を待つ。@param なし @returns 枠の幅 */ async ()=>Math.abs((await frame.boundingBox())!.width-width)).toBeLessThan(1);
      await expect(dialog.locator('output')).toContainText('100%');
    }
    await expect(page.locator('.world-main.draft-editing')).toBeVisible();
    await zoomDraft(true);
    await dialog.getByRole('slider').fill('55');
    await page.locator('[data-panel=palette]').click();
    const warning=page.getByRole('dialog',{name:'未確定の編集を破棄しますか？'});
    await warning.getByRole('button',{name:'キャンセル'}).click();
    await expect(dialog.getByRole('slider')).toHaveValue('55');
    await allOff();
    await page.keyboard.press('Escape');
    await expect(overlay).toHaveCount(0);
    await expect(temporary).toHaveCount(0);
    await expect.poll(markerRed).toBe(40);
    await expect(existing.locator('.filter-lock')).toBeHidden();
    await expect(existing.getByRole('checkbox',{name:'水域',exact:true})).not.toBeChecked();
    await expect(existing.getByRole('checkbox',{name:'山',exact:true})).not.toBeChecked();
    await existing.getByRole('button',{name:'キャンセル'}).click();
    await expect(existing.getByRole('checkbox',{name:'山',exact:true})).toBeChecked();
    await existing.close();
    await focusPage(app,page);
    await beginAdjustment();
    await expect.poll(markerRed).toBeGreaterThan(190);
    await temporary.getByText('地域',{exact:true}).click();
    await expect(temporary.getByRole('checkbox',{name:'地域',exact:true})).toBeChecked();
    await expect.poll(markerRed).toBe(40);
    const objects=temporary.getByText('設置物',{exact:true});
    await objects.click();
    await expect(temporary.getByRole('checkbox',{checked:true})).toHaveCount(9);
    await objects.click();
    await allOff();
    await expect.poll(markerRed).toBeGreaterThan(190);
    await temporary.getByText('山',{exact:true}).click();
    await expect(dialog.getByRole('button',{name:'確定'})).toBeDisabled();
    await expect(dialog.getByRole('button',{name:'一覧に戻る'})).toBeVisible();
    await expect(dialog.getByRole('slider')).toHaveValue('30');
    await dialog.getByRole('slider').fill('60');
    const grip=overlay.locator('[data-handle=scale]');
    const corner=(await grip.boundingBox())!;
    const originalFrame=(await overlay.locator('.draft-frame').boundingBox())!;
    const centerX=originalFrame.x+originalFrame.width/2,centerY=originalFrame.y+originalFrame.height/2;
    const gripScale=Math.hypot(corner.x-50-centerX,corner.y-50-centerY)/Math.hypot(corner.x+corner.width/2-centerX,corner.y+corner.height/2-centerY);
    await grip.hover();
    await page.mouse.down();
    await page.mouse.move(corner.x-50,corner.y-50);
    await page.mouse.up();
    await expect(dialog.locator('output')).not.toContainText('100%');
    await dialog.getByRole('button',{name:'確定',exact:true}).click();
    await expect(overlay).toHaveCount(0);
    await expect(temporary).toHaveCount(0);
    await expect(water).toHaveAttribute('disabled','');
    const after=await openFilter();
    await expect(after.getByRole('checkbox',{name:'水域',exact:true})).not.toBeChecked();
    await expect(after.getByRole('checkbox',{name:'山',exact:true})).toBeChecked();
    await expect(after.getByRole('button',{name:'確定'})).toBeDisabled();
    await after.close();
    await focusPage(app,page);
    await replayNativeHistory(app,page,'undo');
    await adjust.click();
    await expect(dialog.getByRole('slider')).toHaveValue('30');
    await page.keyboard.press('Escape');
    await expect(overlay).toHaveCount(0);
    await replayNativeHistory(app,page,'redo');
    await panel.locator('wa-switch').click();
    await expect(toggle).not.toBeChecked();
    await clickWorld(page,8,12);
    await page.getByRole('button',{name:'地域を編集',exact:true}).click();
    await expect(panel.locator('.section-heading')).toHaveText('形式参照用の地域');
    await panel.getByText('現在の地域に割り当て').click();
    await beginAdjustment();
    await zoomDraft();
    await dialog.getByRole('slider').fill('45');
    await dialog.getByRole('button',{name:'キャンセル'}).click();
    await expect(temporary).toHaveCount(0);
    await expect(overlay).toHaveCount(0);
    await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:2.5,y:2.5})});
    await page.getByRole('button',{name:'間取りを編集',exact:true}).click();
    await expect(panel.locator('.section-heading')).toHaveText('雛形の家');
    await panel.getByText('現在の間取りに割り当て').click();
    await beginAdjustment();
    await zoomDraft();
    await page.keyboard.press('Escape');
    await expect(temporary).toHaveCount(0);
    await expect(overlay).toHaveCount(0);
    await expect(toggle).toBeChecked();
    await panel.getByText('割り当てを解除').click();
    await expect(toggle).toBeDisabled();
    await replayNativeHistory(app,page,'undo');
    await expect(toggle).toBeChecked();
    await panel.getByRole('button',{name:'共通原図を削除'}).click();
    const confirm=page.getByRole('dialog',{name:'作品から削除しますか？'});
    await expect(confirm).toContainText('ワールド');
    await expect(confirm).toContainText('形式参照用の地域 ＞ 雛形の家');
    await confirm.getByText('キャンセル').click();
    await app.evaluate(invokeMenu,'settings');
    const settings=page.locator('#app-settings');
    await expect(settings.getByRole('button',{name:'下書き画像の管理'})).toBeVisible();
    await settings.screenshot({path:join(directory,'settings.png'),scale:'css',animations:'disabled'});
    await settings.getByRole('button',{name:'下書き画像の管理'}).click();
    const manager=page.locator('.draft-manager');
    await expect(manager).toContainText('登録あり');
    await expect(manager).not.toContainText('共通原図');
    const checks=manager.getByRole('checkbox'), removeSelected=manager.getByRole('button',{name:'選択した登録を削除'});
    await expect(checks).toHaveCount(4);
    await expect(manager.getByRole('checkbox',{name:file,exact:true})).toHaveCount(3);
    await expect(removeSelected).toBeDisabled();
    const longCheck=manager.getByRole('checkbox',{name:longPath,exact:true});
    await expect(longCheck).toBeVisible();
    const longRow=manager.locator('wa-checkbox').first();
    await expect(longRow.locator('bdi')).toHaveAttribute('title',longPath);
    const layoutInfo=await longRow.evaluate(/** チェックと長いパスの位置と省略方向を調べる。@param item 選択欄 @returns 同じ行に収まるかと省略状態 */ item=>{
      const control=item.shadowRoot!.querySelector('[part=control]')!.getBoundingClientRect();
      const label=item.shadowRoot!.querySelector<HTMLElement>('[part=label]')!;
      const rect=label.getBoundingClientRect(), style=getComputedStyle(label);
      const table=item.closest('.draft-table')!;
      return {left:control.right<=rect.left,aligned:Math.abs(control.top+control.height/2-rect.top-rect.height/2)<1,
        clipped:label.scrollWidth>label.clientWidth,ellipsis:style.textOverflow,direction:style.direction,
        single:style.whiteSpace,overflow:table.scrollWidth-table.clientWidth};
    });
    expect(layoutInfo).toEqual({left:true,aligned:true,clipped:true,ellipsis:'ellipsis',direction:'rtl',single:'nowrap',overflow:0});
    await longRow.click();
    await expect(removeSelected).toBeEnabled();
    await longCheck.press('Space');
    await expect(removeSelected).toBeDisabled();
    await manager.getByRole('row',{name:/登録あり/}).locator('wa-checkbox').click();
    await removeSelected.click();
    const deletion=page.getByRole('dialog',{name:'選択した登録を削除しますか？'});
    await expect(deletion).toContainText('1件の登録');
    await expect(deletion).toContainText('この登録を使うすべての作品で、画像が「参照不可」になります。元の画像ファイルは残ります。');
    await deletion.getByRole('button',{name:'削除',exact:true}).click();
    await expect(checks).toHaveCount(3);
    await expect(manager).not.toContainText('登録あり');
    await expect(removeSelected).toBeDisabled();
    await longRow.click();
    const prior=manager.locator('wa-checkbox[value="'+priorId+'"]');
    await prior.click();
    await expect(manager.getByRole('status')).toContainText('選択 2件');
    await manager.screenshot({path:join(directory,'draft-manager.png'),scale:'css',animations:'disabled'});
    await removeSelected.click();
    await expect(deletion).toContainText('2件の登録');
    await deletion.getByRole('button',{name:'キャンセル'}).click();
    await expect(manager.getByRole('checkbox',{checked:true})).toHaveCount(2);
    await removeSelected.click();
    await deletion.getByRole('button',{name:'削除',exact:true}).click();
    await expect(checks).toHaveCount(1);
    await expect(prior).toHaveCount(0);
    await expect(longCheck).toHaveCount(0);
    await expect(checks).toHaveAccessibleName(file);
    await expect(removeSelected).toBeDisabled();
    await manager.getByText('すべての登録を削除').click();
    await page.getByRole('dialog',{name:'すべての登録を削除しますか？'}).getByRole('button',{name:'削除',exact:true}).click();
    await expect(manager).toContainText('登録なし');
    await manager.getByText('閉じる').click();
    await page.locator('#app-settings').getByText('閉じる').click();
    await expect(toggle).toBeDisabled();
    await expect(toggle).not.toBeChecked();
    const old=(await panel.locator('.fixture-preset-row').getAttribute('data-draft-id'))!;
    const missing=join(directory,'missing.smepkg');
    await app.evaluate(approveSave,missing);
    await app.evaluate(invokeMenu,'save-as');
    await expect.poll(/** 参照不可状態での保存完了を待つ。@param なし @returns ファイルサイズ */ async ()=>{try{return (await readFile(missing)).length;}catch{return 0;}}).toBeGreaterThan(0);
    const unavailable=(await WorkPackage.open(new Blob([await readFile(missing)]))).drawingBase().draftImages!;
    expect(unavailable.images).toEqual([{id:old,name:'共通原図'}]);
    expect(unavailable.placements).toEqual(expect.arrayContaining([
      expect.objectContaining({target:'world',visible:false}),
      expect.objectContaining({target:'region',visible:true}),
      expect.objectContaining({target:'floorplan',visible:true})
    ]));
    const replacement=join(directory,'wide.png');
    await writeFile(replacement,await encodeTilePng(128,64,new Uint8Array(128*64).fill(1),['#000000','#00ff00']));
    await app.evaluate(/** 別の縦横比の画像に再指定する。@param electron API @param path 画像 @returns なし */ ({dialog},path)=>{
      dialog.showOpenDialog=/** 新しい画像を返す。@param なし @returns 選択結果 */ async ()=>({canceled:false,filePaths:[path]});
    },replacement);
    await panel.getByText('再指定',{exact:true}).click();
    await expect(toggle).toBeChecked();
    const id=(await panel.locator('.fixture-preset-row').getAttribute('data-draft-id'))!;
    expect(old).not.toBe(id);
    await adjust.click();
    const wideFrame=(await overlay.locator('.draft-frame').boundingBox())!;
    expect(wideFrame.width/wideFrame.height).toBeCloseTo(2,2);
    await page.keyboard.press('Escape');
    await expect(overlay).toHaveCount(0);
    await app.evaluate(approveSave,save);
    await app.evaluate(invokeMenu,'save-as');
    await expect.poll(/** 保存完了を待つ。@param なし @returns ファイルサイズ */ async ()=>{ try{return (await readFile(save)).length;}catch{return 0;} }).toBeGreaterThan(0);
    const saved=await WorkPackage.open(new Blob([await readFile(save)]));
    expect(saved.drawingBase().draftImages?.images).toEqual([{id,name:'共通原図'}]);
    expect(saved.drawingBase().draftImages?.placements).toEqual(expect.arrayContaining([
      expect.objectContaining({target:'world',imageId:id,scale:expect.any(Number),opacity:60,visible:false}),
      expect.objectContaining({target:'region',imageId:id,visible:true}),
      expect.objectContaining({target:'floorplan',imageId:id,visible:true})
    ]));
    expect(unavailable.placements.find(/** ワールドを探す。@param p 配置 @returns ワールドか */ p=>p.target==='world')!.scale).toBeCloseTo(gripScale,2);
    for (const p of unavailable.placements) {
      expect(saved.drawingBase().draftImages?.placements).toContainEqual({...p,imageId:id});
    }
    expect(JSON.stringify(saved.world)).not.toMatch(/original\.png|wide\.png/);
    expect(await readFile(file)).toEqual(Buffer.from(png));
    await page.locator('[data-action=map-back]').click();
    await page.locator('[data-action=world-back]').click();
    await expect(panel.getByText('現在のワールドに割り当て')).toBeVisible();
    await panel.getByRole('button',{name:'共通原図を削除'}).click();
    await expect(confirm).toContainText('形式参照用の地域 ＞ 雛形の家');
    await confirm.getByText('キャンセル').click();
    await clickWorld(page,8,12);
    await page.getByRole('button',{name:'地域を編集',exact:true}).click();
    await expect(panel.locator('.section-heading')).toHaveText('形式参照用の地域');
    await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:2.5,y:2.5})});
    await enterFloorplan(page);
    await expect(panel.locator('.section-heading')).toHaveText('雛形の家');
    await panel.getByRole('button',{name:'共通原図を削除'}).click();
    await confirm.getByRole('button',{name:'削除',exact:true}).click();
    await expect(panel.locator('.fixture-preset-name')).toHaveCount(0);
    await expect(toggle).toBeDisabled();
    await page.locator('[data-action=map-back]').click();
    await expect(panel.getByText('現在の地域に割り当て')).toBeVisible();
    await expect(toggle).toBeDisabled();
    await page.locator('[data-action=world-back]').click();
    await expect(panel.getByText('現在のワールドに割り当て')).toBeVisible();
    await expect(toggle).toBeDisabled();
    await panel.getByText('追加する',{exact:true}).click();
    await panel.getByText('現在のワールドに割り当て').click();
    await adjust.click();
    await page.locator('[data-world-command=zoom-fit]').click();
    await expect(page.locator('.world-zoom input')).not.toHaveValue('100');
    await page.screenshot({path:join(directory,'adjust.png'),scale:'css',animations:'disabled'});
    const reset=dialog.getByRole('button',{name:'調整を初期化'});
    const apply=dialog.getByRole('button',{name:'確定',exact:true});
    const zoom=await page.locator('.world-zoom input').inputValue();
    await expect(reset).toBeDisabled();
    const resetBox=(await reset.boundingBox())!, applyBox=(await apply.boundingBox())!;
    expect(resetBox.x).toBeLessThan(applyBox.x);
    expect(resetBox.y).toBeCloseTo(applyBox.y,0);
    const frame=(await overlay.locator('.draft-frame').boundingBox())!;
    const bounds=(await overlay.boundingBox())!;
    expect(frame.x).toBeGreaterThanOrEqual(bounds.x);
    expect(frame.y).toBeGreaterThanOrEqual(bounds.y);
    expect(frame.x+frame.width).toBeLessThanOrEqual(bounds.x+bounds.width);
    expect(frame.y+frame.height).toBeLessThanOrEqual(bounds.y+bounds.height);
    const cx=frame.x+frame.width/2, cy=frame.y+frame.height/2;
    const scale=(await overlay.locator('[data-handle=scale]').boundingBox())!;
    const x=scale.x+scale.width/2, y=scale.y+scale.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move((x+cx)/2,(y+cy)/2);
    await page.mouse.up();
    await expect(dialog.locator('output')).toHaveText(/50(?:\.\d)?%\s+回転 0°/);
    const rotate=(await overlay.locator('[data-handle=rotate]').boundingBox())!;
    await page.mouse.move(rotate.x+rotate.width/2,rotate.y+rotate.height/2);
    await page.mouse.down();
    await page.keyboard.down('Shift');
    await page.mouse.move(cx+50,cy-100);
    await page.keyboard.up('Shift');
    await page.mouse.up();
    await expect(dialog.locator('output')).toHaveText(/50(?:\.\d)?%\s+回転 30°/);
    await page.mouse.move(cx,cy);
    await page.mouse.down();
    await page.mouse.move(cx+32,cy-18);
    await page.mouse.up();
    await dialog.getByRole('slider').fill('65');
    await panel.locator('.draft-target').screenshot({path:join(directory,'adjust-reset.png'),scale:'css',animations:'disabled'});
    const moved=(await overlay.locator('.draft-frame').boundingBox())!;
    expect(moved.x+moved.width/2).toBeCloseTo(cx+32,0);
    expect(moved.y+moved.height/2).toBeCloseTo(cy-18,0);
    await apply.click();
    await beginAdjustment();
    await temporary.getByText('地域',{exact:true}).click();
    await reset.click();
    await expect(dialog.locator('output')).toHaveText('拡大率 100% 回転 0°');
    await expect(dialog.getByRole('slider')).toHaveValue('30');
    await expect(page.locator('.world-zoom input')).toHaveValue(zoom);
    await expect(temporary.getByRole('checkbox',{name:'地域',exact:true})).toBeChecked();
    expect(await overlay.locator('.draft-frame').boundingBox()).toEqual(frame);
    await expect(reset).toBeDisabled();
    await dialog.getByRole('button',{name:'キャンセル'}).click();
    await beginAdjustment();
    expect(await overlay.locator('.draft-frame').boundingBox()).toEqual(moved);
    await expect(dialog.getByRole('slider')).toHaveValue('65');
    await reset.click();
    await apply.click();
    await beginAdjustment();
    await expect(reset).toBeDisabled();
    expect(await overlay.locator('.draft-frame').boundingBox()).toEqual(frame);
    await page.keyboard.press('Escape');
    await replayNativeHistory(app,page,'undo');
    await beginAdjustment();
    expect(await overlay.locator('.draft-frame').boundingBox()).toEqual(moved);
    await expect(dialog.getByRole('slider')).toHaveValue('65');
    await expect(dialog.locator('output')).toHaveText(/50(?:\.\d)?%\s+回転 30°/);
    await page.keyboard.press('Escape');
    await expect(overlay).toHaveCount(0);
    await expect(page.locator('.world-tools')).toBeVisible();
    await expect(page.getByLabel('ワールド表示キャンバス')).toBeFocused();
    await beginAdjustment();
    const win=await app.browserWindow(page);
    await win.evaluate(/** 最小幅の画面にする。@param win 本体 @returns なし */ win=>win.setSize(960,760));
    await expect.poll(layout).toEqual([2,0]);
    await expect(reset).toBeEnabled();
    expect(await dialog.evaluate(/** 狭い調整欄で横にはみ出す幅を測る。@param el 調整欄 @returns 超過幅 */ el=>el.scrollWidth-el.clientWidth)).toBe(0);
    await reset.click();
    await expect(dialog.getByRole('slider')).toHaveValue('30');
    await temporary.getByText('名称範囲',{exact:true}).click();
    await expect(temporary.getByRole('checkbox',{name:'名称範囲',exact:true})).toBeChecked();
    await dialog.getByRole('slider').fill('45');
    await page.locator('[data-panel=palette]').click();
    await warning.getByRole('button',{name:'破棄',exact:true}).click();
    await expect(temporary).toHaveCount(0);
    await expect(overlay).toHaveCount(0);
    await expect(page.locator('.world-tools')).toBeVisible();
    await expect(page.locator('.extension-panel h2')).toHaveText('カラーパレット');
  } finally {await app.evaluate(quitApp);await app.close();}
});

test('下書き画像の差し替え時に管理一覧・パネル・描画の参照状態をそろえ、保存した配置を維持する', /** 登録済みの外部ファイルだけを変更する。@param fixtures 実行環境 @param info 試験出力 @returns 完了 */ async ({},info)=>{
  const directory=resolve(info.outputDir), file=join(directory,'draft.png');
  await mkdir(directory,{recursive:true});
  const green=await encodeTilePng(64,64,new Uint8Array(4096).fill(1),['#000000','#00ff00']);
  const red=await encodeTilePng(64,64,new Uint8Array(4096).fill(1),['#000000','#ff0000']);
  await writeFile(file,green);
  const app=await launchEditor(directory);
  try {
    const page=await app.firstWindow();
    page.setDefaultTimeout(5000);
    await page.locator('#empty-map').getByRole('button',{name:'新規作成',exact:true}).click();
    const create=page.getByRole('dialog');
    await create.getByLabel('作品名').fill('画像の参照確認');
    await create.getByLabel('列数').fill('64');
    await create.getByLabel('行数').fill('64');
    await create.getByRole('button',{name:'作成',exact:true}).click();
    await page.locator('[data-panel=draft-images]').click();
    const panel=page.locator('.draft-panel'), toggle=panel.getByRole('switch'), thumbnail=panel.locator('.draft-thumbnail');
    await app.evaluate(/** 選択対象を固定する。@param electron API @param path 画像パス @returns なし */ ({dialog},path)=>{
      dialog.showOpenDialog=/** 画像を選択する。@param なし @returns 選択結果 */ async ()=>({canceled:false,filePaths:[path]});
    },file);
    /** 画像がある位置の赤と緑の差を取得する。@param なし @returns 色差 */
    async function color():Promise<number> {
      const point=await worldCell(page,6,6);
      return page.getByLabel('ワールド表示キャンバス').evaluate(/** セル中央の画素を読む。@param element キャンバス @param p 画面位置 @returns 色差 */ (element,p)=>{
        const canvas=element as HTMLCanvasElement, r=canvas.getBoundingClientRect();
        const pixel=canvas.getContext('2d')!.getImageData((p.x-r.x)*canvas.width/r.width,(p.y-r.y)*canvas.height/r.height,1,1).data;
        return pixel[0]-pixel[1];
      },point);
    }
    /** 別アプリから戻ったときの再確認を起動する。@param なし @returns 完了 */
    async function refocus():Promise<void> {
      await page.evaluate(/** ウィンドウのフォーカスを通知する。@param なし @returns なし */ ()=>{window.dispatchEvent(new Event('focus'));});
    }
    const tooLarge=128*1024*1024+1;
    await truncate(file,tooLarge);
    await panel.getByText('追加する',{exact:true}).click();
    await expect(panel).toContainText('128MiB以下');
    await expect(panel.locator('.fixture-preset-row')).toHaveCount(0);
    await writeFile(file,green);
    await panel.getByText('追加する',{exact:true}).click();
    await expect(thumbnail).toBeVisible();
    const original=await thumbnail.getAttribute('src'), id=await panel.locator('.fixture-preset-row').getAttribute('data-draft-id');
    const background=await color();
    await panel.getByText('現在のワールドに割り当て').click();
    await expect.poll(color).toBeLessThan(background-40);
    await writeFile(file,red);
    await refocus();
    await expect.poll(color).toBeGreaterThan(background+40);
    await expect(thumbnail).toBeVisible();
    expect(await thumbnail.getAttribute('src')).not.toBe(original);

    const adjust=panel.getByRole('button',{name:'下書き画像を調整'}), controls=panel.locator('.draft-settings');
    await adjust.click();
    await controls.getByRole('slider').fill('55');
    await writeFile(file,green);
    await refocus();
    await expect.poll(color).toBeLessThan(background-100);
    await expect(controls.getByRole('slider')).toHaveValue('55');
    await controls.getByRole('button',{name:'確定',exact:true}).click();

    await writeFile(file,await encodeTilePng(4097,1,new Uint8Array(4097)));
    await app.evaluate(invokeMenu,'settings');
    const settings=page.locator('#app-settings'), manager=page.locator('.draft-manager');
    await settings.getByRole('button',{name:'下書き画像の管理'}).click();
    await expect(manager).toContainText('登録あり');
    await expect(manager).toContainText('参照不可');
    await expect(panel.locator('.draft-current')).toContainText('参照不可');
    await expect.poll(color).toBe(background);
    await manager.locator('wa-checkbox').click();
    await writeFile(file,green);
    await refocus();
    await expect(manager).toContainText('参照可能');
    await expect(manager.getByRole('checkbox')).toBeChecked();
    await expect.poll(color).toBeLessThan(background-40);
    // CRCは合わせてビット深度だけを壊し、本体のデコード検査で拒否させる。
    const broken=Buffer.from(green);
    broken[24]=0;
    broken.writeUInt32BE(crc32(broken.subarray(12,29)),29);
    await writeFile(file,broken);
    await refocus();
    await expect(manager).toContainText('参照不可');
    await writeFile(file,green);
    await refocus();
    await expect(manager).toContainText('参照可能');
    await truncate(file,tooLarge);
    await refocus();
    await expect(manager).toContainText('参照不可');
    await manager.getByText('閉じる').click();
    await settings.getByText('閉じる').click();
    await expect(toggle).toBeDisabled();
    await expect(toggle).not.toBeChecked();
    await expect(thumbnail).toBeHidden();
    await expect.poll(color).toBe(background);
    await panel.getByText('再指定',{exact:true}).click();
    await expect(panel).toContainText('128MiB以下');
    await expect(panel.locator('.fixture-preset-row')).toHaveAttribute('data-draft-id',id!);

    const missing=join(directory,'missing.smepkg');
    await app.evaluate(approveSave,missing);
    await app.evaluate(invokeMenu,'save-as');
    await expect.poll(/** 保存完了を確認する。@param なし @returns ファイルサイズ */ async ()=>{try{return (await readFile(missing)).length;}catch{return 0;}}).toBeGreaterThan(0);
    const saved=(await WorkPackage.open(new Blob([await readFile(missing)]))).drawingBase().draftImages!;
    expect(saved.images).toEqual([{id,name:'下書き1'}]);
    expect(saved.placements).toEqual([expect.objectContaining({imageId:id,target:'world',visible:true,x:0,y:0,baseWidth:64,scale:1,rotation:0,opacity:55})]);
    await writeFile(file,green);
    await refocus();
    await expect(toggle).toBeChecked();
    await expect(thumbnail).toBeVisible();
    await expect.poll(color).toBeLessThan(background-100);
    await adjust.click();
    await expect(controls.getByRole('slider')).toHaveValue('55');
    await writeFile(file,await encodeTilePng(1,4097,new Uint8Array(4097)));
    await refocus();
    await expect(toggle).toBeDisabled();
    await expect(page.locator('.draft-overlay')).toHaveCount(0);
    await expect(panel.getByText('再指定',{exact:true})).toBeEnabled();
    await expect.poll(color).toBe(background);
  } finally {await app.evaluate(quitApp);await app.close();}
});

test('下書き画像の管理は空でも高さを保ち、登録行だけをスクロールできる', /** 登録件数と画面寸法を変えて表示を検証する。@param fixtures 実行環境 @param info 試験出力 @returns 完了 */ async ({},info)=>{
  const directory=resolve(info.outputDir), registry=new DraftRegistry(directory);
  await mkdir(directory,{recursive:true});
  const app=await launchEditor(directory);
  try {
    const page=await app.firstWindow();
    await expect(page.locator('#empty-map')).toBeVisible();
    await app.evaluate(invokeMenu,'settings');
    const open=page.locator('#app-settings').getByText('下書き画像の管理',{exact:true});
    const manager=page.locator('.draft-manager'), list=manager.locator('.draft-table');
    const close=manager.getByRole('button',{name:'閉じる'}), status=manager.getByRole('status');
    /** 一覧と固定部分の配置を測定する。@param なし @returns 一覧とダイアログの寸法、見出しと操作欄の位置 */
    async function layout(){
      return manager.evaluate(/** スクロールで動かない部分を測る。@param root 管理画面 @returns 各部の寸法と位置 */ root=>({
        height:root.getBoundingClientRect().height,
        listHeight:root.querySelector('.draft-table')!.getBoundingClientRect().height,
        header:root.querySelector('thead')!.getBoundingClientRect().top,
        status:root.querySelector('[role=status]')!.getBoundingClientRect().top,
        actions:root.querySelector('.dialog-actions')!.getBoundingClientRect().top
      }));
    }
    await open.click();
    await expect(status).toHaveText('登録なし');
    const empty=await layout();
    expect(empty.listHeight).toBeGreaterThanOrEqual(320);
    expect(empty.listHeight).toBeLessThanOrEqual(600);
    await manager.screenshot({path:join(directory,'manager-empty.png'),scale:'css',animations:'disabled'});
    await close.click();
    registry.add(join(directory,'城下町の全体図.png'));
    await open.click();
    await expect(status).toHaveText('登録 1件');
    expect(await layout()).toEqual(empty);
    await close.click();
    const png=await encodeTilePng(1,1,new Uint8Array(1));
    const plans=join(directory,'資料','城下町の図面','間取り');
    await mkdir(plans,{recursive:true});
    for(let i=2;i<=40;i++){
      const path=join(plans,'商家の見取り図 '+i+'.png');
      await writeFile(path,png);
      registry.add(path);
    }
    await open.click();
    await expect(status).toHaveText('登録 40件');
    expect(await layout()).toEqual(empty);
    const last=manager.locator('tbody tr').last();
    await expect(last).not.toBeInViewport();
    await list.hover();
    await page.mouse.wheel(0,3000);
    await expect(last.locator('wa-checkbox')).toBeInViewport({ratio:1});
    // スクロール寸法の整数丸めを考慮し、末尾までの残りは1px以内とする。
    expect(await list.evaluate(/** 残りのスクロール量を測る。@param el 一覧 @returns 残りの高さ */ el=>Math.abs(el.scrollHeight-el.clientHeight-el.scrollTop))).toBeLessThanOrEqual(1);
    await expect(manager.locator('tbody tr').first()).not.toBeInViewport();
    expect(await layout()).toEqual(empty);
    await manager.screenshot({path:join(directory,'manager-scrolled.png'),scale:'css',animations:'disabled'});
    const win=await app.browserWindow(page);
    await win.evaluate(/** 最小寸法に縮める。@param win 本体 @returns なし */ win=>win.setSize(960,640));
    await expect.poll(/** 一覧の高さが縮むのを待つ。@param なし @returns 一覧の高さ */ async ()=>(await layout()).listHeight).toBeLessThan(empty.listHeight);
    const small=await layout();
    await expect(close).toBeInViewport({ratio:1});
    await expect(manager.getByRole('heading')).toBeInViewport({ratio:1});
    await manager.getByText('すべての登録を削除').click();
    await page.getByRole('dialog',{name:'すべての登録を削除しますか？'}).getByRole('button',{name:'削除',exact:true}).click();
    await expect(status).toHaveText('登録なし');
    expect(await layout()).toEqual(small);
    await close.click();
  } finally {await app.evaluate(quitApp);await app.close();}
});

test('途中の空白行列を削除・Undo・Redoしても配置を保ち、間取りの全階で画像を共有する',/** 4階層の作品を編集し、設定の異なる環境でも開く。@param fixtures 実行環境 @param info 試験出力 @returns 完了 */ async ({},info)=>{
  test.setTimeout(90000);
  const directory=resolve(info.outputDir),first=join(directory,'first'),second=join(directory,'second');
  await mkdir(first,{recursive:true});
  await mkdir(second,{recursive:true});
  const original=join(first,'first.png'),other=join(first,'other.png'),copy=join(second,'copy.png');
  const png=await encodeTilePng(32,32,new Uint8Array(1024).fill(1),['#000000','#ff0000']);
  await writeFile(original,png);
  const wide=await encodeTilePng(32,16,new Uint8Array(512).fill(1),['#000000','#00ff00']);
  // Exif Orientation 6（時計回り90度）を付けても、元の横長の画素配置で表示する。
  const exif=Buffer.from('0000001a6558496649492a0008000000010012010300010000000600000000000000b7481129','hex');
  const rotated=Buffer.concat([wide.subarray(0,33),exif,wide.subarray(33)]);
  await writeFile(other,rotated);
  await writeFile(copy,png);
  const doc=structureDocument(), app=await launchEditor(first);
  /** ダイアログで試験用PNGを選ぶ。@param editor 本体 @param path 画像パス @returns 完了 */
  async function choose(editor:typeof app,path:string):Promise<void>{
    await editor.evaluate(/** 選択結果を設定する。@param electron API @param file 画像 @returns なし */ ({dialog},file)=>{
      dialog.showOpenDialog=/** 単一画像を返す。@param なし @returns 選択結果 */ async ()=>({canceled:false,filePaths:[file]});
    },path);
  }
  /** 指定名で保存し、ディスク上の配置を読み直す。@param editor 本体 @param path 保存先 @returns 下書き設定 */
  async function save(editor:typeof app,path:string){
    await waitForNativeMenu(editor,'save-as');
    await editor.evaluate(approveSave,path);
    await editor.evaluate(invokeMenu,'save-as');
    await expect.poll(/** 保存先を確認する。@param なし @returns 作品サイズ */ async ()=>{try{return (await readFile(path)).length;}catch{return 0;}}).toBeGreaterThan(0);
    return (await WorkPackage.open(new Blob([await readFile(path)]))).drawingBase().draftImages!;
  }
  const transfer=join(directory,'transfer.smepkg');
  try {
    const page=await app.firstWindow(), panel=page.locator('.draft-panel');
    await page.locator('#file').setInputFiles({name:'levels.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
    await expect(page.locator('#status')).toContainText('読み込みました');
    await page.locator('[data-panel=draft-images]').click();
    await choose(app,original);
    await panel.getByText('追加する',{exact:true}).click();
    await panel.getByText('現在のワールドに割り当て').click();
    await enterRegionFromWorld(page);
    await panel.getByText('現在の地域に割り当て').click();
    /** 端に空白を2つ足し、その内側だけ削除する。@param mode 図面 @param size 元の一辺 @returns 完了 */
    async function editGrid(mode:string,size:number):Promise<void>{
      const before=await save(app,join(directory,mode+'-before.smepkg'));
      const info=page.locator('#map-info');
      for(const edge of ['add-left','add-top']){
        await waitForNativeMenu(app,edge);
        await app.evaluate(invokeMenu,edge);
        await page.getByRole('dialog').locator('input[name=count]').fill('2');
        await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();
      }
      await expect(info).toContainText((size+2)+' × '+(size+2));
      for (const column of [true,false]){
        await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
        const p=await canvasPoint(page,{x:1.5,y:1.5});
        await page.locator('#map-canvas').click({position:column?{x:p.x,y:16}:{x:16,y:p.y}});
        await page.keyboard.press('Delete');
        await expect(info).toContainText((size+1)+' × '+(column?size+2:size+1));
      }
      for(const action of ['delete','undo','redo'] as const){
        if(action!=='delete') {
          await replayNativeHistory(app,page,action);
          await replayNativeHistory(app,page,action);
        }
        const n=size+(action==='undo'?2:1);
        await expect(info).toContainText(n+' × '+n);
        expect(await save(app,join(directory,mode+'-'+action+'.smepkg'))).toEqual(before);
      }
      for(let i=0;i<4;i++)await replayNativeHistory(app,page,'undo');
      await expect(info).toContainText(size+' × '+size);
    }
    await editGrid('region',doc.cols);
    await selectFacility(page,doc.facilities[0],doc.division);
    await enterFloorplan(page);
    await panel.getByText('現在の間取りに割り当て').click();
    /** 各階の割り当てと実際に読み込んだ画像の比率を確認する。@param name 画像名 @param aspect 縦横比 @returns 完了 */
    async function checkLevels(name:string,aspect:number):Promise<void>{
      for(const level of ['地下1階','2階','3階','1階']){
        await switchFloor(page,level);
        await expect(panel.locator('.draft-current')).toHaveText(name);
        await expect(panel.getByRole('switch')).toBeChecked();
        await panel.getByRole('button',{name:'下書き画像を調整'}).click();
        const frame=page.locator('.draft-frame');
        await expect(frame).toBeVisible();
        const box=(await frame.boundingBox())!;
        expect(box.width/box.height).toBeCloseTo(aspect,2);
        await page.keyboard.press('Escape');
        await expect(frame).toHaveCount(0);
      }
    }
    await checkLevels('下書き1',1);
    await choose(app,other);
    await panel.getByText('追加する',{exact:true}).click();
    const thumbnail=panel.locator('.draft-thumbnail');
    await expect.poll(/** サムネイルの元寸法を確認する。@param なし @returns 幅と高さ */ async ()=>thumbnail.evaluate(
      /** 画像本来の大きさを読む。@param img サムネイル @returns 寸法 */ (img:HTMLImageElement)=>[img.naturalWidth,img.naturalHeight]
    )).toEqual([32,16]);
    await panel.getByText('現在の間取りに割り当て').click();
    await checkLevels('下書き2',2);
    expect(await readFile(other)).toEqual(rotated);
    await editGrid('plan',doc.facilities[0].floorplan!.cols);
    const saved=await save(app,transfer);
    expect(saved.placements).toHaveLength(3);
    expect(saved.placements).toContainEqual(expect.objectContaining({target:'floorplan',imageId:saved.images[1].id}));
  } finally {await app.evaluate(quitApp);await app.close();}
  const bytes=await readFile(transfer), previous=(await WorkPackage.open(new Blob([bytes]))).drawingBase().draftImages!;
  const destination=await launchEditor(second);
  try {
    const page=await destination.firstWindow(), panel=page.locator('.draft-panel');
    await page.locator('#file').setInputFiles(transfer);
    await expect(page.locator('#status')).toContainText('読み込みました');
    await page.locator('[data-panel=draft-images]').click();
    await expect(panel.locator('.fixture-preset-name')).toHaveText(['下書き1（参照不可）','下書き2（参照不可）']);
    await expect(panel.getByRole('switch')).toBeDisabled();
    await expect(panel.getByRole('switch')).not.toBeChecked();
    expect(await save(destination,join(second,'missing.smepkg'))).toEqual(previous);
    await choose(destination,copy);
    await panel.locator('.fixture-preset-name').first().click();
    await panel.getByText('再指定',{exact:true}).click();
    await expect(panel.getByRole('switch')).toBeChecked();
    const next=await save(destination,join(second,'relinked.smepkg'));
    const id=next.images[0].id,old=previous.images[0].id;
    expect(id).not.toBe(old);
    const expected=structuredClone(previous);
    expected.images[0].id=id;
    for(const placement of expected.placements)if(placement.imageId===old)placement.imageId=id;
    expect(next).toEqual(expected);
    expect(await readFile(transfer)).toEqual(bytes);
    expect((await new DraftRegistry(first).list([old]))[0].available).toBe(true);
  } finally {await destination.evaluate(quitApp);await destination.close();}
});
