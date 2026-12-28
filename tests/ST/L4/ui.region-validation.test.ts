/**
 * @file 地域検証中の保存元交代と書き込み待ちを再現し、画面通知とWorkerへの応答を照合する。
 * @see [地域への入場](../../../docs/specs/L4/ui.region-entry.md)
 * @see [作業領域](../../../docs/specs/L2/io.workspace.md)
 */
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import type { WorkPackage } from '../../../src/features/persistence/work-package.ts';
import type { RegionValidationResult } from '../../../src/features/world/region-validation.worker.ts';
import { WorldRegionValidation } from '../../../src/modes/world/region-validation.ts';

/** 同じ共有色を持つ別の保存元を用意する。@param なし @returns 保存元 */
function source(): WorkPackage {
  return {
    /** 検証開始用の空データを返す。@param なし @returns 作品 */
    sourceBlob() { return new Blob(); },
    /** 検証時と保存後に同じパレットを返す。@param なし @returns 比較用の色定義 */
    async sharedPalettes() { return {}; }
  } as WorkPackage;
}

/** 時間待ちを使わず書き込みの順序を指定する。@param なし @returns 待機と解除の組 */
function gate() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>(/** 解除処理を保持する。@param done 成功 @param fail 失敗 @returns なし */ (done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

/** Workerの送受信順と作業領域の完了時点を制御する。@param t 試験環境 @returns 地域検証と通信記録 */
function setup(t: TestContext) {
  const original = source();
  const archive = new Map([['a', original], ['b', original]]);
  const messages: string[] = [];
  const changed = t.mock.fn();
  const validation = new WorldRegionValidation(changed, messages.push.bind(messages));
  const started = gate(), finish = gate();
  const writes: string[] = [];
  const workspace = {
    /** 専用領域を作る。@param なし @returns セッションID */
    async create() { return 'session'; },
    /** 最初の書き込みを試験から再開する。@param session 領域 @param key 保存キー @returns 書込完了 */
    async writePrepared(session: string, key: string) {
      assert.equal(session, 'session');
      writes.push(key);
      if (writes.length === 1) { started.resolve(); await finish.promise; }
    },
    /** 専用領域を解放する。@param なし @returns 完了 */
    async release() {}
  };
  let receive!: (event: { data: RegionValidationResult }) => Promise<void>;
  let stop!: (event: { message: string }) => void;
  const replies: unknown[] = [];
  class WorkerStub {
    /** 実際の受信処理を保持する。@param type イベント種別 @param handler 受信処理 @returns なし */
    addEventListener(type: string, handler: typeof receive & typeof stop) {
      if (type === 'message') receive = handler;
      if (type === 'error') stop = handler;
    }
    /** 初回の依頼と転送への応答を記録する。@param message 送信内容 @returns なし */
    postMessage(message: unknown) { replies.push(message); }
    /** 停止後にも遅延結果を送れるよう受信処理は残す。@param なし @returns なし */
    terminate() {}
  }
  t.after(validation.dispose.bind(validation));
  const globals = { Worker: WorkerStub, window: { desktop: { workspace } } };
  const previous = Object.keys(globals).map(/** 元の定義を退避する。@param key 名前 @returns 定義 */ key => Object.getOwnPropertyDescriptor(globalThis, key));
  try {
    Object.assign(globalThis, globals);
    validation.begin(original, [{ id: 'a', position: { X: 1, Y: 1, SX: 0, SY: 0 } }, { id: 'b', position: { X: 2, Y: 2, SX: 0, SY: 0 } }], archive);
  } finally {
    for (const [i, key] of Object.keys(globals).entries()) {
      const descriptor = previous[i];
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
  assert.deepEqual(replies.shift(), { blob: new Blob(), prepare: true });
  /** 受信後の非同期処理まで待つ。@param data 検証結果 @returns 処理完了 */
  function send(data: RegionValidationResult) { return receive({ data }); }
  return { archive, validation, messages, changed, replies, writes, started, finish, send, stop };
}

test('保存元の変わった地域のエラーは通知せず、同じ作品の他地域の失敗は伝える', /** 地域ごとの採否を確認する。@param t 試験環境 @returns 完了 */ async t => {
  const { archive, validation, messages, changed, send } = setup(t);
  archive.set('a', source());
  await send({ status: 'error', id: 'a', error: '旧地域' });
  assert.deepEqual(messages, []);
  assert.equal(changed.mock.callCount(), 0);
  await send({ status: 'error', id: 'b', name: 'B', error: '破損' });
  assert.equal(validation.states.get('b')?.error, '破損');
  assert.deepEqual(messages, ['地域の検証に失敗しました。B\n破損']);
  await send({ status: 'complete' });
  assert.deepEqual(validation.states.get('a'), { status: 'checking' });
  assert.equal(validation.running(), false);
});

test('退避待ちに古くなった結果は破棄し、次の地域へ進む応答だけを返す', /** 退避の前後と後続地域の確定を確認する。@param t 試験環境 @returns 完了 */ async t => {
  const { archive, validation, messages, changed, replies, writes, started, finish, send } = setup(t);
  const ready = { status: 'ready', name: '地域', railRoutes: new Array<import("../../../src/features/routing/rail-persistence.ts").SavedRailRoute>(), routeModes: new Map(), content: '{}' } as const;
  const pending = send({ ...ready, id: 'a', plans: ['old'], files: [] });
  await started.promise;
  archive.set('a', source());
  finish.resolve();
  await pending;
  const plan = { status: 'floorplan', id: 'a', planId: 'old', content: '{}', files: [] } satisfies RegionValidationResult;
  await send(plan);
  assert.deepEqual(replies, [null, null]);
  assert.equal(changed.mock.callCount(), 0);
  assert.equal(validation.verifiedPlans.has('a'), false);
  await send({ ...ready, id: 'b', plans: ['plan'], files: [] });
  assert.deepEqual(writes, ['region-a', 'region-b']);
  assert.deepEqual(replies, [null, null, null]);
  assert.deepEqual(validation.verifiedPlans.get('b'), ['plan']);
  assert.equal(validation.states.get('b')?.status, 'ready');
  assert.equal(changed.mock.callCount(), 1);
  assert.deepEqual(messages, []);

  const reading = validation.preparedRegion('b', source(), archive.get('b'));
  validation.dispose();
  assert.equal(await reading, undefined);

  const closed = setup(t);
  const closing = closed.send(plan);
  await closed.started.promise;
  closed.validation.dispose();
  closed.finish.reject(new Error('解放済み'));
  await closing;
  assert.deepEqual(closed.replies, []);
  assert.deepEqual(closed.messages, []);
  assert.equal(closed.changed.mock.callCount(), 0);

  const failed = setup(t);
  const writing = failed.send(plan);
  await failed.started.promise;
  failed.finish.reject(new Error('書込失敗'));
  await writing;
  await failed.send({ ...ready, id: 'a', plans: ['old'], files: [] });
  assert.deepEqual(failed.writes, ['floorplan-old']);
  assert.deepEqual(failed.replies, [null, null]);
  assert.deepEqual(failed.messages, ['書込失敗']);
  assert.equal(failed.validation.states.get('a')?.status, 'error');
  assert.equal(failed.validation.verifiedPlans.has('a'), false);
});

test('Worker全体の失敗は現在の検証対象に限り、停止後の結果を無視する', /** 全体エラーと実行時停止を確認する。@param t 試験環境 @returns 完了 */ async t => {
  const { archive, validation, messages, send } = setup(t);
  archive.set('a', source());
  validation.forget('b');
  await send({ status: 'error', error: '旧作品' });
  assert.deepEqual(messages, []);
  assert.equal(validation.states.has('b'), false);
  assert.equal(validation.running(), false);
  const current = setup(t);
  current.validation.forget('a');
  await current.send({ status: 'error', error: '作品の破損' });
  assert.equal(current.validation.states.has('a'), false);
  assert.equal(current.validation.states.get('b')?.error, '作品の破損');
  assert.deepEqual(current.messages, ['地域の検証に失敗しました。\n作品の破損']);
  const active = setup(t);
  active.archive.set('a', source());
  active.stop({ message: '停止' });
  assert.equal(active.validation.states.get('b')?.error, '停止');
  assert.deepEqual(active.validation.states.get('a'), { status: 'checking' });
  await active.send({ status: 'error', id: 'b', error: '遅延' });
  assert.deepEqual(active.messages, []);
});
