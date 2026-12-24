import { themedButton } from './themed-button.ts';

/** 拡張パネルの編集状態に合わせて確定と取消を表示する。 */
export class PanelActions {
  readonly element = document.createElement('div');
  private readonly confirm: ReturnType<typeof themedButton>;
  private readonly cancel: ReturnType<typeof themedButton>;

  /**
   * 下部の操作欄を作る。
   * @param apply 確定処理
   * @param reset 取消処理
   * @returns 操作欄
   */
  constructor(apply: () => void, reset: () => void) {
    this.element.className = 'dialog-actions panel-actions';
    this.confirm = themedButton('確定', apply, true);
    this.cancel = themedButton('キャンセル', reset);
    this.element.append(this.cancel, this.confirm);
    this.update(false);
  }

  /**
   * 未確定の編集と処理中の状態を反映する。
   * @param dirty 編集があるか
   * @param busy 処理中か
   * @param editing 個別編集を開いているか
   * @returns なし
   */
  update(dirty: boolean, busy = false, editing = false): void {
    this.cancel.hidden = !dirty && !editing;
    this.cancel.textContent = editing && !dirty ? '一覧に戻る' : 'キャンセル';
    this.cancel.disabled = busy;
    this.confirm.disabled = !dirty || busy;
  }

  /**
   * 確定ボタンにフォーカスを戻す。
   * @param なし
   * @returns なし
   */
  focus(): void {
    this.confirm.focus();
  }
}
