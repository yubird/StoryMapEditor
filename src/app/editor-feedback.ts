/**
 * @file 編集画面の状態通知、処理中の操作制限と進行表示を管理する。
 * @see [地域と間取りの入場制限](../../docs/specs/L4/ui.region-entry.md)
 */
import type { ProjectSave } from '../features/persistence/files.ts';
import { element } from '../utils/element.ts';

export class EditorFeedback {
  loading = false;
  saving = false;
  private loadingTimer?: ReturnType<typeof setTimeout>;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * 通知と処理中ダイアログを管理する。
   * @param syncCommands メニュー状態を更新する処理
   * @returns なし
   */
  constructor(private readonly syncCommands: () => void) {}

  /**
   * 通知とステータスを表示する。
   * @param message 内容
   * @param error エラー表示か
   * @returns なし
   */
  message(message: string, error = false): void {
    const toast = element('#toast');
    toast.textContent = message;
    toast.className = error ? 'toast error' : 'toast';
    toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(this.hideToast, error ? 7000 : 4000);
    element('#status').textContent = message;
  }

  /**
   * 操作が切り替わったときにステータスと通知を消す。
   * @param なし
   * @returns なし
   */
  clearStatus(): void {
    element('#status').textContent = '';
    clearTimeout(this.toastTimer);
    element('#toast').textContent = '';
    this.hideToast();
  }

  /**
   * 通知を閉じる。
   * @param なし
   * @returns なし
   */
  private hideToast(): void {
    element('#toast').hidden = true;
  }

  /**
   * 処理中の表示と操作抑止を開始する。
   * @param detail 処理の説明
   * @param message 状態表示
   * @returns 表示中のダイアログ
   */
  beginLoading(detail: string, message = '読み込んでいます…'): HTMLDialogElement {
    const indicator = element<HTMLDialogElement>('#loading-dialog');
    this.loading = true;
    element('#loading-detail').textContent = detail;
    element('#loading-message').textContent = message;
    clearTimeout(this.toastTimer);
    this.hideToast();
    indicator.showModal();
    this.syncCommands();
    return indicator;
  }

  /**
   * 地域をまたぐ履歴復元では操作をすぐ抑止し、長引いた場合だけ進行表示を開く。
   * @param なし
   * @returns 終了時に閉じるダイアログ
   */
  beginHistoryLoading(): HTMLDialogElement {
    return this.beginDeferredLoading('地域を開く準備をしています', '履歴を復元しています…');
  }

  /**
   * 復元中の操作を抑止し、短時間なら表示を省く。
   * @param detail 説明
   * @param message 状態表示
   * @returns 終了時に閉じるダイアログ
   */
  beginDeferredLoading(detail: string, message = '読み込んでいます…'): HTMLDialogElement {
    const indicator = element<HTMLDialogElement>('#loading-dialog');
    this.loading = true;
    this.syncCommands();
    this.loadingTimer = setTimeout(
      /**
       * 短い復元の完了時には予約を取り消す。
       * @param なし
       * @returns なし
       */
      () => {
        this.beginLoading(detail, message);
      },
      200,
    );
    return indicator;
  }

  /**
   * 確認ダイアログから処理中の表示へ戻す。
   * @param indicator 対象ダイアログ
   * @returns 描画後の完了
   */
  async resumeLoading(indicator: HTMLDialogElement): Promise<void> {
    this.loading = true;
    indicator.showModal();
    this.syncCommands();
    await this.loadingPaint();
  }

  /**
   * 処理中の表示を終了する。
   * @param indicator 対象ダイアログ
   * @returns なし
   */
  finishLoading(indicator: HTMLDialogElement): void {
    clearTimeout(this.loadingTimer);
    this.loadingTimer = undefined;
    if (indicator.open) {
      indicator.close();
    }
    this.loading = false;
    this.syncCommands();
  }

  /**
   * 重い処理の前に処理中の表示を画面へ反映する。
   * @param なし
   * @returns 描画後の完了
   */
  loadingPaint(): Promise<void> {
    return new Promise(wait);
    /**
     * 二つの描画フレームを待つ。
     * @param resolve 完了通知
     * @returns なし
     */
    function wait(resolve: () => void): void {
      requestAnimationFrame(first);
      /**
       * 最初の表示フレームを通過する。
       * @param なし
       * @returns なし
       */
      function first(): void {
        requestAnimationFrame(finish);
      }
      /**
       * 重い処理を再開する。
       * @param なし
       * @returns なし
       */
      function finish(): void {
        resolve();
      }
    }
  }

  /**
   * 処理中の表示をEscapeで閉じないようにする。
   * @param event ダイアログ取消
   * @returns なし
   */
  preventLoadingCancel(event: Event): void {
    event.preventDefault();
  }

  /**
   * 保存先の選択中から操作を抑止し、確定後に進行表示を開く。
   * @param target 保存要求
   * @param save 保存処理
   * @returns 保存成功か
   */
  async withSaveProgress(target: ProjectSave, save: (target: ProjectSave) => Promise<boolean>): Promise<boolean> {
    if (this.saving || this.loading) {
      return false;
    }
    this.saving = true;
    this.syncCommands();
    let indicator: HTMLDialogElement | undefined;
    let saved: boolean;
    try {
      if (!(await target.choose())) {
        return false;
      }
      indicator = this.beginLoading('完了までしばらくお待ちください', '保存しています…');
      await this.loadingPaint();
      saved = await save(target);
    } finally {
      this.saving = false;
      if (indicator) {
        this.finishLoading(indicator);
      } else {
        this.syncCommands();
      }
    }
    if (saved) {
      this.message('保存ファイルを書き出しました。');
    }
    return saved;
  }
}
