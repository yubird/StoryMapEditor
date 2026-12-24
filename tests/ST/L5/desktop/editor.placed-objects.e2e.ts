/**
 * @file 製品版で家具や柱を配置するときに貼り付け位置と家具名の候補が編集状態に従うことを確認する。
 * @see [家具・景観・駅と光源](../../../../docs/specs/L5/editor.placed-objects.md)
 * @see [間取りの柱](../../../../docs/specs/L5/editor.pillars.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { approveSave, focusPage, waitForNativeMenu, invokeMenu, savedNativeDocument, quitApp } from '../../../helpers/desktop-editor.ts';

/** 出力版でも家具のガイドと保存された配置位置を一致させる。@param なし @returns 完了 */
async function nativeObjectPasteGuide():Promise<void>{
 const {makeObject}=await import('../../../../src/features/placed-assets/objects.ts'),{rectangle,position,point}=await import('../../../../src/utils/grid.ts'),{canvasPoint}=await import('../../../helpers/canvas.ts');
 const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env}),directory=await mkdtemp(join(tmpdir(),'storymap-paste-guide-')),path=join(directory,'paste.smepkg');
 try{const page=await application.firstWindow(),doc=createDocument(32,32),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:63,y:63});for(const at of plan.site)plan.floors[at]='wood';const source=makeObject('furniture',2,2,4);source.name='机';plan.objects=[source];plan.pillars=[{id:'native-pillar',origin:point(40.5,40.5,4),width:1.5,height:2.5}];
  await page.locator('#file').setInputFiles({name:'paste-guide.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);await selectFacility(page,facility,doc.division);await enterFloorplan(page);const canvas=page.locator('#map-canvas');await canvas.click({position:await canvasPoint(page,{x:2.5,y:2.5})});await page.keyboard.press('Meta+c');await expect(page.locator('#status')).toContainText('コピーしました');await page.keyboard.press('Meta+v');
 await expect(page.locator('#status')).toHaveText('貼り付け先を選択中');
 const at=await canvasPoint(page,{x:4.5,y:4.5}),box=(await canvas.boundingBox())!;await page.mouse.move(box.x+at.x,box.y+at.y);const guide=page.locator('#paste-guide-status');await expect(guide).toBeVisible();await expect(guide).toHaveAttribute('data-valid','true');await expect(guide).toHaveAttribute('data-origin','18,18');await page.screenshot({path:pngPath('native-paste-guide.png')});await canvas.click({position:at});await expect(guide).toBeHidden();await application.evaluate(approveSave,path);await page.getByRole('button',{name:'保存',exact:true}).click();await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');const result=JSON.parse((await decodeFixture(await readFile(path))).toString()).facilities[0].floorplan;expect(result.objects).toHaveLength(2);expect(position(result.objects[1].origin,4)).toEqual({x:18,y:18});
  await expect(page.locator('#loading-dialog')).toBeHidden();await focusPage(application,page);await canvas.click({position:await canvasPoint(page,{x:10.25,y:10.375})});await waitForNativeMenu(application,'copy');await application.evaluate(invokeMenu,'copy');await expect(page.locator('#status')).toContainText('コピーしました');await waitForNativeMenu(application,'paste');await application.evaluate(invokeMenu,'paste');const pillarAt=await canvasPoint(page,{x:8.125,y:10.125});await page.mouse.move(box.x+pillarAt.x,box.y+pillarAt.y);await expect(guide).toHaveAttribute('data-origin','32.5,40.5');await expect(guide).toHaveAttribute('data-valid','true');await canvas.click({position:pillarAt});const copied=(await savedNativeDocument(application,path)).facilities[0].floorplan!.pillars!;expect(copied).toHaveLength(2);expect(copied[1]).toMatchObject({origin:point(32.5,40.5,4),width:1.5,height:2.5});expect(copied[1].id).not.toBe(copied[0].id);
 }finally{await application.evaluate(quitApp);await application.close();}
}

test('製品版で家具と柱をOSメニューからガイド位置へペーストして保存する',nativeObjectPasteGuide);

/** 製品版で未保存の家具名を次の名称欄から選択する。@param なし @returns 完了 */
async function nativeFurnitureSuggestions(): Promise<void> {
  const { rectangle } = await import('../../../../src/utils/grid.ts');
  const { canvasPoint } = await import('../../../helpers/canvas.ts');
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined && name !== 'ELECTRON_RUN_AS_NODE') env[name] = value;
  }
  const app = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await app.firstWindow();
    const doc = createDocument(32, 32), facility = addFacility(doc, 2, 2);
    const plan = createFloorplan(doc, facility, false);
    facility.floorplan = plan;
    plan.entrances = [];
    plan.site = rectangle({ x: 0, y: 0 }, { x: 63, y: 63 });
    for (const cell of plan.site) plan.floors[cell] = 'wood';
    await page.locator('#file').setInputFiles({ name: 'names.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) });
    await enterRegionFromWorld(page);
    await selectFacility(page, facility, doc.division);
    await enterFloorplan(page);
    const furniture = page.getByRole('button', { name: '家具', exact: true });
    const dialog = page.getByRole('dialog'), input = dialog.getByLabel('名称', { exact: true });
    for (const x of [3, 5]) {
      await furniture.click();
      await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x, y: 3 }) });
      if (x === 3) await input.fill('製図机');
      else {
        await input.fill('製図');
        await input.press('ArrowDown');
        await input.press('Enter');
        await expect(input).toHaveValue('製図机', { timeout: 1500 });
      }
      await dialog.getByRole('button', { name: '確定', exact: true }).click();
    }
  } finally {
    await app.evaluate(quitApp);
    await app.close();
  }
}
test('製品版で未保存の家具名を次の配置で選ぶ', nativeFurnitureSuggestions);
