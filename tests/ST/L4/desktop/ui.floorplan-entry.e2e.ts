import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { focusPage, quitApp } from '../../../helpers/desktop-editor.ts';

/** 建物確認中に編集メニューが無効になっているか読む。@param electron Electron API @returns 各メニューの有効状態 */
function confirmationMenuState({Menu}:typeof import('electron')):Record<string,boolean>{const result:Record<string,boolean>={};for(const id of ['new','open','save','save-as','export','undo','redo','palette','rename','select-all','copy','paste','building-names'])result[id]=Menu.getApplicationMenu()?.getMenuItemById(id)?.enabled??false;return result;}

/** 出力アプリでも確認モードのメニュー制限とEscape復帰を確認する。@param なし @returns 完了 */
async function nativeBuildingConfirmation():Promise<void>{
 const {structureDocument}=await import('../../../helpers/structure.ts'),{selectStructure}=await import('../../../../src/features/floorplan/structure-selection.ts'),{canvasPoint}=await import('../../../helpers/canvas.ts');
 const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
 try{const page=await application.firstWindow(),doc=structureDocument(),root=doc.facilities[0].floorplan!;root.buildings=[{id:'confirmation',name:'本館',subtitle:'',fontSize:16,label:{x:20,y:20},anchor:{x:10,y:10},selection:selectStructure(root,1,{x:10,y:10})!,needsReview:true}];
  await page.locator('#file').setInputFiles({name:'confirmation.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);
  await focusPage(application,page);
  const button=page.locator('#plan-tools [data-plan-tool=select]').getByRole('button');await button.click();await button.hover();await page.mouse.down();await expect(page.getByRole('menu',{name:'選択モード'})).toBeVisible();await page.mouse.up();await page.getByRole('menuitem',{name:'構造を選択',exact:true}).click();await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:2.5,y:2.5})});const dialog=page.getByRole('dialog');await selectChoice(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), '範囲を更新');await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();await expect(page.getByRole('region',{name:'建物確認モード'})).toBeVisible();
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
  async function restored():Promise<boolean>{const state=await application.evaluate(confirmationMenuState);return state.new&&state.open&&state.save&&state['building-names'];}
  await expect.poll(restored).toBe(true);
 }finally{await application.evaluate(quitApp);await application.close();}
}

test('製品版の建物確認モードは編集メニューを無効化してEscapeで復帰する',nativeBuildingConfirmation);
