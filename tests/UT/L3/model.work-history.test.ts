/**
 * @file 作品履歴の分岐・容量制限・同期失敗に応じた編集内容の保持と、保存元や下書き画像の解放条件を確認する。
 * @see [作品の編集差分と履歴](../../../docs/specs/L3/model.work-history.md)
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { restore } from '../../../src/features/history/history.ts';
import { WorkHistory } from '../../../src/features/history/work-history.ts';
import { fitDraft, savedDrafts } from '../../../src/features/draft-images/model.ts';

test('作品履歴は位置をまたぎ、保存時点と分岐後の編集を区別する', /** 操作順、保存後の取消、Redoの分岐を確認する。@param なし @returns なし */ () => {
  const history = new WorkHistory(true);
  const world = { kind: 'world' } as const;
  const region = { kind: 'region', regionId: 'region' } as const;
  assert.equal(history.record(world, {}, { cell: 'water' }), true);
  assert.equal(history.record(region, { north: 'up' }, { north: 'right' }), true);
  assert.equal(history.editSequence,2);
  history.markSaved();
  assert.equal(history.editSequence,2);
  assert.deepEqual(history.peek('undo')?.position, region);
  history.move('undo');
  assert.equal(history.unsaved(), true);
  const worldEdit = history.peek('undo')!;
  assert.deepEqual(worldEdit.position, world);
  assert.deepEqual(restore({ cell: 'water' }, worldEdit.delta, 'before'), {});
  history.move('redo');
  assert.equal(history.editSequence,4);
  assert.equal(history.unsaved(), false);
  history.move('undo');
  assert.equal(history.record(region, { north: 'up' }, { north: 'left' }), true);
  assert.equal(history.peek('redo'), undefined);
  history.markOtherChange();
  assert.equal(history.editSequence,7);
  assert.equal(history.unsaved(), true);
});

test('履歴の上限を超えても残っている最古の時点を識別する', /** 件数制限と保存時点の境界を確認する。@param なし @returns なし */ () => {
  const history = new WorkHistory(true);
  for (let i = 0; i < 41; i++) {
    history.record({ kind: 'world' }, i, i + 1);
    if (i === 0) history.markSaved();
  }
  for (let i = 0; i < 40; i++) history.move('undo');
  assert.equal(history.peek('undo'), undefined);
  assert.equal(history.unsaved(), false);
});

test('最新世代を直列に同期し、書き込み失敗後に編集を保持して再試行する', /** 同時の同期要求と失敗からの復旧を確認する。@param なし @returns 完了 */ async () => {
  const snapshots: string[] = [];
  let fail = true;
  /** 履歴を保存する代わりに世代を記録する。@param content 履歴の内容 @returns 完了 */
  async function write(content: string): Promise<void> {
    if (fail) { fail = false; throw Object.assign(new Error('書き込み失敗'), { code: 'ENOSPC' }); }
    snapshots.push(content);
  }
  const history = new WorkHistory(true, write);
  try {
    history.record({ kind: 'world' }, {}, { a: 1 });
    await assert.rejects(history.sync(), { code: 'ENOSPC' });
    assert.equal(history.peek('undo')?.revision, 1);
    const first = history.sync();
    history.record({ kind: 'world' }, { a: 1 }, { a: 2 });
    await Promise.all([first, history.sync()]);
    assert.deepEqual(snapshots.map(/** 保存した履歴位置を取得する。@param snapshot 履歴 @returns 位置 */ (snapshot) => JSON.parse(snapshot).cursor), [1, 2]);
    history.move('undo');
    await history.sync();
    assert.equal(JSON.parse(snapshots.at(-1)!).cursor, 1);
  } finally { await history.dispose(); }
});

test('容量を超える大きな編集は最新の一件を残す', /** 容量超過時に古い差分から整理することを確認する。@param なし @returns なし */ () => {
  const history = new WorkHistory(true, undefined, 256);
  history.record({ kind: 'world' }, {}, { name: '短い名前' });
  history.record({ kind: 'world' }, {}, { name: '大'.repeat(256) });
  assert.equal(history.peek('undo')?.revision, 2);
  history.move('undo');
  assert.equal(history.peek('undo'), undefined);
});

test('UndoとRedoの双方から参照される保存元を保持し分岐で解放する', /** 残った差分から参照を判定する。@param なし @returns なし */ () => {
  const history = new WorkHistory(true);
  history.record({ kind: 'region', regionId: 'region-a' }, { floorplanId: 'plan-a' }, {});
  history.move('undo');
  assert.deepEqual(history.unreferenced(new Set(['region-a', 'plan-a', 'unused'])), new Set(['unused']));
  history.record({ kind: 'world' }, 1, 2);
  assert.deepEqual(history.unreferenced(new Set(['region-a', 'plan-a'])), new Set(['region-a', 'plan-a']));
});

test('大きな地域の塗り差分は16 MiB付近で古い履歴から整理する', /** 塗り差分の容量境界と復元を確認する。@param なし @returns なし */ () => {
  const paint: Record<string, string> = {};
  for (let y = 0; y < 400; y++) for (let x = 0; x < 500; x++) paint[`${x},${y}`] = 'forest';
  const painted = { paint };
  const empty = { paint: {} };
  const history = new WorkHistory(true);
  const location = { kind: 'region', regionId: 'paint-region' } as const;

  history.record(location, painted, empty);
  const first = history.peek('undo')!;
  assert.ok(first.bytes > 5 * 1024 * 1024);
  history.record(location, empty, painted);
  assert.equal(history.peek('undo')?.revision, 2);
  history.move('undo');
  assert.equal(history.peek('undo')?.revision, 1);
  history.move('redo');

  history.record(location, painted, empty);
  const last = history.peek('undo')!;
  assert.ok(last.bytes * 3 > 16 * 1024 * 1024);
  assert.deepEqual(restore(empty, last.delta, 'before'), painted);
  history.move('undo');
  assert.equal(history.peek('undo')?.revision, 2);
  history.move('undo');
  assert.equal(history.peek('undo'), undefined);
  assert.equal(history.unsaved(), true);
  history.move('redo');
  assert.equal(history.peek('redo')?.revision, 3);
  assert.deepEqual(restore(painted, last.delta, 'after'), empty);
});

test('履歴の途中で派生値を確定しても編集通番・保存位置・Redoを保つ',
  /** 前後の差分を両方向に戻して確かめる。@param なし @returns なし */
  () => {
    const history = new WorkHistory(true);
    const first = { floor: 1, cells: [1] }, middle = { floor: 2, cells: [1] };
    const last = { floor: 3, cells: [1,2,3] }, calculated = { floor: 2, cells: [1,2] };
    const pos = {kind:'region' as const, regionId:'A'};
    history.record(pos,first,middle);
    history.record(pos,middle,last);
    history.markSaved();
    history.move('undo');
    const seq = history.editSequence;
    history.amend(middle,calculated);
    assert.equal(history.editSequence,seq);
    assert.ok(history.unsaved());
    assert.deepEqual(restore(calculated,history.peek('undo')!.delta,'before'),first);
    assert.deepEqual(restore(first,history.peek('undo')!.delta,'after'),calculated);
    assert.deepEqual(restore(calculated,history.peek('redo')!.delta,'after'),last);
    history.move('redo');
    assert.equal(history.unsaved(),false);
    assert.deepEqual(restore(last,history.peek('undo')!.delta,'before'),calculated);
  });

test('建具プリセットの確定を挟んでも範囲の反映は図面の差分だけを更新する',
  /** プリセットの履歴と図面の前後の差分を調べる。@param なし @returns なし */
  () => {
    const history = new WorkHistory(true);
    const pos = {kind:'region' as const,regionId:'A'};
    const before = {cells:[1]}, edited = {cells:[1,2]}, calculated = {...edited,area:2};
    history.record(pos,before,edited);
    const original = history.peek('undo');
    history.record({kind:'presets'},{windows:[]},{windows:['new']});
    const presets = history.peek('undo')!, delta = structuredClone(presets.delta);
    assert.equal(history.regionHistory.peek('undo'),original);
    history.regionHistory.amend(edited,calculated);
    assert.deepEqual(presets.delta,delta);
    assert.deepEqual(restore(calculated,original!.delta,'before'),before);
    history.move('undo');
    assert.equal(history.regionHistory.peek('redo'),undefined);
    assert.equal(history.peek('redo'),presets);
    assert.deepEqual(restore(before,original!.delta,'after'),calculated);
  });

test('画像の再指定と削除をUndo・Redoの両側に反映し、消えた図面を保存しない',/** 削除した登録を参照する履歴を検査する。@param なし @returns なし */ ()=>{
  const history=new WorkHistory(true), diagram={target:'floorplan' as const,targetId:crypto.randomUUID()};
  const first=fitDraft(diagram,crypto.randomUUID(),{cols:60,rows:30},{width:100,height:300});
  assert.deepEqual([first.x,first.y,first.baseWidth],[25,0,10]);
  const second={...first,imageId:crypto.randomUUID()}, next=crypto.randomUUID();
  history.record({kind:'draft',diagram},undefined,first);
  history.record({kind:'draft',diagram},first,second);
  history.record({kind:'draft',diagram},second,undefined);
  history.move('undo');
  history.replaceDraftId(first.imageId,next);
  assert.deepEqual(history.peek('undo')!.delta,{before:{...first,imageId:next},after:second});
  history.replaceDraftId(second.imageId);
  assert.equal(history.peek('redo'),undefined);
  assert.deepEqual(history.peek('undo')!.delta,{before:{...first,imageId:next},after:undefined});
  history.replaceDraftId(next);
  assert.equal(history.peek('undo'),undefined);
  const images=[{id:first.imageId,name:'原図'}];
  assert.deepEqual(savedDrafts({images,placements:[first]},[]),{images,placements:[]});
});
