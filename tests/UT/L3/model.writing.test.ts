/**
 * @file 名称の書字方向を保存し、縦書きの表示範囲に合わせて文字を省略することを確認する。
 * @see [文字表示と行き先の設定](../../../docs/specs/L5/editor.text-settings.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';
import { drawLabel } from '../../../src/features/canvas/render.ts';
import { point } from '../../../src/utils/grid.ts';

/** 地域と間取りの各名称の文字方向を往復し不正値を拒否する。@param なし @returns なし */
function persistence(): void {
  const doc = createDocument(), facility = addFacility(doc, 2, 2); facility.writing = 'vertical';
  doc.labels.push({ id: 'label', name: '街道', writing: 'vertical', fontSize: 18, label: point(4, 4, 4), cells: ['4,4'] });
  const plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = [];
  plan.labels = structuredClone(doc.labels); plan.rooms.push({ id: 'room', name: '部屋', writing: 'vertical', cells: ['4,4'] });
  assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
  for (const target of [facility, doc.labels[0], plan.labels[0], plan.rooms[0]]) {
    const before = target.writing;
    Object.assign(target, { writing: 'invalid' }); assert.throws(read); target.writing = before;
  }
  /** 現在の文書を検証する。@param なし @returns なし */
  function read(): void { parseMapModel(JSON.stringify(doc)); }
}
test('名称の文字方向は地域・間取り・部屋で保存され、不正値を拒否', persistence);

/** 縦書きの省略と、横・縦書きの文字だけに丸い縁取りが適用されることを確認する。@param なし @returns なし */
function rendering(): void {
  const outlined: string[] = [];
  const calls: Array<{ text: string; x: number; y: number }> = [], ctx = { lineJoin: 'bevel', measureText, strokeText, fillText, save, restore, translate, rotate } as unknown as CanvasRenderingContext2D;
  /** 横書きの幅を測る。@param text 文字 @returns 幅 */
  function measureText(text: string): TextMetrics { return { width: Array.from(text).length * 18 } as TextMetrics; }
  /** 縁取りを描く時点の角の形を検証する。@param text 縁取る文字 @returns なし */
  function strokeText(text: string): void { assert.equal(ctx.lineJoin, 'round'); outlined.push(text); }
  /** 本文を記録する。@param text 文字 @param x 横 @param y 縦 @returns なし */
  function fillText(text: string, x: number, y: number): void { calls.push({ text, x, y }); }
  /** 描画状態を保存する。@param なし @returns なし */
  function save(): void {}
  /** 描画状態を復元する。@param なし @returns なし */
  function restore(): void {}
  /** 描画位置を受け取る。@param x 横 @param y 縦 @returns なし */
  function translate(x: number, y: number): void { void x; void y; }
  /** 回転を受け取る。@param angle 角度 @returns なし */
  function rotate(angle: number): void { void angle; }
  drawLabel(ctx, '西国街道', point(2, 8, 4), 18, { x: 0, y: 0, width: 4, height: 16 }, { division: 4 }, 32, 0, 0, 'vertical');
  assert.deepEqual(calls.map(character), ['西', '国', '街', '道']); calls.length = 0;
  drawLabel(ctx, '西国街道', point(2, 8, 4), 18, { x: 0, y: 0, width: 4, height: 5 }, { division: 4 }, 32, 0, 0, 'vertical');
  assert.deepEqual(calls.map(character), ['西', '…']);
  calls.length = 0;
  drawLabel(ctx, '水西', point(2, 8, 4), 16, { x: 0, y: 0, width: 16, height: 8 }, { division: 4 }, 32 * .777, 0, 0);
  assert.deepEqual(calls.map(character), ['水西']);
  assert.deepEqual(outlined, ['西', '国', '街', '道', '西', '…', '水西']);
  assert.equal(ctx.lineJoin, 'bevel');
  /** 記録から文字を取り出す。@param call 描画記録 @returns 文字 */
  function character(call: { text: string }): string { return call.text; }
}
test('縦書きは一文字ずつ描画し縦方向で省略する', rendering);
