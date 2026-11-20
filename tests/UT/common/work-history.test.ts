import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { restore } from '../../../src/features/history/history.ts';
import { WorkHistory } from '../../../src/features/history/work-history.ts';

test('作品履歴は位置をまたぎ、保存時点と分岐後の編集を区別する', /** 操作順、保存後の取消、Redoの分岐を確認する。@param なし @returns なし */ () => {
  const history = new WorkHistory(true);
  const world = { kind: 'world' } as const;
  const region = { kind: 'region', regionId: 'region' } as const;
  assert.equal(history.record(world, {}, { cell: 'water' }), true);
  assert.equal(history.record(region, { north: 'up' }, { north: 'right' }), true);
  history.markSaved();
  assert.deepEqual(history.peek('undo')?.position, region);
  history.move('undo');
  assert.equal(history.unsaved(), true);
  const worldEdit = history.peek('undo')!;
  assert.deepEqual(worldEdit.position, world);
  assert.deepEqual(restore({ cell: 'water' }, worldEdit.delta, 'before'), {});
  history.move('redo');
  assert.equal(history.unsaved(), false);
  history.move('undo');
  assert.equal(history.record(region, { north: 'up' }, { north: 'left' }), true);
  assert.equal(history.peek('redo'), undefined);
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

test('固定セーブの大きな地域編集は16 MiB付近で古い履歴から整理する', /** 実地域の塗り差分で容量境界と復元を確認する。@param なし @returns 完了 */ async () => {
  const bytes = await readFile('tests/fixtures/okayama.smepkg');
  const work = await WorkPackage.open(new Blob([bytes]));
  const region = (await work.loadRegion(work.regions[0].id)).document;
  const painted = { paint: region.paint };
  const empty = { paint: {} };
  const history = new WorkHistory(true);
  const location = { kind: 'region', regionId: work.regions[0].id } as const;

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
