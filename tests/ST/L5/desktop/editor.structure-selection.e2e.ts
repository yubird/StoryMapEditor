import { selectChoice } from '../../../helpers/dropdown.ts';
import { selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { approveSave, invokeMenu, savedNativeDocument, quitApp, focusPage } from '../../../helpers/desktop-editor.ts';

/** 保存・読み込み完了後に選択ツールを長押しし、構造モードを選ぶ。@param application 対象アプリ @param page 間取り画面 @returns 完了 */
async function selectStructureMode(application: ElectronApplication, page: Page): Promise<void> {
  await expect(page.locator('#loading-dialog')).toBeHidden();
  await focusPage(application, page);
  const button = page.locator('#plan-tools [data-plan-tool=select]');
  await button.click({ trial: true });
  await button.hover();
  await page.mouse.down();
  const menu = page.getByRole('menu', { name: '選択モード' });
  try {
    await expect(menu).toBeVisible();
  } finally {
    await page.mouse.up();
  }
  await menu.getByRole('menuitem', { name: '構造を選択', exact: true }).click();
}

/** OSメニューで建物名を表示し既存の建物操作を検証する。@param なし @returns 完了 */
async function nativeBuildingReviewWorkflow():Promise<void>{
 const {structureDocument}=await import('../../../helpers/structure.ts'),{canvasPoint}=await import('../../../helpers/canvas.ts');
 const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env}),path=join(await mkdtemp(join(tmpdir(),'storymap-building-')),'building.smepkg');
/** 分割座標をクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function click(page:Page,x:number,y:number):Promise<void>{await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:x/4,y:y/4})});}
/** 選択構造をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page:Page,a:[number,number],b:[number,number]):Promise<void>{const box=(await page.locator('#map-canvas').boundingBox())!,start=await canvasPoint(page,{x:a[0]/4,y:a[1]/4}),end=await canvasPoint(page,{x:b[0]/4,y:b[1]/4});await page.mouse.move(box.x+start.x,box.y+start.y);await page.mouse.down();await page.mouse.move(box.x+end.x,box.y+end.y,{steps:5});await page.mouse.up();}
/** 構造の説明ダイアログを確認して操作を開始する。@param page 画面 @param operation 操作 @returns 完了 */
async function operation(page:Page,operation:'移動'|'コピー'|'削除'):Promise<void>{const dialog=page.getByRole('dialog');await expect(dialog).toContainText('地下・上層構造');await selectChoice(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), operation);await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();if(operation==='コピー')await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();}
/** 1階で建物名を登録する。@param page 画面 @param x 基準位置の分割列 @param y 基準位置の分割行 @param name 建物名 @returns 完了 */
async function registerBuilding(page:Page,x=10,y=10,name='本館'):Promise<void>{await selectStructureMode(application,page);await click(page,x,y);const dialog=page.getByRole('dialog');await selectChoice(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), '登録');await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();await dialog.getByRole('textbox',{name:'名称',exact:true}).fill(name);await dialog.getByRole('button',{name:'確定',exact:true}).click();}

 /** 文書を読み込み間取りを開く。@param page 画面 @param doc 文書 @returns 完了 */
 async function open(page:import('@playwright/test').Page,doc:import('../../../../src/models/map.ts').MapDocument):Promise<void>{await page.locator('#file').setInputFiles({name:'structure.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);}
 /** OSの別名保存で検証文書を取得する。@param page 画面 @returns 保存済み文書 */
 async function saved(page:import('@playwright/test').Page):Promise<import('../../../../src/models/map.ts').MapDocument>{await application.evaluate(approveSave,path);const doc=await savedNativeDocument(application,path,'save-as');delete doc.viewport;return doc;}
 try{const page=await application.firstWindow();
 await open(page,structureDocument());await registerBuilding(page);const registered=await saved(page);expect(registered.facilities[0].floorplan!.buildings![0].name).toBe('本館');
 await application.evaluate(invokeMenu,'building-names');
 const initialLabel=registered.facilities[0].floorplan!.buildings![0].label;await page.keyboard.down('Meta');await drag(page,[initialLabel.x,initialLabel.y],[initialLabel.x+4,initialLabel.y+4]);await page.keyboard.up('Meta');const named=await saved(page);expect(named.facilities[0].floorplan!.buildings![0].label.x).toBeCloseTo(initialLabel.x+4);expect(named.facilities[0].floorplan!.buildings![0].needsReview).toBe(false);
 await page.getByRole('button',{name:'石敷き',exact:true}).click();await click(page,26,10);expect((await saved(page)).facilities[0].floorplan!.buildings![0].needsReview).toBe(true);
 await selectStructureMode(application,page);await click(page,10,10);await operation(page,'削除');await expect(page.locator('#toast')).toContainText('範囲を更新');expect((await saved(page)).facilities[0].floorplan!.buildings).toHaveLength(1);
 await click(page,10,10);const dialog=page.getByRole('dialog');await selectChoice(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), '範囲を更新');await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();await expect(dialog).toBeHidden();await expect(page.locator('#selection-info')).toContainText('1階の基準位置');await page.getByRole('button',{name:'この範囲で更新',exact:true}).click();const confirmed=await saved(page);expect(confirmed.facilities[0].floorplan!.buildings![0].needsReview).toBe(false);
 await page.screenshot({path:'test-results/building-overlay.png'});await open(page,confirmed);expect((await saved(page)).facilities[0].floorplan!.buildings).toEqual(confirmed.facilities[0].floorplan!.buildings);
 }finally{await application.evaluate(quitApp);await application.close();}
}

test('製品版で建物登録・名称位置調整・編集後削除禁止・範囲更新と保存',nativeBuildingReviewWorkflow);

/** OSメニューで建物名を表示し既存の建物操作を検証する。@param なし @returns 完了 */
async function nativeBuildingNameSelection():Promise<void>{
 const {structureDocument}=await import('../../../helpers/structure.ts'),{canvasPoint}=await import('../../../helpers/canvas.ts');
 const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env}),path=join(await mkdtemp(join(tmpdir(),'storymap-building-')),'building.smepkg');
/** 分割座標をクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function click(page:Page,x:number,y:number):Promise<void>{await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:x/4,y:y/4})});}
/** 選択構造をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page:Page,a:[number,number],b:[number,number]):Promise<void>{const box=(await page.locator('#map-canvas').boundingBox())!,start=await canvasPoint(page,{x:a[0]/4,y:a[1]/4}),end=await canvasPoint(page,{x:b[0]/4,y:b[1]/4});await page.mouse.move(box.x+start.x,box.y+start.y);await page.mouse.down();await page.mouse.move(box.x+end.x,box.y+end.y,{steps:5});await page.mouse.up();}
/** 構造の説明ダイアログを確認して操作を開始する。@param page 画面 @param operation 操作 @returns 完了 */
async function operation(page:Page,operation:'移動'|'コピー'|'削除'):Promise<void>{const dialog=page.getByRole('dialog');await expect(dialog).toContainText('地下・上層構造');await selectChoice(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), operation);await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();if(operation==='コピー')await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();}
/** 1階で建物名を登録する。@param page 画面 @param x 基準位置の分割列 @param y 基準位置の分割行 @param name 建物名 @returns 完了 */
async function registerBuilding(page:Page,x=10,y=10,name='本館'):Promise<void>{await selectStructureMode(application,page);await click(page,x,y);const dialog=page.getByRole('dialog');await selectChoice(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), '登録');await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();await dialog.getByRole('textbox',{name:'名称',exact:true}).fill(name);await dialog.getByRole('button',{name:'確定',exact:true}).click();}

 /** 文書を読み込み間取りを開く。@param page 画面 @param doc 文書 @returns 完了 */
 async function open(page:import('@playwright/test').Page,doc:import('../../../../src/models/map.ts').MapDocument):Promise<void>{await page.locator('#file').setInputFiles({name:'structure.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);}
 /** OSの別名保存で検証文書を取得する。@param page 画面 @returns 保存済み文書 */
 async function saved(page:import('@playwright/test').Page):Promise<import('../../../../src/models/map.ts').MapDocument>{await application.evaluate(approveSave,path);const doc=await savedNativeDocument(application,path,'save-as');delete doc.viewport;return doc;}
 try{const page=await application.firstWindow();
 await open(page,structureDocument());await registerBuilding(page);const registered=await saved(page),building=registered.facilities[0].floorplan!.buildings![0];expect(building.fontSize).toBe(16);expect(building.label).toEqual({x:20,y:20});expect(building.anchor).toEqual({x:10,y:10});
 await page.locator('#plan-tools [data-plan-tool=select]').click();await application.evaluate(invokeMenu,'building-names');await click(page,building.label.x,building.label.y);await expect(page.locator('#selection-info')).toContainText('建物：本館');
 await page.getByRole('button',{name:'名称を設定',exact:true}).click();const dialog=page.getByRole('dialog');await dialog.getByRole('textbox',{name:'名称',exact:true}).fill('新本館');await dialog.getByRole('textbox',{name:'補足',exact:true}).fill('建物の補足');await dialog.getByRole('button',{name:'確定',exact:true}).click();await expect(page.locator('#selection-info')).toContainText('新本館');
 await page.getByRole('button',{name:'文字サイズ · 16',exact:true}).click();await dialog.getByRole('spinbutton',{name:'文字サイズ（4〜72）',exact:true}).fill('24');await dialog.getByRole('button',{name:'確定',exact:true}).click();
 await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:building.label.x/4,y:building.label.y/4}),button:'right'});const menu=page.locator('#context');await expect(menu.getByRole('button',{name:'名称を設定',exact:true})).toBeVisible();await expect(menu.getByRole('button',{name:/ブラシ|削除|名称範囲を編集/})).toHaveCount(0);await expect(page.locator('#selection-info')).toContainText('建物：新本館（建物の補足）');
 await page.keyboard.press('Escape');await click(page,building.label.x,building.label.y);await page.keyboard.press('Delete');const savedDoc=await saved(page),current=savedDoc.facilities[0].floorplan!;expect(current.buildings![0].name).toBe('新本館');expect(current.buildings![0].fontSize).toBe(24);expect(current.buildings![0].needsReview).toBe(false);expect(current.floors).toEqual(registered.facilities[0].floorplan!.floors);expect(current.rooms).toEqual(registered.facilities[0].floorplan!.rooms);expect(current.objects).toEqual(registered.facilities[0].floorplan!.objects);
 await page.keyboard.down('Meta');await drag(page,[20,20],[24,24]);await page.keyboard.up('Meta');await page.getByRole('button',{name:'名前を中央へ戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan!.buildings![0].label).toEqual({x:20,y:20});
 }finally{await application.evaluate(quitApp);await application.close();}
}

test('製品版の建物名は16で中央配置・名称編集・専用右クリック・誤削除防止',nativeBuildingNameSelection);
