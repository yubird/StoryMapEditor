/**
 * @file 製品版の建物確認中は編集を制限し、Escapeで編集に戻れることを確認する。
 * @see [建物の範囲と建具の確認](../../../../docs/specs/L5/editor.building-review.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { canvasPoint, switchFloor, selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { fixtureReviewDocument } from '../../../helpers/structure.ts';
import { focusPage, invokeMenu, quitApp } from '../../../helpers/desktop-editor.ts';

/** 建物確認中に編集メニューが無効になっているか読む。@param electron Electron API @returns 各メニューの有効状態 */
function confirmationMenuState({Menu}:typeof import('electron')):Record<string,boolean>{const result:Record<string,boolean>={};for(const id of ['new','open','save','save-as','export','undo','redo','palette','rename','select-all','copy','paste','building-names','adjacent-walls'])result[id]=Menu.getApplicationMenu()?.getMenuItemById(id)?.enabled??false;return result;}

/** 出力アプリでも確認モードのメニュー制限とEscape復帰を確認する。@param なし @returns 完了 */
async function nativeBuildingConfirmation():Promise<void>{
 const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
 try{const page=await application.firstWindow(),doc=fixtureReviewDocument();
  await page.locator('#file').setInputFiles({name:'confirmation.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);
  await focusPage(application,page);
  const button=page.locator('#plan-tools [data-plan-tool=select]').getByRole('button');await button.click();await button.hover();await page.mouse.down();await expect(page.getByRole('menu',{name:'選択モード'})).toBeVisible();await page.mouse.up();await page.getByRole('menuitem',{name:'建物を選択',exact:true}).click();await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:2.5,y:2.5})});await page.getByRole('button',{name:'範囲を確認',exact:true}).click();await expect(page.getByRole('region',{name:'建物確認モード'})).toBeVisible();
  await focusPage(application,page);
  const window=await application.browserWindow(page);
  /** 現在も有効なメニューとOS上のフォーカスを取得する。@param なし @returns メニューとフォーカスの状態 */
  async function lockedMenus():Promise<{enabled:string[];focused:boolean}>{
    const enabled:string[]=[];
    for(const [id,active] of Object.entries(await application.evaluate(confirmationMenuState)))if(active)enabled.push(id);
    const focused=await window.evaluate(/** OS上のフォーカスを確認する。@param target 対象ウィンドウ @returns フォーカス中か */ target=>target.isFocused());
    return {enabled,focused};
  }
  await expect.poll(lockedMenus).toEqual({enabled:[],focused:true});
  await expect(page.getByRole('button',{name:'範囲を更新',exact:true})).toBeInViewport();await expect(page.getByRole('button',{name:'範囲更新をキャンセル',exact:true})).toBeInViewport();await page.screenshot({path:pngPath('native-building-confirmation.png')});await page.keyboard.press('Escape');await expect(page.getByRole('region',{name:'建物確認モード'})).toHaveCount(0);
  /** 確認取消後に通常のメニューへ戻ったか読む。@param なし @returns 基本操作が有効か */
  async function restored():Promise<boolean>{const state=await application.evaluate(confirmationMenuState);return state.new&&state.open&&state.save&&state['building-names']&&state['adjacent-walls'];}
  await expect.poll(restored).toBe(true);

  /** 隣接階の壁の切替可否と表示設定を読む。@param なし @returns メニューの状態 */
  async function adjacentState() {
    return application.evaluate(/** 透過表示の項目を取得する。@param electron Electron API @returns 有効状態とチェック */
      ({Menu}) => {
        const item = Menu.getApplicationMenu()!.getMenuItemById('adjacent-walls')!;
        return { enabled: item.enabled, checked: item.checked };
      });
  }
  await expect.poll(adjacentState).toEqual({ enabled: true, checked: true });
  await application.evaluate(invokeMenu, 'adjacent-walls');
  await expect.poll(adjacentState).toEqual({ enabled: true, checked: false });
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 2.5, y: 2.5 }) });
  await page.getByRole('button', { name: '範囲を確認', exact: true }).click();
  await switchFloor(page, '2階');
  await expect.poll(adjacentState).toEqual({ enabled: false, checked: false });
  await page.getByRole('button', { name: '範囲を更新', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '確認する', exact: true }).click();
  const panel = page.getByRole('region', { name: '建具確認モード' });
  await expect(panel).toBeVisible();
  await expect.poll(adjacentState).toEqual({ enabled: false, checked: false });
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await switchFloor(page, '2階');
  await expect.poll(adjacentState).toEqual({ enabled: true, checked: false });
  await application.evaluate(invokeMenu, 'adjacent-walls');
  await expect.poll(adjacentState).toEqual({ enabled: true, checked: true });
 }finally{await application.evaluate(quitApp);await application.close();}
}

test('製品版の建物確認モードは編集メニューを無効化してEscapeで復帰する',nativeBuildingConfirmation);
