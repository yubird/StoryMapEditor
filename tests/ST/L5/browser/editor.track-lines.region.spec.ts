/**
 * @file 地域の駅と線路の配置・消去と保存後の状態を確認する。
 * @see [地域・間取りの線路編集](../../../../docs/specs/L5/editor.track-lines.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { createDocument } from '../../../../src/features/map/document.ts';
import { point } from '../../../../src/utils/grid.ts';
import { downloadWork, openSavedWork, openFixture } from '../../../helpers/editor-workspace.ts';
import { selectFacility, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { startMap, clickCell, confirm, saved, dragCells, readSavedModel } from '../../../helpers/region-editor.ts';

/** 線路線と駅の自由配置・移動・形状・保存を検証する。@param fixture 画面 @returns 検証完了 */
async function railWorkflow({ page }: { page: Page }): Promise<void> {
  await startMap(page); await page.getByRole('button', { name: '駅', exact: true }).click(); await clickCell(page, 8, 8); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  const actions=page.locator('#selection-actions');
  await expect(page.locator('#map-tools [data-tool=select]')).toHaveClass(/active/);
  await expect(actions.locator('wa-switch, [data-action=tracks-apply]')).toHaveCount(0);
  await expect(actions.getByRole('button',{name:'接続済み軌道ルート'})).toBeDisabled();
  await expect(actions.locator('wa-button:has-text("接続済み軌道ルート") + [data-action=delete]')).toContainText('駅を削除');
  expect((await saved(page)).facilities[0].entrances).toEqual([]);
  await page.getByRole('button', { name: '出入り口の設定', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '出入り口を追加', exact: true }).click(); await confirm(page);
  expect((await saved(page)).facilities[0].entrances).toEqual([{ x: .5, y: 1, side: 'bottom', automatic: true }]);
  await page.getByRole('button', { name: '出入り口の設定', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'メインの出入り口を削除', exact: true }).click(); await confirm(page);
  expect((await saved(page)).facilities[0].entrances).toEqual([]);
  await page.getByRole('button', { name: '表示を設定', exact: true }).click(); await page.getByRole('dialog').locator('input[name=name]').fill('京橋駅'); await confirm(page);
  await dragCells(page, [8, 8], [16, 8]); const moved = await saved(page); expect(moved.facilities[0].kind).toBe('station'); expect(moved.facilities[0].origin.X).toBe(4);
  await page.getByRole('button', { name: '施設', exact: true }).click(); await clickCell(page, 24, 8); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await selectFacility(page, moved.facilities[0]); await dragCells(page, [16, 8], [24, 8]); await expect(page.locator('#toast')).toContainText('他の施設と重なる');
  expect((await saved(page)).facilities[0]).toEqual(moved.facilities[0]);
  await page.getByRole('button', { name: '形状を変更', exact: true }).click(); await clickCell(page, 15, 8); await page.getByRole('button', { name: '形状を確定' }).click();
  const shaped = await saved(page); expect(shaped.facilities[0].cells).toContain('-1,0');
  await page.getByRole('button', { name: '線路', exact: true }).click(); await clickCell(page, 8, 20); await clickCell(page, 28, 20); await page.keyboard.press('Enter');
  await page.locator('[data-action=tracks-apply]').click();
  const rails = await saved(page); expect(rails.trackLines).toHaveLength(1); expect(rails.facilities[0].name).toBe('京橋駅');
  await page.locator('#map-tools [data-tool=track]').click();await clickCell(page,20,20,['Shift']);await page.keyboard.press('Delete');await page.locator('[data-action=tracks-apply]').click();
  const savedWork = await downloadWork(page);
  const erased = await readSavedModel(savedWork); expect(erased.trackLines).toHaveLength(0); expect(erased.facilities).toEqual(rails.facilities);
  await openSavedWork(page, savedWork, 'rails.smepkg');
  await enterRegionFromWorld(page);
  expect(await saved(page)).toEqual(erased);
}

test('線路線と駅の自由配置・衝突拒否・形状・消去・保存', railWorkflow);
/** 既存の未接続線を再接続し、取消・履歴・保存への反映を確認する。@param fixture 画面 @returns 検証完了 */
async function reconnectWorkflow({page}:{page:Page}):Promise<void>{
  const doc=createDocument(32,32);
  doc.trackLines=[
    {id:'main',start:point(4,12,4),end:point(28,12,4)},
    {id:'branch',start:point(16,12,4),end:point(16,24,4)},
  ];
  await page.goto('/');
  await openFixture(page,doc,'junction.smepkg');
  await enterRegionFromWorld(page);
  const button=page.getByRole('button',{name:'線路の再接続',exact:true});
  await button.click();
  await expect(page.locator('#toast')).toContainText(/端点の接続\s*1か所/);
  await page.locator('[data-action=tracks-cancel]').click();
  expect((await saved(page)).trackLines).toEqual(doc.trackLines);
  await button.click();
  await page.locator('[data-action=tracks-apply]').click();
  const updated=(await saved(page)).trackLines!;
  expect(updated[1].startConnection).toEqual({trackId:'main'});
  await button.click();
  await expect(page.locator('#toast')).toContainText('再接続できる端点や統合できる区間はありません');
  await page.getByRole('button',{name:'戻す',exact:true}).click();
  expect((await saved(page)).trackLines).toEqual(doc.trackLines);
  await page.getByRole('button',{name:'やり直す',exact:true}).click();
  expect((await saved(page)).trackLines).toEqual(updated);
}
test('線路の再接続で未接続のT字を確認・取消・確定し、再実行とUndo／Redo後の保存を確認する',reconnectWorkflow);
/** 枝線の先端を横切る本線を後から描く。@param fixture 画面 @returns 検証完了 */
async function branchBeforeMain({page}:{page:Page}):Promise<void>{
  await startMap(page);
  await page.getByRole('button',{name:'線路',exact:true}).click();
  await clickCell(page,16,24);
  await clickCell(page,16,12);
  await page.keyboard.press('Enter');
  await clickCell(page,4,12);
  await clickCell(page,28,12);
  await page.keyboard.press('Enter');
  await page.locator('[data-action=tracks-apply]').click();
  const lines=(await saved(page)).trackLines!;
  expect(lines).toHaveLength(2);
  expect(lines[0].endConnection).toEqual({trackId:lines[1].id});
  await page.getByRole('button',{name:'戻す',exact:true}).click();
  const undone=(await saved(page)).trackLines!;
  expect(undone).toHaveLength(0);
}
test('枝線の後から本線を描くと端点がつながり、Undoで両方を取り消す',branchBeforeMain);
/** 共通の区間が切れたとき、確定時の警告と保存・履歴の境界を確認する。@param fixture 画面 @returns 完了 */
async function sharedRailDraft({page}:{page:Page}):Promise<void>{
  const {RailNetwork}=await import('../../../../src/features/routing/rail-path.ts');
  const {addFacility}=await import('../../../../src/features/map/document.ts');
  const {WorkPackage}=await import('../../../../src/features/persistence/work-package.ts');
  const {encodeFixture}=await import('../../../helpers/package-codec.ts');
  const doc=createDocument(16,16);
  const ids:string[]=[];
  for(const [i,x] of [2,5,8].entries()){
    const station=addFacility(doc,x,4,'station');
    station.name=['A駅','B駅','C駅'][i];
    if(i)doc.trackLines!.push({id:crypto.randomUUID(),start:point((x-2)*4,17,4),end:point(x*4-1,17,4),startConnection:{stationId:ids[i-1]},endConnection:{stationId:station.id}});
    ids.push(station.id);
  }
  const mode={id:crypto.randomUUID(),name:'電車',railEligible:true,instant:false,speeds:[20,40,60] as [number,number,number]};
  doc.railRoutes=[];
  for(const name of ['北部快速','北部本線']){
    doc.railRoutes.push({id:crypto.randomUUID(),name,travelModeId:mode.id,defaultMinutes:2,
      stops:[{stationId:ids[0],pass:false},{stationId:ids[1],pass:name==='北部快速',minutes:3},{stationId:ids[2],pass:false}],
      legs:new RailNetwork(doc).path(ids[0],ids[2])!.legs});
  }
  const {saveRailRoutes}=await import('../../../../src/features/routing/rail-persistence.ts');
  const buffer=await encodeFixture(JSON.stringify({...doc,railRoutes:saveRailRoutes(doc.railRoutes)}),{worldRoutes:[],modes:[mode]});
  await page.goto('/');
  await page.locator('#file').setInputFiles({name:'rail.smepkg',mimeType:'application/x-smepkg',buffer});
  await enterRegionFromWorld(page);
  const track=page.locator('#map-tools [data-tool=track]');
  const control=page.locator('#selection-actions wa-switch');
  const apply=page.locator('[data-action=tracks-apply]');
  const warning=page.getByRole('dialog',{name:'軌道ルートの削除'});
  /** 確定した線路と名前・停車設定を作品から読み直す。@param removed 削除済みか @param lines 線路の本数 @returns 完了 */
  async function verify(removed:boolean,lines=removed?1:2):Promise<void>{
    const work=await WorkPackage.open(new Blob([new Uint8Array(await downloadWork(page))]));
    const {document}=await work.loadRegion(work.regions[0].id);
    expect(document.facilities).toHaveLength(3);
    expect(document.trackLines).toHaveLength(lines);
    expect(document.railRoutes??[]).toEqual(removed?[]:doc.railRoutes);
  }
  /** 駅接続の印が描かれているかを調べる。@param なし @returns 緑の有無 */
  async function marked():Promise<boolean>{
    return page.locator('#map-canvas').evaluate(
      /** 緑の画素を照合する。@param element 地域キャンバス @returns 印の有無 */
      element=>{
        const canvas=element as HTMLCanvasElement;
        const {data}=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height);
        for(let i=0;i<data.length;i+=4)if(data[i]===107&&data[i+1]===255&&data[i+2]===154)return true;
        return false;
      });
  }
  await clickCell(page,21,17);await page.keyboard.press('Delete');
  await expect(warning).toContainText('北部本線');
  await expect(warning).toContainText('北部快速');
  await warning.getByRole('button',{name:'キャンセル'}).click();
  await verify(false);
  await dragCells(page,[21,17],[21,25]);
  await expect(warning).toContainText('北部本線');
  await expect(warning).toContainText('北部快速');
  await warning.getByRole('button',{name:'キャンセル'}).click();
  await verify(false);
  await clickCell(page,15,17);await page.keyboard.press('Delete');
  await expect(warning).toContainText('北部快速');
  await expect(warning).toContainText('北部本線');
  await warning.getByRole('button',{name:'キャンセル'}).click();
  await expect(page.locator('[data-action=track-edit]')).toBeVisible();
  await verify(false);
  await clickCell(page,15,17);
  await page.locator('#selection-actions [data-action=track-delete]').click();
  await warning.getByRole('button',{name:'削除',exact:true}).click();
  await verify(true);
  await page.getByRole('button',{name:'戻す',exact:true}).click();
  await verify(false);
  await clickCell(page,15,17);
  const canvas=page.locator('#map-canvas');
  const box=(await canvas.boundingBox())!;
  await page.mouse.move(box.x+32+20*8,box.y+32+17.5*8);
  await page.mouse.down();
  await page.mouse.move(box.x+32+16.5*8,box.y+32+22.5*8,{steps:5});
  await page.mouse.up();
  await expect(warning).toContainText('北部快速');
  await warning.getByRole('button',{name:'キャンセル'}).click();
  await verify(false);
  await clickCell(page,21,17);
  await page.keyboard.press('Meta+c');
  await expect(page.locator('#status')).toContainText('コピーしました');
  await page.keyboard.press('Meta+v');
  await clickCell(page,41,29);
  await expect(apply).toHaveCount(0);
  expect((await saved(page)).facilities).toHaveLength(4);
  await page.getByRole('button',{name:'戻す',exact:true}).click();
  await verify(false);
  await track.click();
  await expect.poll(marked).toBe(true);
  await control.click();
  await expect.poll(marked).toBe(false);
  await control.click();
  await expect.poll(marked).toBe(true);
  await clickCell(page,15,17,['Shift']);await page.keyboard.press('Delete');
  await expect.poll(marked).toBe(true);
  await expect(warning).toBeHidden();
  await verify(false);
  await apply.click();
  await expect(warning).toContainText('北部快速');
  await expect(warning).toContainText('北部本線');
  await warning.getByRole('button',{name:'キャンセル'}).click();
  await expect(apply).toBeVisible();
  await apply.click();
  await expect(warning).toBeVisible();
  await warning.getByRole('button',{name:'キャンセル'}).click();
  await page.locator('[data-action=tracks-cancel]').click();
  await expect.poll(marked).toBe(false);
  await verify(false);
  await track.click();
  await expect.poll(marked).toBe(true);
  await clickCell(page,15,17,['Shift']);await page.keyboard.press('Delete');
  await apply.click();
  await warning.getByRole('button',{name:'キャンセル'}).click();
  for(const x of [12,20])await page.locator('#map-canvas').click({position:{x:32+x*8,y:32+17.5*8}});
  await apply.click();
  await expect(apply).toBeHidden();
  const repaired=await WorkPackage.open(new Blob([new Uint8Array(await downloadWork(page))]));
  const {document}=await repaired.loadRegion(repaired.regions[0].id);
  expect(document.railRoutes).toHaveLength(2);
  for(const [i,route] of document.railRoutes!.entries()){
    const {legs,...metadata}=doc.railRoutes[i];
    expect(route).toMatchObject(metadata);
    expect(route.legs[0][0].trackId).not.toBe(legs[0][0].trackId);
    expect(route.legs[1]).toEqual(legs[1]);
  }
  await page.getByRole('button',{name:'戻す',exact:true}).click();
  await verify(false);
  await track.getByRole('button').press('ArrowDown');
  await page.getByRole('menuitemradio',{name:'線路を消す'}).click();
  await clickCell(page,15,17);
  await expect(warning).toBeHidden();
  await verify(false);
  await apply.click();
  await warning.getByRole('button',{name:'削除',exact:true}).click();
  await verify(true);
  await page.getByRole('button',{name:'戻す',exact:true}).click();
  await verify(false);
  await page.getByRole('button',{name:'やり直す',exact:true}).click();
  await verify(true);
  await page.getByRole('button',{name:'戻す',exact:true}).click();
  await track.click();
  for(const [x,y] of [[9.5,20],[9.5,24.5],[33.5,24.5],[33.5,20]]){
    await page.locator('#map-canvas').click({position:{x:32+x*8,y:32+y*8}});
  }
  await apply.click();
  await verify(false,5);
  const remove=page.locator('#selection-actions').getByRole('button',{name:'駅を削除'});
  await clickCell(page,21,17);
  await remove.click();
  await expect(warning).toContainText('北部本線');
  await expect(warning).not.toContainText('北部快速');
  await warning.getByRole('button',{name:'キャンセル'}).click();
  await verify(false,5);
  await clickCell(page,21,17);
  await remove.click();
  await warning.getByRole('button',{name:'削除',exact:true}).click();
  const bypass=await WorkPackage.open(new Blob([new Uint8Array(await downloadWork(page))]));
  const updated=(await bypass.loadRegion(bypass.regions[0].id)).document;
  expect(updated.facilities).toHaveLength(2);
  expect(updated.railRoutes).toHaveLength(1);
  expect(updated.railRoutes![0]).toMatchObject({...doc.railRoutes[0],
    stops:[doc.railRoutes[0].stops[0],doc.railRoutes[0].stops[2]],
    legs:new RailNetwork(updated).path(ids[0],ids[2])!.legs});
  await page.getByRole('button',{name:'戻す',exact:true}).click();
  await verify(false,5);
  await page.getByRole('button',{name:'やり直す',exact:true}).click();
  const replay=await WorkPackage.open(new Blob([new Uint8Array(await downloadWork(page))]));
  expect((await replay.loadRegion(replay.regions[0].id)).document.railRoutes).toEqual(updated.railRoutes);
}
test('駅の変更と線路の確定で削除対象の軌道ルートだけを警告し、履歴を戻せる',sharedRailDraft);
/** 接続参照だけを切り替え、斜め分岐の印と駅間の到達判定を複数倍率で照合する。@param fixture 画面 @returns 完了 */
async function connectionMarks({page}:{page:Page}):Promise<void>{
  const {addFacility}=await import('../../../../src/features/map/document.ts');
  const doc=createDocument(16,16);
  addFacility(doc,2,4,'station').id='A';
  addFacility(doc,8,4,'station').id='B';
  addFacility(doc,5,9,'station').id='C';
  addFacility(doc,11,4,'facility').id='D';
  doc.trackLines=[
    {id:'main',start:point(12,17,4),end:point(31,17,4),startConnection:{stationId:'A'},endConnection:{stationId:'B'}},
    {id:'branch',start:point(17,17,4),end:point(21,35,4),endConnection:{stationId:'C'}},
    {id:'cross',start:point(25,12,4),end:point(25,28,4)},
    {id:'facility',start:point(36,17,4),end:point(43,17,4),endConnection:{facilityId:'D'}},
  ];
  await page.goto('/');
  for(const step of [8,20]){
    const states=await page.evaluate(
      /** 強調用キャンバス上の色と同じ接続網の経路を取得する。@param input 試験用地域と倍率 @returns 接続前後の状態 */
      async({doc,step})=>{
        const render='/src/features/track/render.ts',path='/src/features/routing/rail-path.ts';
        const {drawTrackConnections}=await import(render);
        const {RailNetwork}=await import(path);
        const canvas=document.createElement('canvas');
        canvas.width=step*50;canvas.height=step*40;
        const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
        /** 接続点の周囲に指定色の印があるか調べる。@param x 横 @param y 縦 @param color RGB @param radius 範囲 @returns 印の有無 */
        function has(x:number,y:number,color:number,radius=4):boolean{
          const {data}=ctx.getImageData(x*step-radius,y*step-radius,radius*2,radius*2);
          for(let i=0;i<data.length;i+=4)if(data[i]*65536+data[i+1]*256+data[i+2]===color&&data[i+3]>200)return true;
          return false;
        }
        const states=[];
        for(const connected of [false,true]){
          if(connected)doc.trackLines![1].startConnection={trackId:'main'};
          ctx.clearRect(0,0,canvas.width,canvas.height);
          drawTrackConnections(ctx,doc,step,0,0);
          states.push({reached:!!new RailNetwork(doc).path('A','C'),junction:has(17.5,17.5,0xffffff),
            loose:has(17.5,17.5,0xff8357,step*1.6),cross:has(25.5,17.5,0xffffff),
            station:has(12,17.5,0x6bff9a),facility:has(44,17.5,0xe6b2ff)});
        }
        return states;
      },{doc,step});
    expect(states).toEqual([
      {reached:false,junction:false,loose:true,cross:false,station:true,facility:true},
      {reached:true,junction:true,loose:false,cross:false,station:true,facility:true},
    ]);
  }
}
test('斜めの枝線が同じ位置にあっても接続参照によって分岐と未接続の表示と到達可否が変わる',connectionMarks);

/** 選択ツールの直接編集と、副メニューの連続消去で確定範囲を分ける。@param fixture 画面 @returns 完了 */
async function trackRemoval({page}:{page:Page}):Promise<void>{
  const doc=createDocument(24,24);
  for(const y of [12,20,28])doc.trackLines!.push({id:'line-'+y,start:point(8,y,4),end:point(28,y,4)});
  await page.goto('/');
  await openFixture(page,doc,'remove.smepkg');
  await enterRegionFromWorld(page);
  const track=page.locator('#map-tools [data-tool=track]');
  const trigger=track.getByRole('button');
  const menu=page.getByRole('menu',{name:'線路',exact:true});
  const actions=page.locator('#selection-actions');
  const canvas=page.locator('#map-canvas');
  const undo=page.getByRole('button',{name:'戻す',exact:true});
  const apply=actions.locator('[data-action=tracks-apply]');
  const first={x:32+15.5*8,y:32+12.5*8};
  await clickCell(page,15,12);
  await expect(actions.locator('wa-button')).toHaveText(['線路を編集','線路を削除']);
  await dragCells(page,[28,12],[33,12]);
  expect((await saved(page)).trackLines![0].end).toEqual(point(33,12,4));
  await undo.click();
  expect((await saved(page)).trackLines).toEqual(doc.trackLines);
  await canvas.click({position:first,button:'right'});
  await page.locator('#context').getByRole('button',{name:'線路を削除'}).click();
  expect((await saved(page)).trackLines).toEqual(doc.trackLines!.slice(1));
  await undo.click();
  await clickCell(page,15,12);
  await actions.getByRole('button',{name:'線路を編集'}).click();
  await expect(apply).toBeVisible();
  await expect(canvas).toBeFocused();
  await expect(actions.getByRole('button',{name:'線路を削除'})).toBeVisible();
  await page.keyboard.press('Delete');
  await expect(apply).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(apply).toHaveCount(0);
  expect((await saved(page)).trackLines).toEqual(doc.trackLines);

  await trigger.hover();await page.mouse.down();await expect(menu).toBeVisible();await page.mouse.up();
  await expect(menu.getByRole('menuitemradio',{name:'線路を描く'})).toHaveAttribute('aria-checked','true');
  await expect(menu.locator('svg')).toHaveCount(2);
  await page.screenshot({path:pngPath('track-erase-menu.png'),animations:'disabled'});
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(apply).toHaveCount(0);
  await trigger.press('ArrowDown');
  await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
  await expect(track).toHaveAttribute('data-icon','track-erase');
  await expect(canvas).toBeFocused();
  await expect(actions.locator('wa-switch')).toHaveJSProperty('checked',true);
  /** 赤い消去候補の描画を調べる。@param なし @returns 赤い画素があるか */
  async function red():Promise<boolean>{
    return canvas.evaluate(
      /** 一番上の線路の中央を確認する。@param node 図面 @param at 位置 @returns 赤い画素の有無 */
      (node,at)=>{
        const c=node as HTMLCanvasElement,scale=c.width/c.clientWidth;
        const {data}=c.getContext('2d')!.getImageData(at.x*scale,at.y*scale,1,1);
        return data[0]===228&&data[1]===49&&data[2]===49;
      },first);
  }
  await canvas.hover({position:first});await expect.poll(red).toBe(true);
  await page.screenshot({path:pngPath('track-erase-preview.png'),animations:'disabled'});
  await canvas.hover({position:{x:200,y:158}});await expect.poll(red).toBe(false);
  await canvas.click({position:first});await expect.poll(red).toBe(false);
  await clickCell(page,14,20);
  expect((await saved(page)).trackLines).toEqual(doc.trackLines);
  await trigger.press('ArrowDown');
  await expect(menu.getByRole('menuitemradio',{name:'線路を消す'})).toHaveAttribute('aria-checked','true');
  await menu.getByRole('menuitemradio',{name:'線路を描く'}).click();
  await expect(track).toHaveAttribute('data-icon','track');
  await clickCell(page,10,35);await clickCell(page,30,35);
  await canvas.click({position:first,button:'right'});
  await expect(page.locator('#context')).toBeHidden();
  await expect(apply).toBeVisible();
  await apply.click();
  expect((await saved(page)).trackLines).toEqual(doc.trackLines!.slice(2));
  await undo.click();
  expect((await saved(page)).trackLines).toEqual(doc.trackLines);
  await trigger.press('ArrowDown');
  await menu.getByRole('menuitemradio',{name:'線路を消す'}).click();
  await clickCell(page,15,12);
  await actions.locator('[data-action=tracks-cancel]').click();
  await expect(track).toHaveAttribute('data-icon','track');
  await expect(canvas).toBeFocused();
  expect((await saved(page)).trackLines).toEqual(doc.trackLines);
}
test('地域の線路は選択から直接伸縮・削除し、線路を消す副メニューでは複数本をまとめて確定できる',trackRemoval);
