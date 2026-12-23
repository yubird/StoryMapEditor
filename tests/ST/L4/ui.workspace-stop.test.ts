/**
 * @file 編集確定後の履歴同期失敗で作品を停止し、履歴と未保存状態を保つことを確認する。
 * @see [作業領域](../../../docs/specs/L2/io.workspace.md)
 * @see [履歴](../../../docs/specs/L3/model.work-history.md)
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { WorkHistory } from '../../../src/features/history/work-history.ts';
import { WorkSession } from '../../../src/features/persistence/work-session.ts';

test('確定後の履歴同期だけが失敗しても履歴を一件保ち、その作品への書き込みを止める',
  /** 後続の同期は書き込まず通知も重複しない。@param なし @returns 完了 */ async () => {
    let writes = 0, notices = 0;
    const session = new WorkSession({
      /** 一時保存を失敗させる。@param なし @returns 例外 */
      async stage() { writes++; throw new Error('ENOSPC'); },
      /** 読み込みは呼ばない。@param なし @returns 例外 */
      async draftRegion() { throw new Error('unexpected'); },
    });
    session.onStop = /** 最初の通知を記録する。@param なし @returns なし */ () => { notices++; };
    const history = new WorkHistory(true, session.stage.bind(session, 'history'));
    history.record({ kind: 'world' }, { name: '前' }, { name: '後' });
    const edit = history.peek('undo');
    assert.ok(edit);
    await assert.rejects(history.sync(), /ENOSPC/);
    assert.equal(session.stopped, true);
    assert.equal(history.unsaved(), true);
    assert.equal(history.peek('undo'), edit);
    assert.equal(history.editSequence, 1);
    await assert.rejects(history.sync(), /ENOSPC/);
    await assert.rejects(session.stage('world', '{}'), /ENOSPC/);
    assert.deepEqual([writes, notices], [1, 1]);
    await history.dispose();
  });
