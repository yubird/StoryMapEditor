import { labelButton, pressButton, themedButton } from '../components/themed-button.ts';
import { InputDialog } from '../components/dialog.ts';
import { ToolTooltip } from '../components/tool-tooltip.ts';
import draftIcon from '../assets/tabler/photo-edit.svg?raw';
import paletteIcon from '../assets/tabler/palette.svg?raw';
import fixtureIcon from '../assets/tabler/home-2.svg?raw';
import scenarioIcon from '../assets/tabler/book.svg?raw';
import commentsIcon from '../assets/tabler/message.svg?raw';

import lightIcon from '../assets/tabler/bulb.svg?raw';

import runIcon from '../assets/tabler/run.svg?raw';

const panels = [
  ['palette', 'カラーパレット', 'palette', paletteIcon],
  ['draft-images', '下書き画像', 'photo-edit', draftIcon],
  ['travel-modes', '移動手段設定', 'run', runIcon],
  ['fixture-presets', '建具設定', 'home-2', fixtureIcon],
  ['light-presets', '光源プリセット', 'bulb', lightIcon],
  ['scenario-settings', 'シナリオ構成', 'book', scenarioIcon],
  ['comments-list', 'コメント一覧', 'message', commentsIcon],
] as const;

export type PanelId = (typeof panels)[number][0];
type PanelView = { element: HTMLElement; dirty: () => boolean; discard: () => void; busy?: () => boolean };
export type MountPanel = (view: PanelView) => void;
type Session = { id: PanelId; done?: Promise<void>; view?: PanelView; keepOpen?: boolean };

/** 拡張パネルの開閉と、作業中の画面への取り付けを管理する。 */
export class ExtensionPanels {
  private readonly rail = document.createElement('div');
  private readonly host = document.createElement('aside');
  private readonly confirmation = new InputDialog();
  private readonly buttons = new Map<PanelId, ReturnType<typeof themedButton>>();
  private active: Session | null = null;
  private confirming = false;
  private switching = false;
  private allowedDuringReview?: PanelId;

  /**
   * 右端のボタン列を準備する。
   * @param toggle クリックしたパネルの開閉処理
   * @returns 拡張パネル管理
   */
  constructor(toggle: (id: PanelId) => void) {
    const tooltip = ToolTooltip.shared();
    this.host.id = 'extension-panel';
    this.host.className = 'extension-panel ui-surface ui-divider-strong';
    this.host.hidden = true;
    this.host.addEventListener('keydown', this.handlePanelKey.bind(this));
    this.rail.className = 'extension-panel-rail ui-surface-inset ui-divider';
    this.rail.setAttribute('role', 'group');
    this.rail.setAttribute('aria-label', '拡張パネル');
    for (const [id, name, icon, svg] of panels) {
      const button = themedButton(name);
      button.type = 'button';
      button.className = 'icon-tool';
      button.dataset.panel = id;
      button.dataset.icon = icon;
      button.dataset.tooltip = name;
      button.innerHTML = svg;
      button.querySelector('svg')?.setAttribute('aria-hidden', 'true');
      labelButton(button, name);
      pressButton(button, false);
      button.setAttribute('aria-controls', this.host.id);
      button.addEventListener('click', toggle.bind(null, id));
      tooltip.attach(button);
      this.buttons.set(id, button);
      this.rail.append(button);
    }
  }

  /**
   * 表示中の図面の右側へ移す。
   * @param workspace 図面のレイアウト
   * @param available 利用可能なパネルの判定
   * @returns なし
   */
  attach(workspace: HTMLElement, available: (id: PanelId) => boolean): void {
    if (this.host.parentElement !== workspace) {
      workspace.append(this.host, this.rail);
    }
    for (const [id, button] of this.buttons) {
      button.disabled = !available(id);
    }
  }

  /**
   * 拡張パネルを開くか、対応ボタンの再クリックで閉じる。
   * @param id パネル
   * @param start 画面の準備と確定処理
   * @param toggle 同じパネルを閉じるか
   * @returns パネルの処理完了
   */
  async open(id: PanelId, start: (mount: MountPanel) => Promise<void>, toggle = false): Promise<void> {
    if (this.confirming) {
      return;
    }
    if (this.active?.id === id && !toggle) {
      return this.active.done;
    }
    const closeOnly = this.active?.id === id;
    if (this.active && !(await this.dismiss())) {
      return;
    }
    if (closeOnly || this.active) {
      return;
    }
    const session: Session = { id };
    this.active = session;
    this.syncInert();
    session.done = this.run(session, start);
    return session.done;
  }

  /**
   * 未確定編集を確認してパネルを閉じる。
   * @param なし
   * @returns 閉じる操作を続行できるか
   */
  async dismiss(): Promise<boolean> {
    const session = this.active;
    if (!session) {
      return true;
    }
    const view = session.view;
    if (
      this.confirming ||
      !view ||
      view.busy?.() ||
      (view.element instanceof HTMLDialogElement && !view.element.open)
    ) {
      return false;
    }
    const restoreFocus = this.host.contains(document.activeElement);
    this.confirming = true;
    try {
      if (
        view.dirty() &&
        !(await this.confirmation.open(
          '未確定の編集を破棄しますか？',
          [],
          'この拡張パネルには未確定の編集があります。',
          undefined,
          '破棄',
        ))
      ) {
        return false;
      }
      view.discard();
      await session.done;
      if (restoreFocus && !this.active) {
        this.buttons.get(session.id)!.focus();
      }
      return true;
    } finally {
      this.confirming = false;
    }
  }

  /**
   * 遷移先で入力を作り直す前に、未確定の変更を破棄してよいか確認する。
   * @param なし
   * @returns 図面を移動できるか
   */
  async allowModeChange(): Promise<boolean> {
    const session = this.active;
    if (!session || session.id === 'comments-list') {
      return true;
    }
    const view = session.view;
    if (
      this.confirming ||
      !view ||
      view.busy?.() ||
      (view.element instanceof HTMLDialogElement && !view.element.open)
    ) {
      return false;
    }
    if (!view.dirty()) {
      return true;
    }
    this.confirming = true;
    try {
      return !!(await this.confirmation.open(
        '未確定の編集を破棄しますか？',
        [],
        '未確定の編集を破棄して図面を移動します。移動先でもこの拡張パネルを表示します。',
        undefined,
        '破棄',
      ));
    } finally {
      this.confirming = false;
    }
  }

  /**
   * 図面の切り替え中はパネルの入力を止める。
   * @param inert 図面を切り替え中か
   * @returns なし
   */
  setInert(inert: boolean): void {
    this.switching = inert;
    this.syncInert();
  }

  /**
   * 確認中に使えるパネルを限定する。
   * @param id 操作可能なパネル。省略時は制限解除
   * @returns なし
   */
  restrictTo(id?: PanelId): void {
    this.allowedDuringReview = id;
    this.syncInert();
  }

  /**
   * 退避前の確認中も許可されたパネルを開閉できるようにする。
   * @param なし
   * @returns なし
   */
  private syncInert(): void {
    this.rail.inert = this.switching && !this.allowedDuringReview;
    this.host.inert = this.allowedDuringReview ? this.active?.id !== this.allowedDuringReview : this.switching;
  }

  /**
   * パネルの確定処理が進行中か調べる。
   * @param なし
   * @returns 確定中か
   */
  busy(): boolean {
    return !!this.active?.view?.busy?.();
  }

  /**
   * 展開幅と選択状態を維持し、表示先のデータでパネルの内容を更新する。
   * @param reopen 表示先のデータで開き直す処理
   * @returns 既にパネルが開いていたか
   */
  async refresh(reopen: (id: PanelId) => void): Promise<boolean> {
    const session = this.active;
    if (!session) {
      return false;
    }
    if (session.id === 'comments-list') {
      return true;
    }
    session.keepOpen = true;
    try {
      session.view!.discard();
      await session.done;
      reopen(session.id);
    } finally {
      if (!this.active) {
        this.hide(session.id);
      }
    }
    return true;
  }

  /**
   * 別の操作で編集中のモデルを置き換えられるか判定する。
   * @param なし
   * @returns パネルの適用中または未確定編集があるか
   */
  blocksModelReplacement(): boolean {
    const session = this.active;
    if (!session || session.id === 'comments-list') {
      return false;
    }
    const view = session.view;
    return (
      !view || !!view.busy?.() || (view.element instanceof HTMLDialogElement && !view.element.open) || view.dirty()
    );
  }

  /**
   * パネル内のキーを図面に渡さず、Escapeによるパネルの閉鎖を防ぐ。
   * @param event キー入力
   * @returns なし
   */
  private handlePanelKey(event: KeyboardEvent): void {
    if ((event.target as Element).closest('wa-dropdown[open]')) {
      return;
    }
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
    }
  }

  /**
   * コンテンツを取り付け、編集の終了時に表示を戻す。
   * @param session 表示するセッション
   * @param start パネルの実行処理
   * @returns 完了
   */
  private async run(session: Session, start: (mount: MountPanel) => Promise<void>): Promise<void> {
    const button = this.buttons.get(session.id)!;
    try {
      await start(
        /**
         * 編集画面の内容を埋め込む。
         * @param view パネルの内容と操作
         * @returns なし
         */
        view => {
          session.view = view;
          this.host.setAttribute('aria-label', button.dataset.label!);
          view.element.classList.add('embedded-panel');
          this.host.replaceChildren(view.element);
          this.host.scrollTop = 0;
          this.host.hidden = false;
          pressButton(button, true);
        },
      );
    } finally {
      this.active = null;
      if (!session.keepOpen) {
        this.hide(session.id);
      }
    }
  }

  /**
   * 内容を外して展開表示を終える。
   * @param id パネル
   * @returns なし
   */
  private hide(id: PanelId): void {
    const button = this.buttons.get(id)!;
    if (this.host.contains(document.activeElement)) {
      button.focus();
    }
    this.host.replaceChildren();
    this.host.hidden = true;
    pressButton(button, false);
  }
}
