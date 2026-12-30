/**
 * @file 名称や行き先の文字表示で既存設定を保ち、未設定時に初期値を適用することを確認する。
 * @see [文字表示と行き先の設定](../../../docs/specs/L5/editor.text-settings.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_FONT_SIZE } from '../../../src/features/labels/defaults.ts';
import { rangeAppearanceFields, rangeAppearanceValues } from '../../../src/features/labels/appearance.ts';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { makeObject } from '../../../src/features/placed-assets/objects.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';
import { point } from '../../../src/utils/grid.ts';
/** 新規の既定値と、旧範囲の既存表示を独立して扱う。@param なし @returns なし */
function defaults(): void {
  const doc = createDocument(); assert.equal(DEFAULT_FONT_SIZE.map,20); assert.equal(DEFAULT_FONT_SIZE.floorplan,16);
  assert.equal(addFacility(doc,2,2).fontSize,20); assert.equal(makeObject('furniture',2,2,4).fontSize,16);
  const fresh=rangeAppearanceFields(undefined,doc,'map'), old=rangeAppearanceFields({},doc,'map');
  assert.equal(fresh.find(show)?.value,'true');assert.equal(fresh.find(alpha)?.value,'false');assert.equal(old.find(show)?.value,'false');assert.equal(old.find(alpha)?.value,'true');
  assert.equal(rangeAppearanceValues({subtitle:' 神通具 ',paletteId:'standard',showRange:'true',translucent:'false'},doc,'map').subtitle,'神通具');
  /** 範囲表示欄を探す。@param field 入力欄 @returns 一致するか */
  function show(field:{id:string}):boolean{return field.id==='showRange';}
  /** 半透明欄を探す。@param field 入力欄 @returns 一致するか */
  function alpha(field:{id:string}):boolean{return field.id==='translucent';}
}
/** 補足と行き先表示設定を両モードで往復し、旧データも読み込む。@param なし @returns なし */
function persistence():void{
  const doc=createDocument(),facility=addFacility(doc,2,2),label={id:'range',name:'信濃屋',subtitle:'神通具',cells:['4,4' as const],label:point(4.5,4.5,4),fontSize:20,showRange:true,translucent:false};doc.labels=[label];facility.subtitle='神通具';facility.floorplan=createFloorplan(doc,facility,false);facility.floorplan.labels=[{...label,id:'plan-range'}];
  doc.paint['0,0']='street';doc.directions=[{id:'direction',name:'板倉宿へ',position:point(.5,.5,4),warning:false,showLabel:true,fontSize:20,labelSide:'left',writing:'vertical'}];
  const restored=parseMapModel(JSON.stringify(doc));assert.deepEqual(restored,doc);
  delete doc.labels[0].subtitle;delete doc.directions[0].fontSize;delete doc.directions[0].showLabel;delete doc.directions[0].labelSide;assert.deepEqual(parseMapModel(JSON.stringify(doc)),doc);
  for(const invalid of [{showLabel:'yes'},{fontSize:7},{fontSize:20.5},{labelSide:'center'},{writing:'diagonal'}]){const bad=structuredClone(doc);Object.assign(bad.directions[0],invalid);assert.throws(parseBad);/** 不正な設定を読む。@param なし @returns 文書 */function parseBad(){return parseMapModel(JSON.stringify(bad));}}
  const badFacility=structuredClone(doc);Object.assign(badFacility.facilities[0],{subtitle:12});assert.throws(parseBadFacility);/** 不正な施設補足を読む。@param なし @returns 文書 */function parseBadFacility(){return parseMapModel(JSON.stringify(badFacility));}
  const bad=structuredClone(doc);Object.assign(bad.labels[0],{subtitle:12});assert.throws(parseBadSubtitle);/** 不正な補足を読む。@param なし @returns 文書 */function parseBadSubtitle(){return parseMapModel(JSON.stringify(bad));}
}
test('新規文字サイズ（マップ20・間取り16）・範囲初期表示と既存設定の維持',defaults);
test('行き先ラベルと両モードの名称補足の保存互換・検証',persistence);
