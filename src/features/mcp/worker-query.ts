import { workerDrawing } from '../../models/tile-layer.ts';
/**
 * 取消済みの仕事を開始せず、実行中は取消と応答の早い方で終了する。
 * @param signal 要求の寿命
 * @param start Workerへの送信処理
 * @returns 応答
 */
export async function waitForQuery<T>(
  signal: AbortSignal,
  start: (resolve: (value: T) => void, reject: (reason: unknown) => void) => void,
): Promise<T> {
  signal.throwIfAborted();
  let abort: (() => void) | undefined;
  try {
    return await new Promise<T>(
      /**
       * 取消を監視してから要求を送る。
       * @param resolve 成功
       * @param reject 失敗
       * @returns なし
       */
      (resolve, reject) => {
        // 開始前のthrowIfAbortedと同じ理由を編集画面に返す。
        abort =
          /**
           * 中断理由を伝える。
           * @param なし
           * @returns なし
           */
          () => reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
        start(resolve, reject);
      },
    );
  } finally {
    if (abort) {
      signal.removeEventListener('abort', abort);
    }
  }
}

/**
 * 照会の終了・失敗・時間切れで専用Workerを解放する。
 * @param worker 要求専用Worker
 * @param request 読み取り時点のデータ
 * @param signal 要求の寿命
 * @returns Workerの返信
 */
export async function runQuery<T = Record<string, unknown>>(
  worker: Worker,
  request: unknown,
  signal: AbortSignal,
): Promise<T> {
  try {
    return await waitForQuery<T>(
      signal,
      /**
       * 返信・障害・期限を待つ。
       * @param resolve 照会結果
       * @param reject エラー
       * @returns なし
       */
      (resolve, reject) => {
        worker.onmessage =
          /**
           * 照会結果を返す。
           * @param event 結果
           * @returns なし
           */
          event => {
            if (event.data.error) {
              reject(new Error(event.data.error));
            } else {
              resolve(event.data.value);
            }
          };
        worker.onerror =
          /**
           * Worker障害を要求元に返す。
           * @param なし
           * @returns なし
           */
          () => reject(new Error('データを照会できませんでした。'));
        worker.postMessage(workerDrawing(request));
      },
    );
  } finally {
    worker.terminate();
  }
}
