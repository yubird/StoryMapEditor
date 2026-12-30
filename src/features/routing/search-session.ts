/**
 * @file 地域とワールドで探索を管理し、地域の探索条件とWorkerを切り替える。
 * @see [ルート探索](../../../docs/specs/L5/editor.route-search.md)
 */
import { showPreferenceMenu } from './preference-menu.ts';
import { RouteSession } from './session.ts';
import WaRadio from '@awesome.me/webawesome/dist/components/radio/radio.js';
import WaRadioGroup from '@awesome.me/webawesome/dist/components/radio-group/radio-group.js';
import { preferenceGroups, type PreferenceGroup } from './preferences.ts';
import type { InputDialog } from '../../components/dialog.ts';
import { themedButton, labelButton } from '../../components/themed-button.ts';
import { focusToolCanvas } from '../../components/tool-tooltip.ts';
import type { Cell, MapDocument } from '../../models/map.ts';

/** 地域とワールドの経路探索。条件の変更は地域でだけ使う。 */
export class RegionRoute extends RouteSession {
  private dialog?: InputDialog;
  private canvas?: HTMLCanvasElement;
  private choosing = false;
  private menu?: AbortController;

  /**
   * 地域の画面だけで共通ダイアログと図面のフォーカスを使う。
   * @param dialog 入力画面
   * @param canvas 地域図
   * @returns なし
   */
  connectPreferences(dialog: InputDialog, canvas: HTMLCanvasElement): void {
    this.dialog = dialog;
    this.canvas = canvas;
  }

  /**
   * 連続入力の候補を同じ選択済み状態ごとに分ける。
   * @param doc 地域
   * @returns 選択できる区間
   */
  private groups(doc: MapDocument): PreferenceGroup[] {
    const stops = this.points.map(
      /**
       * 頂点と経由駅を照合する。
       * @param p 指定点
       * @returns 判定情報
       */
      p => ({ at: p.at, stationId: p.station?.id, routeId: p.marker ? p.line?.id : undefined }),
    );
    const groups = preferenceGroups(stops, doc.railRoutes ?? [], doc.routes ?? [], this.book?.modes ?? []);
    const result: PreferenceGroup[] = [];
    for (const group of groups) {
      let from = group.fromStopIndex;
      for (let i = from + 1; i <= group.toStopIndex; i++) {
        if (i === group.toStopIndex || this.points[i].incoming !== this.points[i + 1].incoming) {
          result.push({ ...group, fromStopIndex: from, toStopIndex: i });
          from = i;
        }
      }
    }
    return result;
  }

  /**
   * 乗り換えや候補数の違いで分割せず、入力した範囲と移動手段を示す。
   * @param groups ひと続きの優先候補
   * @returns 表示用の区間と移動手段
   */
  private summary(groups: PreferenceGroup[]): { range: string; mode: string } {
    /**
     * 始点には発、それ以外は入力中の番号を使う。
     * @param i 地点番号
     * @returns 表示名
     */
    const label = (i: number) => this.points[i].station?.name || (i === 0 ? '発' : String(i));
    const first = groups[0];
    const range = label(first.fromStopIndex) + ' → ' + label(groups.at(-1)!.toStopIndex);
    const modes = new Set<string>();
    for (const group of groups) {
      for (const choice of group.choices) {
        modes.add(group.rail ? '軌道ルート' : choice.label);
      }
    }
    const mode = modes.size === 1 ? [...modes][0] : first.rail ? '登録ルート' : '通常ルート';
    return { range, mode };
  }

  /**
   * 駅が続く間や、同じ移動手段で進める通常ルートを一つの選択として扱う。
   * @param a 直前の区間
   * @param b 次の区間
   * @returns 同じ選択に含めるか
   */
  private continues(a: PreferenceGroup, b: PreferenceGroup): boolean {
    if (a.toStopIndex !== b.fromStopIndex || a.rail !== b.rail) {
      return false;
    }
    if (a.rail) {
      return true;
    }
    for (const left of a.choices) {
      for (const right of b.choices) {
        if (left.mode === right.mode) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * 連続入力を終えた区間だけをまとめて確認する。
   * @param doc 図面
   * @param final 確定時か
   * @returns 未回答の区間
   */
  private pending(doc: MapDocument, final: boolean): PreferenceGroup[] {
    const groups = this.groups(doc);
    const last = this.points.length - 1;
    let start = last;
    const tail = groups.at(-1);
    if (!final && this.points[last]?.station) {
      while (start > 0 && this.points[start - 1].station) {
        start--;
      }
    } else if (!final && this.points[last]?.marker && tail && !tail.rail) {
      // 降り場の先の徒歩区間も丸印を選んでいる間はまとめ、道路などに出てから尋ねる。
      while (start > tail.toStopIndex && this.points[start - 1].marker) {
        start--;
      }
      if (start === tail.toStopIndex) {
        start = tail.fromStopIndex;
        for (let i = groups.length - 2; i >= 0; i--) {
          const group = groups[i];
          if (!this.continues(group, groups[i + 1])) {
            break;
          }
          start = group.fromStopIndex;
        }
      }
    }
    return groups.filter(
      /**
       * 終了した組だけを一度確認する。
       * @param g 候補の組
       * @returns 今回尋ねるか
       */
      g => g.toStopIndex <= start && this.points[g.toStopIndex].incoming === undefined,
    );
  }

  /**
   * 優先の有無だけを記録し、個々の路線は探索時に比較する。
   * @param groups 対象範囲
   * @param prefer 優先するか
   * @returns なし
   */
  private applyPreference(groups: PreferenceGroup[], prefer: boolean): void {
    for (const group of groups) {
      for (let i = group.fromStopIndex + 1; i <= group.toStopIndex; i++) {
        this.points[i].incoming = prefer;
      }
    }
  }

  /**
   * 右ペインや確定時も区間をまとめて二択で確認する。
   * @param groups 対象範囲
   * @param changed 画面更新
   * @param finish 確定から開いた場合の探索
   * @returns 選択完了
   */
  private async choose(groups: PreferenceGroup[], changed: () => void, finish?: () => void): Promise<void> {
    if (!this.dialog || this.choosing) {
      return;
    }
    this.choosing = true;
    const original = this.points;
    const { range, mode } = this.summary(groups);
    try {
      const values = await this.dialog.open(
        '指定経由地での優先ルート',
        [{ type: 'heading', label: range, id: 'range', value: '' }],
        mode + 'を優先しますか？',
        undefined,
        { submit: '優先する', secondary: '優先しない' },
      );
      if (original !== this.points) {
        return;
      }
      if (values || finish) {
        this.applyPreference(groups, !!values && !values.secondary);
        changed();
      }
      if (values) {
        finish?.();
      }
    } finally {
      this.choosing = false;
      if (this.canvas) {
        focusToolCanvas(this.canvas);
      }
    }
  }

  /**
   * 地域やツールを切り替えるときに候補も破棄する。
   * @param なし
   * @returns なし
   */
  override clear(): void {
    this.menu?.abort();
    super.clear();
  }

  /**
   * 移動手段を離れたら優先なしで入力を続け、選択した区間だけ変更する。
   * @param doc 地域またはワールド
   * @param point 座標
   * @param tolerance 判定余白
   * @param changed 画面更新
   * @param event クリックの画面座標
   * @returns なし
   */
  override click(
    doc: MapDocument | null,
    point: Cell,
    tolerance: number,
    changed: () => void,
    event?: PointerEvent,
  ): void {
    if (this.choosing) {
      return;
    }
    this.menu?.abort();
    const count = this.points.length;
    super.click(
      doc,
      point,
      tolerance,
      /**
       * 次のクリックが右ペインの操作でも先に優先なしを反映しておく。
       * @param なし
       * @returns なし
       */
      () => {
        const groups = doc && this.points.length > count ? this.pending(doc, false) : [];
        if (groups.length) {
          const added = this.points[count];
          added.reopenOnRemoval = [];
          for (const group of groups) {
            added.reopenOnRemoval.push(...this.points.slice(group.fromStopIndex + 1, group.toStopIndex + 1));
          }
        }
        this.applyPreference(groups, false);
        changed();
        if (groups.length && this.canvas && event) {
          const { range, mode } = this.summary(groups);
          this.menu = showPreferenceMenu(
            this.canvas,
            event,
            range,
            mode + 'を優先しますか？',
            /**
             * 一度の回答を直前の全区間に反映する。
             * @param prefer 優先するか
             * @returns なし
             */
            prefer => {
              this.applyPreference(groups, prefer);
              changed();
            },
          );
        }
      },
    );
  }

  /**
   * 最後まで通常ルートが続いたときは探索直前に確認する。
   * @param doc 対象地域
   * @param changed 画面更新
   * @returns なし
   */
  override confirm(doc: MapDocument | null, changed: () => void): void {
    if (!this.canConfirm || this.choosing) {
      return;
    }
    this.menu?.abort();
    const groups = doc ? this.pending(doc, true) : [];
    if (groups.length) {
      void this.choose(
        groups,
        changed,
        /**
         * 選択を反映した一行程を探索する。
         * @param なし
         * @returns なし
         */
        () => super.confirm(doc, changed),
      );
    } else {
      super.confirm(doc, changed);
    }
  }

  /**
   * 確認済みの区間は右ペインで再選択・解除できるようにする。
   * @param doc 対象地域
   * @param actions 操作欄
   * @param changed 画面更新
   * @returns なし
   */
  appendPreferences(doc: MapDocument, actions: HTMLElement, changed: () => void): void {
    const section = document.createElement('div');
    section.className = 'route-preferences';
    const batches: PreferenceGroup[][] = [];
    for (const group of this.groups(doc)) {
      const selected = this.points[group.toStopIndex].incoming;
      if (selected === undefined) {
        continue;
      }
      const batch = batches.at(-1);
      const last = batch?.at(-1);
      if (batch && last && this.continues(last, group) && this.points[last.toStopIndex].incoming === selected) {
        batch.push(group);
      } else {
        batches.push([group]);
      }
    }
    for (const groups of batches) {
      const selected = this.points[groups[0].toStopIndex].incoming;
      const row = document.createElement('div');
      const { range, mode } = this.summary(groups);
      const text = range + '　' + (selected ? mode + '優先' : '優先なし');
      if (this.editing) {
        const button = themedButton(text, this.choose.bind(this, groups, changed));
        row.append(button);
        if (selected) {
          const clear = themedButton(
            '×',
            /**
             * この区間の優先だけ解除する。
             * @param なし
             * @returns なし
             */
            () => {
              this.applyPreference(groups, false);
              changed();
              if (this.canvas) {
                focusToolCanvas(this.canvas);
              }
            },
          );
          labelButton(clear, range + 'の優先を解除');
          row.append(clear);
        }
      } else if (selected) {
        row.textContent = text;
      } else {
        continue;
      }
      section.append(row);
    }
    if (section.childElementCount) {
      const heading = document.createElement('strong');
      heading.textContent = '優先ルート';
      section.prepend(heading);
      actions.append(section);
    }
  }

  /**
   * 地域専用の探索Workerを作る。
   * @param なし
   * @returns Worker
   */
  protected createWorker(): Worker {
    return new Worker(new URL('../map/region-route.worker.ts', import.meta.url), { type: 'module' });
  }
  /**
   * 右ペインで距離優先と時間優先を切り替える。
   * @param doc 対象地域
   * @param changed 画面の更新
   * @returns 探索条件のラジオボタン
   */
  priorityControl(doc: MapDocument, changed: () => void): WaRadioGroup {
    const group = new WaRadioGroup();
    group.className = 'route-priority';
    group.setAttribute('aria-label', '探索条件');
    group.orientation = 'horizontal';
    for (const [value, label] of [
      ['distance', '距離優先'],
      ['time', '時間優先'],
    ]) {
      const radio = new WaRadio();
      radio.value = value;
      radio.textContent = label;
      group.append(radio);
    }
    group.value = this.priority;
    group.addEventListener(
      'change',
      /**
       * 確定後は、実行中の検索も新しい条件でやり直す。
       * @param なし
       * @returns なし
       */
      () => {
        const value = group.value === 'time' ? 'time' : 'distance';
        if (this.priority !== value) {
          this.priority = value;
          if (!this.editing) {
            this.search(doc, changed);
          }
        }
      },
    );
    return group;
  }
}
