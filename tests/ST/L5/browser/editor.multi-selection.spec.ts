/**
 * @file Shiftで選んだ複数の要素を一括編集し、一度に元へ戻せることを確認する。
 * @see [ブラシの塗りつぶしと名前付きパレット](../../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import { saved } from '../../../helpers/editor-workspace.ts';
import { selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { makeObject } from '../../../../src/features/placed-assets/objects.ts';
import { applyPalette } from '../../../../src/features/palette/palette.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { rectangle, point } from '../../../../src/utils/grid.ts';
import type { MapDocument, NameRange, Facility } from '../../../../src/models/map.ts';
import type { PlanObject } from '../../../../src/features/placed-assets/objects.ts';

/** 指定した分割セルをクリックする。@param page 画面 @param at セル位置 @param shift 追加選択か @returns 完了 */
async function clickCell(page: Page, at: [number, number], shift = false): Promise<void> { await page.locator('#map-canvas').click({ position: { x: 32 + (at[0] + .5) * 8, y: 32 + (at[1] + .5) * 8 }, modifiers: shift ? ['Shift'] : [] }); }
/** 選択後の文書から対象を取得する。@param doc 文書 @param floor 間取りか @returns 一括編集対象の候補 */
function targets(doc: MapDocument, floor: boolean): (NameRange | Facility | PlanObject)[] { return floor ? [...doc.facilities[0].floorplan!.objects, ...doc.facilities[0].floorplan!.labels ?? []] : [...doc.facilities, ...doc.labels]; }
/** 複数選択の種類別に、形状維持・一括文字色・解除・削除とUndoを確認する。@param fixture 画面 @returns 完了 */
async function multiple({ page }: { page: Page }): Promise<void> {
  for (const mode of ['map-labels', 'map-mixed', 'plan-labels', 'plan-mixed', 'plan-furniture'] as const) {
    const floor = mode.startsWith('plan'), mixed = mode.endsWith('mixed') || mode === 'plan-furniture', doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = []; plan.site = rectangle({ x: 0, y: 0 }, { x: 63, y: 63 });
    const a: NameRange = { id: 'a', name: '範囲A', cells: rectangle({ x: 16, y: 20 }, { x: 19, y: 23 }), label: point(18, 22, 4), fontSize: 18 }, b: NameRange = { id: 'b', name: '範囲B', cells: rectangle({ x: 32, y: 20 }, { x: 35, y: 23 }), label: point(34, 22, 4), fontSize: 14 };
    if (floor) plan.labels = [a, b]; else doc.labels = [a, b]; applyPalette(doc, floor ? 'floorplan' : 'map', a, 'standard'); applyPalette(doc, floor ? 'floorplan' : 'map', b, 'standard');
    const item = makeObject(mode === 'plan-furniture' ? 'furniture' : 'landscape', 4, 8, 4); if (mode === 'plan-furniture') for (const value of rectangle({ x: 16, y: 32 }, { x: 19, y: 35 })) plan.floors[value] = 'wood'; plan.objects.push(item); if(item.kind==='furniture')doc.objectNames.furniture=[item.name]; applyPalette(doc, 'floorplan', item, 'standard');
    doc.palettes[floor ? 'floorplan' : 'map'].push({ id: 'bulk', name: '一括色', color: '#123456' });
    const first: [number, number] = mixed ? floor ? [18, 34] : [10, 10] : [18, 22], second: [number, number] = [34, 22];
    const firstId = mixed ? floor ? item.id : facility.id : a.id, secondId = b.id;
    await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'multiple.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page);
    if (floor) { await selectFacility(page,facility,doc.division); await enterFloorplan(page); }
    await page.locator('#stage').evaluate(/** 原点へ戻す。@param stage 領域 @param margin 余白 @returns なし */ (stage, margin) => { stage.scrollLeft = margin; stage.scrollTop = margin; }, VIEW_MARGIN);
    await clickCell(page, first); await clickCell(page, second, true); await expect(page.locator('#selection-info')).toHaveText('2件を選択'); expect(await saved(page)).toEqual(doc);
    await expect(page.locator('#selection-actions').getByRole('button', { name: '表示を設定', exact: true })).toHaveCount(0); await expect(page.locator('#selection-actions').getByRole('button', { name: '表示を設定', exact: true })).toHaveCount(0); await expect(page.locator('#selection-actions').getByRole('button', { name: '名称範囲を編集', exact: true })).toHaveCount(0); await expect(page.locator('#selection-actions').getByRole('button', { name: '形状を変更', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: '文字サイズを統一', exact: true }).click(); await page.getByLabel(`フォントサイズ（${floor ? 4 : 8}〜72）`, { exact: true }).fill(floor ? '4' : '24'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await page.getByRole('button', { name: '色を選択', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '一括色', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    const colored = await saved(page); let checked = 0;
    for (const target of targets(colored, floor)) if (target.id === firstId || target.id === secondId) { expect(target.fontSize).toBe(floor ? 4 : 24); expect(target.paletteId).toBe('bulk'); checked++; }
    expect(checked).toBe(2);
    for (const original of targets(doc, floor)) for (const current of targets(colored, floor)) if (original.id === current.id) { expect(current.cells).toEqual(original.cells); expect(current.label).toEqual(original.label); expect(current.name).toBe(original.name); }
    await clickCell(page, second, true); await expect(page.locator('#selection-info')).not.toContainText('2件を選択'); await clickCell(page, second, true); await expect(page.locator('#selection-info')).toHaveText('2件を選択');
    await page.locator('#map-canvas').click({ position: { x: 32 + (first[0] + .5) * 8, y: 32 + (first[1] + .5) * 8 }, button: 'right' });
    await expect(page.locator('#context').getByRole('button', { name: '表示を設定', exact: true })).toHaveCount(0); await page.locator('#context').getByRole('button', { name: '選択した対象を削除', exact: true }).click();
    const deleted = await saved(page); if (mode === 'map-mixed') expect(deleted.facilities).toHaveLength(0); else for (const target of targets(deleted, floor)) { expect(target.id).not.toBe(firstId); expect(target.id).not.toBe(secondId); }
    await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(colored);
    await page.getByRole('button', { name: '戻す', exact: true }).click(); await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(doc);
  }
}
test('名称範囲・施設・景観のShift複数選択と一括文字サイズ・パレット・削除・Undo', multiple);

/** 色指定済みの駅と通常の駅を選択し、一括変更を色の対象だけに適用する。@param fixture 画面 @returns 完了 */
async function fixedStationColors({page}:{page:Page}):Promise<void>{
  for(const scope of ['map','floorplan'] as const){
    const floor=scope==='floorplan';
    const doc=createDocument(),facility=addFacility(doc,2,2);
    const source=floor?createDocument():doc;
    const a=addFacility(source,4,4,'station'),b=addFacility(source,7,4,'station');
    if(floor){
      const plan=createFloorplan(doc,facility,false);
      facility.floorplan=plan;
      plan.entrances=[];
      plan.site=rectangle({x:0,y:0},{x:63,y:63});
      plan.stations.push(a,b);
      plan.objects.push(makeObject('landscape',2,2,4));
    }
    doc.palettes[scope].push({id:'old',name:'旧指定',color:'#aa2255'},{id:'new',name:'一括色',color:'#1256ab'});
    applyPalette(doc,scope,a,'old');
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'stations.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
    await enterRegionFromWorld(page);
    if(floor){await selectFacility(page,facility,doc.division);await enterFloorplan(page);}
    await page.locator('#stage').evaluate(
      /** 原点へ戻す。@param stage 領域 @param margin 余白 @returns なし */
      (stage,margin)=>{stage.scrollLeft=margin;stage.scrollTop=margin;},VIEW_MARGIN);
    const canvas=page.locator('#map-canvas'),color=page.getByRole('button',{name:'色を選択',exact:true});
    await clickCell(page,[18,18]);
    await expect(page.locator('#selection-info')).toContainText('駅');
    await expect(color).toHaveCount(0);
    await canvas.hover({position:{x:176,y:176}});
    await expect(canvas).not.toHaveAttribute('title','旧指定');
    await expect.poll(
      /** 旧指定がある駅も標準の黄色で塗られる。@param なし @returns 黄色の画素数 */
      async()=>canvas.evaluate(
        /** 駅の内側の画素を読む。@param node 図面 @returns 黄色の画素数 */
        node=>{
          const surface=node as HTMLCanvasElement;
          const scale=surface.width/surface.clientWidth;
          const {data}=surface.getContext('2d')!.getImageData(162*scale,162*scale,28*scale,28*scale);
          let count=0;
          for(let i=0;i<data.length;i+=4)if(data[i]===255&&data[i+1]===192&&data[i+2]===0)count++;
          return count;
        })
    ).toBeGreaterThan(80);
    await clickCell(page,[30,18],true);
    await expect(page.locator('#selection-info')).toHaveText('2件を選択');
    await expect(color).toHaveCount(0);
    await canvas.click({position:{x:176,y:176},button:'right'});
    await expect(page.locator('#context')).toBeVisible();
    await expect(color).toHaveCount(0);
    await page.locator('#context').getByRole('button',{name:'文字サイズを統一'}).click();
    await page.getByLabel(`フォントサイズ（${floor?4:8}〜72）`,{exact:true}).fill('20');
    await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();
    await clickCell(page,[10,10],true);
    await expect(page.locator('#selection-info')).toHaveText('3件を選択');
    await color.click();
    await page.getByRole('dialog').getByRole('button',{name:'一括色',exact:true}).click();
    await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();
    const result=await saved(page);
    const stations=floor?result.facilities[0].floorplan!.stations:result.facilities.slice(1);
    expect(stations[0]).toMatchObject({paletteId:'old',fontSize:20});
    expect(stations[1].paletteId).toBeUndefined();
    expect(stations[1].fontSize).toBe(20);
    expect((floor?result.facilities[0].floorplan!.objects[0]:result.facilities[0]).paletteId).toBe('new');
  }
}
test('地域と間取りの駅は標準色を使い、混在選択では駅以外にだけ色を適用する',fixedStationColors);
