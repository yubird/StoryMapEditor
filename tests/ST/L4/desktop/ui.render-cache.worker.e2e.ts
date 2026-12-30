/**
 * @file 製品版で地域と間取りを順に開き、両方でWorkerが描画用の画像を生成することを確認する。
 * @see [描画キャッシュ・共通寸法](../../../../docs/specs/L4/ui.render-cache.md)
 */
import { selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { focusPage, buildingMenuState, quitApp, installRasterCounter, nativeRasterCount } from '../../../helpers/desktop-editor.ts';

/** コピー操作を経ず、製品版の両モードでWorker生成を検証する。@param なし @returns 完了 */
async function nativeRasterWorkflow(): Promise<void> {
  const env: Record<string,string> = {}; for (const [name,value] of Object.entries(process.env)) if (name !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[name] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(), doc = createDocument(32,32), facility = addFacility(doc,2,2); doc.paint['0,0'] = 'water'; for(let x=0;x<=20;x++)doc.paint[`${x},4`]='street'; facility.floorplan = createFloorplan(doc, facility, false); facility.floorplan.paint['0,0'] = 'forest'; facility.floorplan.entrances = [];
    /** 画面から反映された表示メニューの状態を読む。@param なし @returns チェック状態 */
    async function readBuildingMenu():Promise<boolean>{return application.evaluate(buildingMenuState);}
    await focusPage(application, page);
    await expect.poll(readBuildingMenu).toBe(false);
    expect(await application.evaluate(/** 間取り以外では切り替え不可。@param electron OSメニュー @returns 有効か */ ({Menu}) => Menu.getApplicationMenu()?.getMenuItemById('building-names')?.enabled)).toBe(false);
    await page.evaluate(installRasterCounter); await page.locator('#file').setInputFiles({name:'native-worker.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))}); await expect(page.locator('#status')).toContainText('読み込みました'); await enterRegionFromWorld(page); await expect.poll(mapImages).toBeGreaterThan(0);
    await page.getByRole('button',{name:'ルート探索',exact:true}).click(); await page.locator('#map-canvas').click({position:{x:36,y:68}}); await page.locator('#map-canvas').click({position:{x:196,y:68}}); await page.keyboard.press('Enter');
    await expect(page.locator('#selection-info')).toContainText('行程 40m'); await page.getByRole('button',{name:'ルート探索を解除',exact:true}).click();
    await selectFacility(page, facility, doc.division); await enterFloorplan(page); await expect.poll(runImages).toBeGreaterThan(0);
    /** 地域画像の完成を読む。@param なし @returns 完成数 */
    async function mapImages():Promise<number>{return page.evaluate(nativeRasterCount);}
    /** 間取り画像の完成を読む。@param なし @returns 完成数 */
    async function runImages():Promise<number>{return page.evaluate(readRuns);}
  } finally { await application.evaluate(quitApp); await application.close(); }
}

/** 間取り画像の完成数を読む。@param なし @returns 完成数 */
function readRuns():number{return(window as Window & {nativeRasterRuns?:number}).nativeRasterRuns??0;}

test('製品版で地域・間取りのWorker画像生成',nativeRasterWorkflow);
