/**
 * @file 建具の高さと天井高の不整合を確認する。
 * @see [建具](../../../docs/specs/L5/editor.fixtures.md)
 */
import type { InputDialog } from '../../components/dialog.ts';
import { themedButton } from '../../components/themed-button.ts';
import type { FixtureConfirmation } from '../../features/fixture-presets/confirmation.ts';
import { placementDimensions, type PresetCollection } from '../../features/fixture-presets/model.ts';
import { fixtureHeightIssues, type FixtureHeightIssue } from '../../features/floorplan/buildings.ts';
import { fixtureOffsets } from '../../features/floorplan/document.ts';
import { allFloors, floorAt } from '../../features/floorplan/floors.ts';
import type { Floorplan, PlanFixture } from '../../features/floorplan/model.ts';
import type { Cell } from '../../models/map.ts';
import { position } from '../../utils/grid.ts';

interface ReviewHost {
  dialog: InputDialog;
  refresh(): void;
  centerFixture(at: Cell): void;
  fixturePresets(): PresetCollection | undefined;
  openFixturePresets(): void;
  presetBusy(): boolean;
  allowReviewFinish(): Promise<boolean>;
}
interface Target extends FixtureHeightIssue {
  floor: Floorplan;
  fixture: PlanFixture;
  at: Cell;
}

/**
 * 保存や範囲確定の前に全階の超過を確認する。
 * @param root 判定する間取り
 * @returns 超過があるか
 */
export function exceedsCeiling(root: Floorplan): boolean {
  for (const floor of allFloors(root)) {
    if (fixtureHeightIssues(root, floor).length) {
      return true;
    }
  }
  return false;
}

/**
 * 階別の件数をまとめる。
 * @param targets 天井を超えた建具
 * @returns 階別件数
 */
function counts(targets: Target[]): string {
  const levels = new Map<string, number>();
  for (const { floor } of targets) {
    levels.set(floor.level, (levels.get(floor.level) ?? 0) + 1);
  }
  const lines = [];
  for (const [level, count] of levels) {
    lines.push(level + 'に' + count + '件');
  }
  return lines.join('、');
}

/**
 * 個別の超過を表示する。
 * @param item 対象
 * @returns 所在階と実寸
 */
function details(item: Target): string {
  return (
    item.floor.level +
    'の' +
    (item.kind === 'window' ? '窓' : '戸') +
    '　上端' +
    item.topCm +
    'cm／天井高' +
    item.ceilingCm +
    'cm（' +
    (item.topCm - item.ceilingCm) +
    'cm超過）'
  );
}

/** 下書きの対象建具だけを編集し、全階を再検証する。 */
export class FixtureReview {
  private targets: Target[] = [];
  private index = 0;
  private finish?: (accepted: boolean) => void;

  /**
   * 画面と下書きを受け取る。
   * @param root 下書き
   * @param editor 階切替先
   * @param host 画面操作
   * @param confirmation 建具設定
   * @returns 確認画面
   */
  constructor(
    readonly root: Floorplan,
    private editor: { activeLevel: Floorplan['level'] },
    private host: ReviewHost,
    private confirmation: FixtureConfirmation,
  ) {}

  /**
   * 新規に開く建具設定の初期表示を現在の対象に合わせる。
   * @param なし
   * @returns 表示対象の建具
   */
  get presetTarget(): FixtureHeightIssue | undefined {
    const target = this.targets[this.index];
    return target?.floor.level === this.editor.activeLevel ? target : undefined;
  }

  /**
   * 階と親壁を含む対象一覧を更新する。
   * @param なし
   * @returns 残件数
   */
  private scan(): number {
    this.targets = [];
    for (const floor of allFloors(this.root)) {
      const n = floor.division;
      for (const issue of fixtureHeightIssues(this.root, floor)) {
        const fixture = floor.fixtures.find(
          /**
           * 当該階の建具を取得する。
           * @param f 建具
           * @returns 対象か
           */
          f => f.id === issue.fixtureId,
        )!;
        const wall = floor.walls.find(
          /**
           * 親壁を探す。
           * @param w 壁
           * @returns 一致か
           */
          w => w.id === fixture.parentId,
        )!;
        const origin = position(wall.start, n);
        const a = position(fixture.start, n);
        const b = position(fixture.end, n);
        const at = { x: (origin.x + (a.x + b.x) / 2) / n, y: (origin.y + (a.y + b.y) / 2) / n };
        this.targets.push({ ...issue, floor, fixture, at });
      }
    }
    return this.targets.length;
  }

  /**
   * 超過の解消方法を選び、再確認または取消まで待つ。
   * @param なし
   * @returns 下書きを確定可能か
   */
  async open(): Promise<boolean> {
    if (!this.scan()) {
      return true;
    }
    const count = this.targets.length;
    const summary = '天井高に収まらない建具が' + count + '件あります。\n' + counts(this.targets);
    const answer = await this.host.dialog.open(
      '建具の高さを確認',
      [],
      summary + '\n' + details(this.targets[0]),
      undefined,
      { submit: '確認する', secondary: '対象の建具をすべて取り除く' },
    );
    if (!answer) {
      return false;
    }
    if (answer.secondary) {
      const names = this.targets.map(details);
      const confirmed = await this.host.dialog.open(
        '建具を取り除く',
        [],
        counts(this.targets) + '\n' + names.join('\n') + '\n対象の建具' + count + '件を取り除きますか？',
        undefined,
        '取り除く',
      );
      if (!confirmed) {
        return false;
      }
      for (const target of this.targets) {
        this.remove(target);
      }
      if (!this.scan()) {
        return true;
      }
    }
    return new Promise<boolean>(
      /**
       * 確認中の下書きだけを操作対象にする。
       * @param resolve 確認結果
       * @returns なし
       */
      resolve => {
        this.finish = resolve;
        this.show(0);
      },
    );
  }

  /**
   * 対象の階に切り替えて画面の中央に表示する。
   * @param index 移動先の通番
   * @returns なし
   */
  private show(index: number): void {
    const length = this.targets.length;
    this.index = length ? (index + length) % length : 0;
    const current = this.targets[this.index];
    if (current) {
      this.editor.activeLevel = current.floor.level;
    }
    this.host.refresh();
    if (current) {
      this.host.centerFixture(current.at);
    }
    document.querySelector<HTMLCanvasElement>('#map-canvas')!.focus();
  }

  /**
   * 下書きから対象の建具だけを取り除く。
   * @param item 対象
   * @returns なし
   */
  private remove(item: Target): void {
    const fixtures = item.floor.fixtures;
    fixtures.splice(fixtures.indexOf(item.fixture), 1);
  }

  /**
   * 下書き全体の変更を破棄する。
   * @param なし
   * @returns なし
   */
  cancel(): void {
    if (!this.host.presetBusy()) {
      this.finish?.(false);
    }
  }

  /**
   * 階切替、建具変更、再確認を処理する。
   * @param action 操作名
   * @returns 完了
   */
  async action(action: string): Promise<void> {
    if (this.host.presetBusy()) {
      return;
    }
    if (action === 'plan-review-cancel') {
      this.cancel();
      return;
    }
    if (action === 'plan-review-check') {
      if (this.scan()) {
        this.show(0);
      } else if (await this.host.allowReviewFinish()) {
        this.finish?.(true);
      }
      return;
    }
    if (action.startsWith('plan-level-')) {
      const level = action === 'plan-level-b1' ? 0 : Number(action.slice(11));
      const floor = floorAt(this.root, level);
      if (!floor) {
        return;
      }
      const index = this.targets.findIndex(
        /**
         * 階の先頭の超過を探す。
         * @param item 建具
         * @returns 表示階か
         */
        item => item.level === level,
      );
      if (index >= 0) {
        this.show(index);
      } else {
        this.editor.activeLevel = floor.level;
        this.host.refresh();
      }
      return;
    }
    if (action === 'plan-review-prev' || action === 'plan-review-next') {
      this.show(this.index + (action === 'plan-review-next' ? 1 : -1));
      return;
    }
    const target = this.targets[this.index];
    if (!target || target.floor.level !== this.editor.activeLevel) {
      return;
    }
    if (action === 'plan-review-remove') {
      this.remove(target);
    } else if (action === 'plan-review-edit') {
      const presets = this.host.fixturePresets();
      if (!presets) {
        return;
      }
      const { fixture, floor, kind, ceilingCm } = target;
      const range = fixtureOffsets(fixture, floor.division);
      const values = await this.confirmation.open(
        kind,
        [
          {
            configuration: fixture.configuration!,
            ceilingHeightCm: ceilingCm,
            widthMeters: (range.end - range.start) / floor.division,
          },
        ],
        kind === 'door' ? presets.doors : presets.windows,
        true,
      );
      if (values?.openPresets) {
        this.host.openFixturePresets();
        return;
      }
      if (!values?.preset) {
        return;
      }
      fixture.configuration = placementDimensions(kind, values.preset, { ceilingHeightCm: ceilingCm });
      fixture.sourcePresetName = values.preset.name;
    } else {
      return;
    }
    this.scan();
    this.show(this.index);
  }

  /**
   * 右ペインに残件数と現在の建具の操作を表示する。
   * @param actions ボタン欄
   * @param info 情報欄
   * @returns なし
   */
  controls(actions: HTMLElement, info: HTMLElement): void {
    const current = this.targets[this.index];
    const total = this.targets.length;
    const selected = current?.floor.level === this.editor.activeLevel;
    info.style.whiteSpace = 'pre-line';
    info.textContent =
      '残り' + total + '件' + (total ? '\n' + counts(this.targets) : '') + (selected ? '\n' + details(current) : '');
    const panel = document.createElement('section');
    panel.className = 'inspector-actions';
    panel.setAttribute('aria-label', '建具確認モード');
    actions.append(panel);
    /**
     * 確認用の操作を追加する。
     * @param action 識別名
     * @param label 表示名
     * @returns なし
     */
    function button(action: string, label: string): void {
      const control = themedButton(label);
      control.dataset.action = 'plan-review-' + action;
      control.classList.add('side-action');
      panel.append(control);
    }
    if (total) {
      button('prev', '前へ');
      button('next', '次へ');
    }
    if (selected) {
      if (this.host.fixturePresets()) {
        button('edit', '建具を設定');
      }
      button('remove', '建具を取り除く');
    }
    button('check', '再確認');
    button('cancel', 'キャンセル');
  }

  /**
   * 表示中の階の建具に警告を重ねる。
   * @param layer 表示レイヤー
   * @param scale 表示倍率
   * @param ox 原点X
   * @param oy 原点Y
   * @returns なし
   */
  markers(layer: HTMLElement, scale: number, ox: number, oy: number): void {
    layer.replaceChildren();
    for (const [i, item] of this.targets.entries()) {
      if (item.floor.level !== this.editor.activeLevel) {
        continue;
      }
      const x = ox + item.at.x * scale;
      const y = oy + item.at.y * scale;
      if (x < 32 || y < 32 || x > layer.clientWidth || y > layer.clientHeight) {
        continue;
      }
      const mark = document.createElement('button');
      mark.className = 'site-warning fixture-warning';
      mark.setAttribute('aria-label', details(item));
      mark.setAttribute('aria-pressed', String(i === this.index));
      mark.textContent = '⚠';
      mark.style.left = x - 10 + 'px';
      mark.style.top = y - 10 + 'px';
      mark.addEventListener('click', this.show.bind(this, i));
      layer.append(mark);
    }
  }
}
