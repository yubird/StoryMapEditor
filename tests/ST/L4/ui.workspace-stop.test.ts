/**
 * @file 施設退避や編集確定後の履歴同期の失敗で作品を停止し、履歴と未保存状態を保つことを確認する。
 * @see [作業領域](../../../docs/specs/L2/io.workspace.md)
 * @see [履歴](../../../docs/specs/L3/model.work-history.md)
 */
import { singleFloorplanFixture } from '../../helpers/package.ts';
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
      async draftFloorplan() { throw new Error('unexpected'); },
      /** 破棄は呼ばない。@param なし @returns 例外 */
      discard() { throw new Error('unexpected'); },
      /** 地域の読み込みは呼ばない。@param なし @returns 例外 */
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

test('全階の退避後に地域の書き込みが失敗したら施設を公開せず作品を停止する',
  /** 途中の成功だけで画面や読取先を切り替えないことを確認する。@param なし @returns 完了 */ async () => {
    const { region, facility } = singleFloorplanFixture(), plan = facility.floorplan;
    const writes: string[] = [];
    const session = new WorkSession({
      /** 全階だけ成功させる。@param key 退避キー @returns 書込完了 */
      async stage(key) {
        writes.push(key);
        if (key.startsWith('region-')) throw new Error('ENOSPC');
      },
      /** 未確定の全階は読まない。@param なし @returns 例外 */
      async draftFloorplan() { throw new Error('unexpected'); },
      /** 未確定の地域は読まない。@param なし @returns 例外 */
      async draftRegion() { throw new Error('unexpected'); },
      /** 退避先を破棄しない。@param なし @returns 例外 */
      discard() { throw new Error('unexpected'); },
    });
    await assert.rejects(session.stageRegion('region', region), /ENOSPC/);
    assert.equal(session.stopped, true);
    assert.equal(session.hasFloorplan(facility.floorplanId!), false);
    assert.equal(facility.floorplan, plan);
    await assert.rejects(session.stageRegion('region', region), /ENOSPC/);
    assert.deepEqual(writes, [`floorplan-${facility.floorplanId}`, 'region-region']);
  });
