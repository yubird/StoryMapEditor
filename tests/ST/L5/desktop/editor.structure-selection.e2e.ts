/**
 * @file 製品版で建物の構造を変更した後も、登録範囲と表示名が保存内容に反映されることを確認する。
 * @see [建物の登録と構造選択](../../../../docs/specs/L5/editor.structure-selection.md)
 */
import { selectStructure } from '../../../../src/features/floorplan/structure-selection.ts';
import { clickCell, drag as dragCell } from '../../../helpers/floorplan-editor.ts';
import { fixtureReviewDocument, structureDocument } from '../../../helpers/structure.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { switchFloor, canvasPoint, selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { rejectSaveDialog, replayNativeHistory, buildingMenuState, approveOpen, approveSave, invokeMenu, waitForNativeMenu, savedNativeDocument, quitApp, focusPage } from '../../../helpers/desktop-editor.ts';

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
  await menu.getByRole('menuitem', { name: '建物を選択', exact: true }).click();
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
/** 1階で建物名を登録する。@param page 画面 @param x 基準位置の分割列 @param y 基準位置の分割行 @param name 建物名 @returns 完了 */
async function registerBuilding(page:Page,x=10,y=10,name='本館'):Promise<void>{await selectStructureMode(application,page);await click(page,x,y);const dialog=page.getByRole('dialog');await expect(dialog.getByRole('heading')).toHaveText('建物を登録');await dialog.getByRole('textbox',{name:'建物名',exact:true}).fill(name);await dialog.getByRole('button',{name:'確定',exact:true}).click();}

 /** 文書を読み込み間取りを開く。@param page 画面 @param doc 文書 @returns 完了 */
 async function open(page:import('@playwright/test').Page,doc:import('../../../../src/models/map.ts').MapDocument):Promise<void>{await page.locator('#file').setInputFiles({name:'structure.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);}
 /** OSの別名保存で検証文書を取得する。@param なし @returns 保存済み文書 */
 async function saved():Promise<import('../../../../src/models/map.ts').MapDocument>{await application.evaluate(approveSave,path);const doc=await savedNativeDocument(application,path,'save-as');delete doc.viewport;return doc;}
 try{const page=await application.firstWindow();
 await open(page,structureDocument());await registerBuilding(page);const registered=await saved();expect(registered.facilities[0].floorplan!.buildings![0].name).toBe('本館');
 /** 建物名の表示状態を取得する。@param なし @returns チェック状態 */
 async function checked(): Promise<boolean> { return application.evaluate(buildingMenuState); }
 await expect.poll(checked).toBe(true);
 await application.evaluate(invokeMenu,'building-names');
 await expect.poll(checked).toBe(false);
 await expect(page.locator('#selection-info')).not.toContainText('建物：');
 await application.evaluate(invokeMenu,'building-names');
 await expect.poll(checked).toBe(true);
 const initialLabel=registered.facilities[0].floorplan!.buildings![0].label;await page.keyboard.down('Meta');await drag(page,[initialLabel.x,initialLabel.y],[initialLabel.x+4,initialLabel.y+4]);await page.keyboard.up('Meta');const named=await saved();expect(named.facilities[0].floorplan!.buildings![0].label.x).toBeCloseTo(initialLabel.x+4);expect(named.facilities[0].floorplan!.buildings![0].needsReview).toBe(false);
 await page.getByRole('button',{name:'石敷き',exact:true}).click();await expect.poll(checked).toBe(false);await click(page,26,10);
 await application.evaluate(invokeMenu,'building-names');
 await expect.poll(checked).toBe(true);
 await expect.poll(/** 起動直後のWorkerが完了したら選択できる。@param なし @returns 右ペインの状態 */ async () => {
   await click(page,10,10);
   return page.getByRole('button',{name:'建物を移動',exact:true}).isVisible();
 }).toBe(true);
 const auto=(await saved()).facilities[0].floorplan!;
 expect(auto.buildings![0].needsReview).toBe(false);
 expect(auto.floors['26,10']).toBe('stone');
 await replayNativeHistory(application,page,'undo');
 expect((await saved()).facilities[0].floorplan!.floors['26,10']).toBe('wood');
 await replayNativeHistory(application,page,'redo');
 const restored=(await saved()).facilities[0].floorplan!;
 expect(restored.floors['26,10']).toBe('stone');
 expect(restored.buildings![0].needsReview).toBe(false);
 await page.getByRole('button',{name:'板張り',exact:true}).click();
 await drag(page,[32,10],[60,10]);
 expect((await saved()).facilities[0].floorplan!.buildings![0].needsReview).toBe(true);
 await selectStructureMode(application,page);await click(page,10,10);await expect(page.getByRole('button',{name:'建物を削除'})).toHaveCount(0);await page.keyboard.press('Delete');await expect(page.getByRole('dialog')).toBeHidden();expect((await saved()).facilities[0].floorplan!.buildings).toHaveLength(1);
 await click(page,10,10);const dialog=page.getByRole('dialog');await page.getByRole('button',{name:'範囲を確認',exact:true}).click();await expect(dialog).toBeHidden();await expect(page.locator('#selection-info')).toContainText('現在の階：1階');await page.getByRole('button',{name:'範囲を更新',exact:true}).click();const confirmed=await saved();expect(confirmed.facilities[0].floorplan!.buildings![0].needsReview).toBe(false);
 await page.screenshot({path:pngPath('building-overlay.png')});await application.evaluate(approveOpen,path);await waitForNativeMenu(application,'open');await application.evaluate(invokeMenu,'open');await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await selectFacility(page,confirmed.facilities[0],confirmed.division);await enterFloorplan(page);await focusPage(application,page);expect((await saved()).facilities[0].floorplan!.buildings).toEqual(confirmed.facilities[0].floorplan!.buildings);
 }finally{await application.evaluate(quitApp);await application.close();}
}

test('製品版で建物登録・名称位置調整・自動更新・履歴・別構造の取り込み確認と保存',nativeBuildingReviewWorkflow);

/** OSメニューで建物名を表示し既存の建物操作を検証する。@param なし @returns 完了 */
async function nativeBuildingNameSelection():Promise<void>{
 const {structureDocument}=await import('../../../helpers/structure.ts'),{canvasPoint}=await import('../../../helpers/canvas.ts');
 const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env}),path=join(await mkdtemp(join(tmpdir(),'storymap-building-')),'building.smepkg');
/** 分割座標をクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function click(page:Page,x:number,y:number):Promise<void>{await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:x/4,y:y/4})});}
/** 選択構造をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page:Page,a:[number,number],b:[number,number]):Promise<void>{const box=(await page.locator('#map-canvas').boundingBox())!,start=await canvasPoint(page,{x:a[0]/4,y:a[1]/4}),end=await canvasPoint(page,{x:b[0]/4,y:b[1]/4});await page.mouse.move(box.x+start.x,box.y+start.y);await page.mouse.down();await page.mouse.move(box.x+end.x,box.y+end.y,{steps:5});await page.mouse.up();}
/** 1階で建物名を登録する。@param page 画面 @param x 基準位置の分割列 @param y 基準位置の分割行 @param name 建物名 @returns 完了 */
async function registerBuilding(page:Page,x=10,y=10,name='本館'):Promise<void>{await selectStructureMode(application,page);await click(page,x,y);const dialog=page.getByRole('dialog');await expect(dialog.getByRole('heading')).toHaveText('建物を登録');await dialog.getByRole('textbox',{name:'建物名',exact:true}).fill(name);await dialog.getByRole('button',{name:'確定',exact:true}).click();}

 /** 文書を読み込み間取りを開く。@param page 画面 @param doc 文書 @returns 完了 */
 async function open(page:import('@playwright/test').Page,doc:import('../../../../src/models/map.ts').MapDocument):Promise<void>{await page.locator('#file').setInputFiles({name:'structure.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);}
 /** OSの別名保存で検証文書を取得する。@param なし @returns 保存済み文書 */
 async function saved():Promise<import('../../../../src/models/map.ts').MapDocument>{await application.evaluate(approveSave,path);const doc=await savedNativeDocument(application,path,'save-as');delete doc.viewport;return doc;}
 try{const page=await application.firstWindow();
 await open(page,structureDocument());await registerBuilding(page);const registered=await saved(),building=registered.facilities[0].floorplan!.buildings![0];expect(building.fontSize).toBe(16);expect(building.label).toEqual({x:20,y:20});expect(building.anchor).toEqual({x:10,y:10});
 await page.locator('#plan-tools [data-plan-tool=select]').click();await waitForNativeMenu(application,'building-names');await application.evaluate(invokeMenu,'building-names');await click(page,building.label.x,building.label.y);await expect(page.locator('#selection-info')).toContainText('建物：本館');
 await page.getByRole('button',{name:'表示を設定',exact:true}).click();const dialog=page.getByRole('dialog');await dialog.getByRole('textbox',{name:'名称',exact:true}).fill('新本館');await dialog.getByRole('textbox',{name:'補足',exact:true}).fill('建物の補足');await dialog.getByRole('button',{name:'確定',exact:true}).click();await expect(page.locator('#selection-info')).toContainText('新本館');
 await page.getByRole('button',{name:'表示を設定',exact:true}).click();await dialog.getByRole('spinbutton',{name:'フォントサイズ（4〜72）',exact:true}).fill('24');await dialog.getByRole('button',{name:'確定',exact:true}).click();
 await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:building.label.x/4,y:building.label.y/4}),button:'right'});const menu=page.locator('#context');await expect(menu.getByRole('button',{name:'表示を設定',exact:true})).toBeVisible();await expect(menu.getByRole('button',{name:/ブラシ|名称範囲を編集/})).toHaveCount(0);await expect(page.locator('#selection-info')).toContainText('建物：新本館（建物の補足）');
 await page.keyboard.press('Escape');await click(page,building.label.x,building.label.y);await page.keyboard.press('Delete');await dialog.getByRole('button',{name:'キャンセル',exact:true}).click();const savedDoc=await saved(),current=savedDoc.facilities[0].floorplan!;expect(current.buildings![0].name).toBe('新本館');expect(current.buildings![0].fontSize).toBe(24);expect(current.buildings![0].needsReview).toBe(false);expect(current.floors).toEqual(registered.facilities[0].floorplan!.floors);expect(current.rooms).toEqual(registered.facilities[0].floorplan!.rooms);expect(current.objects).toEqual(registered.facilities[0].floorplan!.objects);
 await waitForNativeMenu(application,'building-names');
 await page.keyboard.down('Meta');await drag(page,[20,20],[24,24]);await page.keyboard.up('Meta');await page.getByRole('button',{name:'名称を中央に戻す',exact:true}).click();expect((await saved()).facilities[0].floorplan!.buildings![0].label).toEqual({x:20,y:20});
 }finally{await application.evaluate(quitApp);await application.close();}
}

test('製品版の建物名は16で中央配置・名称編集・専用右クリック・誤削除防止',nativeBuildingNameSelection);

test('製品版で建具確認の取消は元ファイルを保ち、修正後に別名保存と上書き保存を再開する',
  /** OSメニューから保存を開始して修正・再読込を確認する。@param なし @returns 完了 */
  async () => {
    const env: Record<string,string> = {};
    for (const [name,value] of Object.entries(process.env)) if (name !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[name] = value;
    const app = await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
    try {
      const folder = await mkdtemp(join(tmpdir(),'storymap-fixture-height-'));
      const original = join(folder,'original.smepkg'), copy = join(folder,'copy.smepkg');
      const doc = fixtureReviewDocument(), bytes = await encodeFixture(JSON.stringify(doc));
      await writeFile(original,bytes);
      const page = await app.firstWindow();
      await focusPage(app,page);
      await app.evaluate(approveOpen,original);
      await waitForNativeMenu(app,'open');
      await app.evaluate(invokeMenu,'open');
      await expect(page.locator('#status')).toContainText('読み込みました');
      await enterRegionFromWorld(page);
      await selectFacility(page,doc.facilities[0],doc.division);
      await enterFloorplan(page);
      await page.getByRole('button',{name:'板張り',exact:true}).click();
      await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:44.5/4,y:16.5/4})});
      const dialog = page.getByRole('dialog'), panel = page.getByRole('region',{name:'建具確認モード'});
      await waitForNativeMenu(app,'save');
      await app.evaluate(invokeMenu,'save');
      await dialog.getByRole('button',{name:'確認する'}).click();
      const rail = page.locator('.extension-panel-rail [data-panel=fixture-presets]');
      const presets = page.getByRole('dialog',{name:'建具設定',exact:true});
      await rail.click();
      await expect(presets.getByRole('button',{name:'標準的な格子窓'})).toBeVisible();
      await presets.getByRole('button',{name:'追加する'}).click();
      await presets.getByRole('textbox',{name:'プリセット名'}).fill('低い窓');
      await presets.getByRole('button',{name:'確定',exact:true}).click();
      await expect(presets.getByRole('button',{name:'低い窓',exact:true})).toBeVisible();
      await panel.getByRole('button',{name:'建具を取り除く'}).click();
      await panel.getByRole('button',{name:'キャンセル'}).click();
      await waitForNativeMenu(app,'save-as');
      await replayNativeHistory(app,page,'undo');
      await expect(page.locator('#plan-tools')).toBeVisible();
      await presets.getByRole('tab',{name:'窓'}).click();
      await expect(presets.getByRole('button',{name:'低い窓',exact:true})).toHaveCount(0);
      await replayNativeHistory(app,page,'redo');
      await presets.getByRole('tab',{name:'窓'}).click();
      await expect(presets.getByRole('button',{name:'低い窓',exact:true})).toBeVisible();
      await rail.click();
      await expect(presets).toBeHidden();
      expect((await readFile(original)).equals(bytes)).toBe(true);
      await app.evaluate(approveSave,copy);
      const writing = savedNativeDocument(app,copy,'save-as');
      await dialog.getByRole('button',{name:'確認する'}).click();
      await panel.getByRole('button',{name:'建具を設定'}).click();
      await dialog.getByRole('button',{name:'低い窓',exact:true}).click();
      await dialog.getByRole('button',{name:'プリセットを適用'}).click();
      await dialog.getByRole('button',{name:'確定',exact:true}).click();
      await panel.getByRole('button',{name:'再確認'}).click();
      const first = (await writing).facilities[0].floorplan!;
      expect(first.fixtures.at(-1)!.configuration).toMatchObject({sillHeightCm:80,openingHeightCm:60,treatment:'opening'});
      await replayNativeHistory(app,page,'undo');
      await app.evaluate(rejectSaveDialog);
      const overwriting = savedNativeDocument(app,copy);
      await dialog.getByRole('button',{name:'対象の建具をすべて取り除く'}).click();
      await dialog.getByRole('button',{name:'取り除く',exact:true}).click();
      const second = (await overwriting).facilities[0].floorplan!;
      expect(second.fixtures).toEqual(first.fixtures.slice(0,1));
      expect(second.walls).toEqual(first.walls);
      expect((await readFile(original)).equals(bytes)).toBe(true);
      await app.evaluate(approveOpen,copy);
      await waitForNativeMenu(app,'open');
      await app.evaluate(invokeMenu,'open');
      await expect(page.locator('#status')).toContainText('読み込みました');
      await enterRegionFromWorld(page);
      await selectFacility(page,doc.facilities[0],doc.division);
      await enterFloorplan(page);
      await expect(page.locator('#plan-tools')).toBeVisible();
    } finally { await app.evaluate(quitApp); await app.close(); }
  });

for (const entry of ['OSメニュー','パレット']) {
  test('製品版で階段を付け替えた直後に'+entry+'から既存棟を最初のクリックで選べる',
    /** 建物選択・保存を挟まず再接続し、階をまたぐ所属を検証する。@param なし @returns 完了 */
    async () => {
      const doc = structureDocument(), root = doc.facilities[0].floorplan!, anchor = {x:10,y:10};
      root.buildings = [{id:'main',name:'本館',subtitle:'',anchor,label:{x:20,y:20},fontSize:16,
        selection:selectStructure(root,1,anchor)!,needsReview:false}];
      const env: Record<string,string> = {STORYMAP_SETTINGS_DIR:test.info().outputPath('settings')};
      for (const [key,value] of Object.entries(process.env)) if (!(key in env) && key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
      const app = await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
      try {
        const page = await app.firstWindow();
        await focusPage(app,page);
        await page.locator('#file').setInputFiles({name:'reconnect.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
        await expect(page.locator('#status')).toContainText('読み込みました');
        await enterRegionFromWorld(page);
        await selectFacility(page,doc.facilities[0],doc.division);
        await enterFloorplan(page);
        await clickCell(page,13,13);
        await page.getByRole('button',{name:'階段を削除',exact:true}).click();
        const dialog = page.getByRole('dialog');
        await expect(dialog).toContainText('3階');
        await dialog.getByRole('button',{name:'接続を撤去'}).click();
        await page.getByRole('button',{name:'階段',exact:true}).click();
        await page.getByRole('button',{name:'上層へ',exact:true}).click();
        await dragCell(page,[12,18],[24,18]);
        await page.getByRole('button',{name:'設置を確定',exact:true}).click();
        await switchFloor(page,'2階');
        await page.evaluate(/** Worker応答後の最初の描画を待つ。@param なし @returns なし */ () => {
          const send = Worker.prototype.postMessage;
          Worker.prototype.postMessage = /** 建物探索の完了だけを検出する。@param value 要求 @param args 転送指定 @returns なし */
            function(this:Worker,value:unknown,...args:unknown[]) {
              if (value && typeof value === 'object' && 'origins' in value) {
                this.addEventListener('message', /** 描画を予約する。@param なし @returns なし */ () => {
                  requestAnimationFrame(/** 応答を記録する。@param なし @returns なし */ () => { document.body.dataset.rangeReady = 'true'; });
                },{once:true});
              }
              Reflect.apply(send,this,[value,...args]);
            };
        });
        if (entry === 'OSメニュー') {
          await focusPage(app,page);
          await waitForNativeMenu(app,'building-names');
          await app.evaluate(invokeMenu,'building-names');
        } else await selectStructureMode(app,page);
        await expect(page.locator('body')).toHaveAttribute('data-range-ready','true');
        await clickCell(page,26,10);
        await expect(dialog).toBeHidden();
        await expect(page.locator('#selection-info')).toContainText('本館');
        await expect(page.getByRole('button',{name:'建物を移動',exact:true})).toBeEnabled();
        await expect(page.getByRole('button',{name:'範囲を確認',exact:true})).toHaveCount(0);
        const path = join(await mkdtemp(join(tmpdir(),'storymap-reconnect-')),'reconnected.smepkg');
        await app.evaluate(approveSave,path);
        const saved = (await savedNativeDocument(app,path,'save-as')).facilities[0].floorplan!;
        const connection = saved.connections!.find(/** 1階から2階への階段を取る。@param item 接続 @returns 新設階段か */ item => item.sourceLevel===1 && item.target===2)!;
        expect(connection.origin).not.toEqual(root.connections![0].origin);
        expect(saved.buildings).toHaveLength(1);
        const building = saved.buildings![0];
        expect(building.needsReview).toBe(false);
        expect(building.selection.connections).toContain(connection.id);
        expect(building.selection.connections).not.toContain('up');
        expect(building.selection.levels[3].floors.length).toBeGreaterThan(0);
      } finally { await app.evaluate(quitApp); await app.close(); }
    });
}
