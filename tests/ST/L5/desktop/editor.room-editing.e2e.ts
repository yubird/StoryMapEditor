/**
 * @file 製品版で複数の空間からなる部屋を編集し、内部の壁や建具ごと複製できることを確認する。
 * @see [間取りの範囲編集](../../../../docs/specs/L5/editor.range-editing.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { encodeFixture, makeTestFixture as makeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { approveSave, replayNativeHistory, savedNativeDocument, quitApp, resetNativeView } from '../../../helpers/desktop-editor.ts';

/** 押入れを含む部屋の選択・構成変更・補足・コピーを製品版で検証する。@param なし @returns 完了 */
async function nativeCompositeRoom():Promise<void>{
  const {point,position}=await import('../../../../src/utils/grid.ts'),{roomLabelPosition}=await import('../../../../src/features/floorplan/room-label.ts');
  const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  const directory=await mkdtemp(join(tmpdir(),'storymap-composite-')),path=join(directory,'composite.smepkg');
  try{
    const page=await application.firstWindow(),doc=createDocument(32,32),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,true);facility.floorplan=plan;plan.entrances=[];
    plan.walls=[
      {id:'top',kind:'wall',start:point(4,4,4),end:point(16,4,4)},
      {id:'right',kind:'wall',start:point(16,4,4),end:point(16,16,4)},
      {id:'bottom',kind:'wall',start:point(16,16,4),end:point(4,16,4)},
      {id:'left',kind:'wall',start:point(4,16,4),end:point(4,4,4)},
      {id:'closet',kind:'wall',start:point(4,8,4),end:point(16,8,4)},
    ];plan.fixtures=[makeFixture(plan.walls[4],4,'door',2,4)];
    for(let y=4;y<16;y++)for(let x=4;x<16;x++)plan.floors[`${x},${y}`]=y<8?'wood':'tatami';
    await page.locator('#file').setInputFiles({name:'composite.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await enterRegionFromWorld(page);
    await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);await page.locator('#map-canvas').click({position:{x:112,y:112}});await page.getByRole('button',{name:'間取りを編集',exact:true}).click();
    await expect(page.locator('#plan-tools')).toBeVisible();await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);await application.evaluate(approveSave,path);
    /** 分割セルの中心をクリックする。@param x 横 @param y 縦 @param shift 空間の追加除外 @returns 完了 */
    async function click(x:number,y:number,shift=false):Promise<void>{await page.locator('#map-canvas').click({position:{x:32+(x+.5)*8,y:32+(y+.5)*8},modifiers:shift?['Shift']:[]});}
    /** ネイティブ保存を読み取る。@param なし @returns 文書 */
    async function saved():Promise<typeof doc>{return savedNativeDocument(application,path);}
    await page.locator('#plan-tools').getByRole('button',{name:'部屋',exact:true}).click();await click(6,10);
    await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.locator('#selection-details')).toContainText('6㎡');expect((await saved()).facilities[0].floorplan!.rooms).toHaveLength(0);
    // 保存で未確定の範囲選択を終了するため、構成操作の基点を選び直す。
    await click(6,10);await expect(page.locator('#selection-details')).toContainText('6㎡');
    await click(6,6,true);await expect(page.locator('#selection-details')).toContainText('9㎡');
    await click(6,6,true);await expect(page.locator('#selection-details')).toContainText('6㎡');
    await click(6,6,true);await page.getByRole('button',{name:'部屋として登録',exact:true}).click();
    await expect(page.getByRole('textbox',{name:'補足',exact:true})).not.toHaveAttribute('required','');
    await page.getByRole('textbox',{name:'部屋名',exact:true}).fill('寝室');await page.getByRole('textbox',{name:'補足',exact:true}).fill('押入れ付き');
    await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();
    let current=await saved(),room=current.facilities[0].floorplan!.rooms[0];expect(room.cells).toHaveLength(144);expect(room.subtitle).toBe('押入れ付き');await expect(page.locator('#selection-info')).toContainText('押入れ付き');
    await page.getByRole('button',{name:'表示を設定',exact:true}).click();await page.getByRole('dialog').locator('input[name=size]').fill('36');await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();
    room=(await saved()).facilities[0].floorplan!.rooms[0];expect(room.fontSize).toBe(36);
    const originalCells=[...room.cells],textAnchor=roomLabelPosition(room,4),textBox=(await page.locator('#map-canvas').boundingBox())!;
    await page.keyboard.down('Meta');await page.mouse.move(textBox.x+32+textAnchor.x*8,textBox.y+32+textAnchor.y*8);await page.mouse.down();await page.mouse.move(textBox.x+32+(textAnchor.x+1.5)*8,textBox.y+32+(textAnchor.y+1)*8,{steps:5});await page.mouse.up();await page.keyboard.up('Meta');
    room=(await saved()).facilities[0].floorplan!.rooms[0];expect(room.cells).toEqual(originalCells);expect(position(room.label!,4)).toEqual({x:textAnchor.x+1.5,y:textAnchor.y+1});
    await replayNativeHistory(application,page,'undo');expect(position((await saved()).facilities[0].floorplan!.rooms[0].label!,4)).toEqual(textAnchor);
    await replayNativeHistory(application,page,'redo');room=(await saved()).facilities[0].floorplan!.rooms[0];expect(room.label).toBeDefined();
    const adjusted=position(room.label!,4);await page.locator('#map-canvas').click({position:{x:32+adjusted.x*8,y:32+adjusted.y*8}});
    await page.screenshot({path:pngPath('native-composite-room.png')});
    await page.locator('#selection-actions').getByRole('button',{name:'部屋を設定',exact:true}).click();await click(6,6,true);
    await page.getByRole('button',{name:'部屋の範囲選択を取消',exact:true}).click();expect((await saved()).facilities[0].floorplan!.rooms[0].cells).toHaveLength(144);
    await page.locator('#selection-actions').getByRole('button',{name:'部屋を設定',exact:true}).click();await click(6,6,true);await page.getByRole('button',{name:'部屋の構成を確定',exact:true}).click();
    await expect(page.getByRole('textbox',{name:'補足',exact:true})).toHaveValue('押入れ付き');await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();expect((await saved()).facilities[0].floorplan!.rooms[0].cells).toHaveLength(96);
    await replayNativeHistory(application,page,'undo');room=(await saved()).facilities[0].floorplan!.rooms[0];expect(room.cells).toHaveLength(144);
    // 主名称の下にある補足文字でも部屋を選べる。
    const anchor=position(room.label!,4);
    await page.locator('#map-canvas').click({position:{x:32+anchor.x*8,y:32+anchor.y*8+36}});await expect(page.locator('#selection-actions').getByRole('button',{name:'部屋を設定',exact:true})).toBeVisible();
    await page.keyboard.down('Meta');await page.keyboard.down('Shift');const box=(await page.locator('#map-canvas').boundingBox())!;
    await page.mouse.move(box.x+32+6.5*8,box.y+32+10.5*8);await page.mouse.down();await page.mouse.move(box.x+32+6.5*8,box.y+32+26.5*8,{steps:8});await page.mouse.up();await page.keyboard.up('Shift');await page.keyboard.up('Meta');
    await selectChoice(page.getByRole('dialog').getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), 'コピー');await page.getByRole('button',{name:'配置を確定',exact:true}).click();
    current=await saved();expect(current.facilities[0].floorplan!.rooms).toHaveLength(2);expect(current.facilities[0].floorplan!.rooms[1].cells).toHaveLength(144);expect(current.facilities[0].floorplan!.rooms[1].subtitle).toBe('押入れ付き');expect(current.facilities[0].floorplan!.rooms[1].fontSize).toBe(36);expect(position(current.facilities[0].floorplan!.rooms[1].label!,4)).toEqual({x:anchor.x,y:anchor.y+16});expect(current.facilities[0].floorplan!.fixtures).toHaveLength(2);
    await page.locator('#file').setInputFiles({name:'composite-saved.smepkg',mimeType:'application/x-smepkg',buffer:await readFile(path)});await expect(page.locator('#status')).toContainText('読み込みました');
  }finally{await application.evaluate(quitApp);await application.close();}
}

test('部屋の複数空間選択・構成変更・補足・内部壁と建具を含むコピー',nativeCompositeRoom);
