/**
 * @file 地域の線路の下書きを管理し、駅または線路の変更確定時に登録ルートを照合する。
 * @see [地域・間取りの線路編集](../../docs/specs/L5/editor.track-lines.md)
 */
import track from '../assets/tabler/track.svg?raw';
import erase from '../assets/track-erase.svg?raw';
import { ToolPairMenu } from '../components/tool-choice-menu.ts';
import type { InputDialog } from '../components/dialog.ts';
import { themedSwitch } from '../components/themed-switch.ts';
import { selectionFilterGroups } from '../components/tool-groups.ts';
import { beginDraftFilter } from '../features/selection-filter/model.ts';
import { reviseRailRoutes } from '../features/routing/rail-revision.ts';
import { validateTrackLines } from '../features/track/persistence.ts';
import type { MapDocument } from '../models/map.ts';

export class TrackMenu extends ToolPairMenu {
  /**
   * 同じ下書きの中で作図と消去を切り替える。
   * @param root 地域パレット
   * @returns 線路の副メニュー
   */
  constructor(root: HTMLElement) {
    super(
      root,
      'track',
      '線路',
      [
        { id: 'draw', label: '線路を描く', icon: track, iconName: 'track' },
        { id: 'erase', label: '線路を消す', icon: erase, iconName: 'track-erase' },
      ],
      'trackMode',
    );
  }
}

export class TrackEdit {
  readonly before: MapDocument;
  readonly release: () => void;
  highlight = true;
  changed = false;

  /**
   * 通常の選択フィルターを保持して、駅・線路だけを強調する。
   * @param doc 編集開始前の地域
   * @returns なし
   */
  constructor(doc: MapDocument) {
    this.before = doc;
    const off = new Set<string>();
    for (const [, items] of selectionFilterGroups()) {
      for (const { id } of items) {
        if (id !== 'station' && id !== 'track') {
          off.add(id);
        }
      }
    }
    this.release = beginDraftFilter(off);
  }

  /**
   * 線路編集中に接続表示を切り替えられるようにする。
   * @param actions 操作欄
   * @param render 図面を更新する処理
   * @returns なし
   */
  controls(actions: HTMLElement, render: () => void): void {
    const control = themedSwitch('接続状態を表示', this.highlight);
    control.addEventListener(
      'change',
      /**
       * 下書きだけに表示状態を反映する。
       * @param なし
       * @returns なし
       */
      () => {
        this.highlight = control.checked;
        render();
      },
    );
    actions.append(control);
  }

  /**
   * 警告を取り消した場合は編集中の線路も元の定義もそのままにする。
   * @param draft 下書き
   * @param dialog 削除確認
   * @returns 確定できるか
   */
  async confirm(draft: MapDocument, dialog: InputDialog): Promise<boolean> {
    validateTrackLines(draft);
    return reviewRailRoutes(this.before, draft, dialog) ?? true;
  }
}

/**
 * 停車駅順に経路を更新する。削除を伴う場合だけ確認を待ち、取消時は定義を変えない。
 * @param before 変更前の地域
 * @param draft 変更後の地域
 * @param dialog 削除確認
 * @returns 確認が必要な場合だけその結果を返す
 */
export function reviewRailRoutes(
  before: MapDocument,
  draft: MapDocument,
  dialog: InputDialog,
): Promise<boolean> | undefined {
  if (!before.railRoutes?.length) {
    return;
  }
  const { kept, removed } = reviseRailRoutes(before, draft);
  if (!removed.length) {
    draft.railRoutes = kept;
    return;
  }
  const message = ['駅・線路の変更を確定すると、次の軌道ルートも削除されます。', ''];
  for (const route of removed) {
    message.push(route.name);
  }
  return dialog.open('軌道ルートの削除', [], message.join('\n'), undefined, '削除').then(
    /**
     * 確認後に再計算済みの定義だけを残す。
     * @param confirmed ダイアログの入力結果
     * @returns 削除を承認したか
     */
    confirmed => {
      if (!confirmed) {
        return false;
      }
      if (kept.length) {
        draft.railRoutes = kept;
      } else {
        delete draft.railRoutes;
      }
      return true;
    },
  );
}
