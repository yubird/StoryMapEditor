/**
 * @file 光源の一覧と設定の編集を管理する。
 * @see [アプリの画面とメニュー](../../../docs/specs/L4/ui.application-menu.md)
 */
import type { Cell, CellKey, MapDocument } from '../../models/map.ts';
import { layoutLevelCells } from '../floorplan/connection-layout.ts';
import { connectionLevels, floorAt } from '../floorplan/floors.ts';
import { supportsStairs } from '../brush/terrain-brush.ts';
import { key } from '../../utils/grid.ts';
import type { Floorplan, LevelConnection, PlanFixture, PlanWall } from '../floorplan/model.ts';
import { pickLightPreset } from './picker.ts';
import { inspectorSelection } from '../../components/inspector-details.ts';
import { themedButton } from '../../components/themed-button.ts';
import { element } from '../../utils/element.ts';
import {
  candidate,
  ledBrightnessLabel,
  lightPointer,
  fixtureOverlapsMount,
  placementIssue,
  standard,
  type Candidate,
  type Light,
  type Mount,
  type Preset,
  type Setting,
} from './model.ts';
import { FIXTURE_CEILING_HEIGHT_CM } from '../fixture-presets/model.ts';

import { drawLightMarker } from './marker.ts';

type View = MapDocument | Floorplan;
/**
 * 光源の右ペインに表示する設定値をまとめる。
 * @param item 設定
 * @returns 表示文字列
 */
function details(item: Setting): string {
  const height = (item.height ?? FIXTURE_CEILING_HEIGHT_CM) + ' cm';
  return '設置面：' + item.surface + '　高さ：' + height + '　明るさの目安：' + ledBrightnessLabel(item.watts);
}

/**
 * 選択した設置面の取り付け情報だけを配置光源に保持する。
 * @param setting 適用する設定
 * @param target 設置候補
 * @returns 配置確定時の形状
 */
function lightMount(setting: Setting, target: Candidate): Mount & { height?: number } {
  const mount: Mount & { height?: number } = { cell: target.cell, edges: [], insets: {} };
  if (setting.surface === '天井') {
    mount.height = target.ceilingHeightCm ?? FIXTURE_CEILING_HEIGHT_CM;
  }
  if (setting.surface === '壁・塀') {
    mount.edges = [...target.edges];
    for (const edge of mount.edges) {
      mount.insets[edge] = target.insets[edge];
    }
    if (target.capCenter) {
      mount.capCenter = target.capCenter;
    }
  }
  return mount;
}

/** 作品を開いている間の光源ツールの状態と編集操作。 */
export class LightEditor {
  /**
   * 一時的に表示するツールを含めて光源の表示状態を返す。
   * @param erasing 消去対象か
   * @returns 表示中か
   */
  visible(erasing: boolean): boolean {
    return this.active || this.shown || this.pasting || erasing;
  }
  active = false;
  shown = false;
  selected?: Light;
  copied?: Setting;
  pasting = false;
  dragging = false;
  preview?: Candidate;
  presets: Preset[] = [{ ...standard }];
  private work = '';
  private diagram = '';

  /**
   * 編集施設の各階を参照する。
   * @param root 編集施設の1階
   * @param view 現在の図面
   * @param beginEdit 履歴を確定する処理を準備する
   * @param preparePlacement 設置先の天井高を更新する処理
   * @returns 光源エディタ
   */
  constructor(
    private readonly root: () => Floorplan | undefined,
    private readonly view: () => View,
    private readonly beginEdit: () => () => void,
    private readonly preparePlacement: () => Promise<boolean> | undefined,
  ) {}

  /**
   * 予告と確定に共通する設置候補を作る。
   * @param view 図面
   * @param at 分割座標
   * @returns 設置候補
   */
  candidate(view: View, at: Cell): Candidate {
    return candidate(view, at, 'walls' in view ? this.root() : undefined);
  }

  /**
   * 段差を描く範囲に既設光源があるか確認する。
   * @param view 図面
   * @param cells 対象範囲
   * @returns 拒否理由または空文字
   */
  terrainStairIssue(view: View, cells: CellKey[]): string {
    const lights = view.lights;
    if (!lights?.length) {
      return '';
    }
    const area = new Set(cells);
    for (const light of lights) {
      const at = key(light.cell.x, light.cell.y);
      if (area.has(at) && supportsStairs(view.paint[at])) {
        return '光源に重なる位置には段差を配置できません。';
      }
    }
    return '';
  }

  /**
   * 接続両端の占有セルに光源があるか確認する。
   * @param root 施設の1階
   * @param connection 階層接続案
   * @returns 拒否理由または空文字
   */
  connectionIssue(root: Floorplan, connection: LevelConnection): string {
    for (const level of connectionLevels(connection)) {
      const floor = floorAt(root, level);
      if (!floor) {
        continue;
      }
      const lights = floor.lights;
      if (!lights?.length) {
        continue;
      }
      const cells = new Set(layoutLevelCells(connection, level, root.division));
      for (const light of lights) {
        if (cells.has(key(light.cell.x, light.cell.y))) {
          return '光源に重なる位置には階段・梯子を配置できません。';
        }
      }
    }
    return '';
  }

  /**
   * 表示中の作品・図面を同期する。
   * @param work 作品セッション
   * @param diagram 地域・階のキー
   * @returns なし
   */
  sync(work: string, diagram: string): void {
    if (this.work !== work) {
      this.work = work;
      this.presets = [{ ...standard }];
      this.copied = undefined;
      this.diagram = '';
    }
    if (this.diagram !== diagram) {
      this.diagram = diagram;
      this.reset();
    }
    if (this.selected) {
      this.selected = this.list().find(
        /**
         * 履歴復元後の光源を参照する。
         * @param item 配置光源
         * @returns 同一の光源か
         */
        item => item.id === this.selected?.id,
      );
    }
  }
  /**
   * 未確定の光源移動・貼り付けだけを取り消す。
   * @param なし
   * @returns なし
   */
  cancelPlacement(): void {
    this.dragging = false;
    this.pasting = false;
    this.preview = undefined;
  }
  /**
   * ツール固有の一時状態を解除する。
   * @param なし
   * @returns なし
   */
  reset(): void {
    this.active = false;
    this.selected = undefined;
    this.preview = undefined;
    this.dragging = false;
    this.pasting = false;
  }
  /**
   * 現在図面の光源を取得する。
   * @param なし
   * @returns 配置済みの光源
   */
  private list(): Light[] {
    return this.view().lights ?? [];
  }
  /**
   * 既設壁灯を覆う建具か調べる。
   * @param fixture 建具案
   * @param wall 親壁
   * @param division 分割数
   * @returns 重なるか
   */
  fixtureBlocked(fixture: PlanFixture, wall: PlanWall, division: number): boolean {
    return this.list().some(
      /**
       * 壁灯の取り付け区間を照合する。
       * @param light 既設光源
       * @returns 建具に重なるか
       */
      light => light.surface === '壁・塀' && fixtureOverlapsMount(light, fixture, wall, division),
    );
  }

  /**
   * 確定した設定のコピーを候補位置に置く。
   * @param setting 選んだ設定
   * @param target 設置位置
   * @returns なし
   */
  private place(setting: Setting, target: Candidate): void {
    const light: Light = {
      name: setting.name,
      watts: setting.watts,
      surface: setting.surface,
      height: setting.height,
      id: crypto.randomUUID(),
      ...lightMount(setting, target),
    };
    const commit = this.beginEdit();
    (this.view().lights ??= []).push(light);
    this.selected = light;
    this.pasting = false;
    this.preview = undefined;
    commit();
  }
  /**
   * 位置を押して選択・配置・消去する。
   * @param view 図面
   * @param at ポインタ
   * @param selecting 選択ツール
   * @param erasing 消しゴム
   * @param notify エラー通知
   * @param refresh 選択確定後の再描画
   * @returns 操作したか、貼付の確定を待つ場合は完了通知
   */
  down(
    view: View,
    at: Cell,
    selecting: boolean,
    erasing: boolean,
    notify: (text: string, error: boolean) => void,
    refresh: () => void,
  ): boolean | Promise<void> {
    if (erasing || !(this.active || this.pasting || (selecting && this.shown))) {
      this.selected = undefined;
      return false;
    }
    const target = this.candidate(view, at);
    const found = this.list().find(
      /**
       * セル内の光源を選ぶ。
       * @param item 光源
       * @returns 一致するか
       */
      item => item.cell.x === target.cell.x && item.cell.y === target.cell.y,
    );
    if (found && !this.pasting) {
      this.selected = found;
      this.dragging = true;
      this.preview = undefined;
      return true;
    }
    this.selected = undefined;
    if (!(this.active || this.pasting)) {
      return false;
    }
    const copied = this.pasting ? this.copied : undefined;
    const ready = this.prepareCeiling(view, copied);
    if (ready) {
      const placement = ready.then(
        /**
         * 更新後の候補で配置する。
         * @param ok 判定成功
         * @returns なし
         */
        ok => {
          if (ok) {
            this.offer(this.candidate(this.view(), at), copied, notify, refresh);
          }
        },
      );
      if (copied) {
        return placement;
      }
    } else {
      this.offer(target, copied, notify, refresh);
    }
    return true;
  }

  /**
   * 天井の設置面を使う可能性がある操作だけに限定する。
   * @param view 対象図面
   * @param fixed 移動・貼付時の固定設定
   * @returns 所属判定が必要なときだけ完了待ち
   */
  private prepareCeiling(view: View, fixed?: Setting): Promise<boolean> | undefined {
    if (!('walls' in view)) {
      return;
    }
    const ceiling = fixed
      ? fixed.surface === '天井'
      : this.presets.some(
          /**
           * 天井設置を選べるか調べる。
           * @param preset 候補
           * @returns 天井灯か
           */
          preset => preset.surface === '天井',
        );
    if (ceiling) {
      return this.preparePlacement();
    }
  }

  /**
   * 設置先の判定結果でコピーを配置するか、プリセットを選ぶ。
   * @param target 設置先
   * @param copied コピー設定
   * @param notify エラー通知
   * @param refresh 描画更新
   * @returns なし
   */
  private offer(
    target: Candidate,
    copied: Setting | undefined,
    notify: (text: string, error: boolean) => void,
    refresh: () => void,
  ): void {
    const issue = copied ? placementIssue(copied, target) : target.issue;
    if (issue) {
      notify(issue, true);
      return;
    }
    if (copied) {
      this.place(copied, target);
    } else {
      pickLightPreset(
        '光源を設置',
        this.presets,
        target,
        /**
         * 選んだ設定で配置する。
         * @param preset 選択値
         * @returns なし
         */
        preset => {
          this.place(preset, target);
          refresh();
        },
      );
    }
  }
  /**
   * ドラッグ先に移動する。
   * @param view 図面
   * @param at ポインタ
   * @param notify エラー通知
   * @returns 設置先の判定と移動の完了
   */
  async drop(view: View, at: Cell, notify: (text: string, error: boolean) => void): Promise<void> {
    let light = this.selected;
    const moving = this.preview;
    this.dragging = false;
    this.preview = undefined;
    if (light && moving) {
      const ready = this.prepareCeiling(view, light);
      if (ready) {
        if (!(await ready) || this.selected?.id !== light.id) {
          return;
        }
        light = this.selected;
        view = this.view();
      }
      const target = this.candidate(view, at);
      const issue = placementIssue(light, target);
      if (issue) {
        notify(issue, true);
      } else {
        const commit = this.beginEdit();
        delete light.capCenter;
        Object.assign(light, lightMount(light, target));
        commit();
      }
    }
  }
  /**
   * 選択中の光源を消す。
   * @param なし
   * @returns なし
   */
  remove(): void {
    const lights = this.list();
    const index = this.selected ? lights.indexOf(this.selected) : -1;
    if (index < 0) {
      return;
    }
    const commit = this.beginEdit();
    lights.splice(index, 1);
    this.selected = undefined;
    commit();
  }
  /**
   * 右ペインの選択と編集欄を更新する。
   * @param view 図面
   * @param refresh 再描画
   * @returns なし
   */
  inspect(view: View, refresh: () => void): void {
    if (!(this.selected || this.active)) {
      return;
    }
    if (this.active) {
      element('#brush-controls').hidden = true;
      for (const b of document.querySelectorAll('#map-tools .active,#plan-tools .active')) {
        b.classList.remove('active');
      }
    }
    for (const b of document.querySelectorAll('[data-action="light"]')) {
      b.classList.toggle('active', this.active);
    }
    element('#selection-tool').textContent = this.active ? '設置物 / 光源' : '操作 / 選択';
    element('#selection-controls').replaceChildren();
    const actions = element('#selection-actions');
    actions.replaceChildren();
    element('#named-palette-panel').replaceChildren();
    const light = this.selected;
    if (!light) {
      element('#selection-info').textContent = '選択されていません';
      return;
    }
    inspectorSelection(element('#selection-info'), '光源', light.name, undefined, details(light));
    actions.append(
      themedButton('光源を編集', this.edit.bind(this, view, light, refresh)),
      themedButton(
        '光源を削除',
        /**
         * 選択した光源を削除する。
         * @param なし
         * @returns なし
         */
        () => {
          this.remove();
          refresh();
        },
      ),
    );
  }
  /**
   * 一覧から適合する設定を選び適用する。
   * @param view 図面
   * @param light 対象
   * @param refresh 再描画
   * @returns 一覧表示の準備完了
   */
  private async edit(view: View, light: Light, refresh: () => void): Promise<void> {
    const ready = this.prepareCeiling(view);
    if (ready) {
      if (!(await ready) || this.selected?.id !== light.id) {
        return;
      }
      light = this.selected;
      view = this.view();
    }
    const target = this.candidate(view, lightPointer(light));
    pickLightPreset(
      '光源を編集',
      this.presets,
      target,
      /**
       * 設定だけを上書きする。
       * @param p 選んだプリセット
       * @returns なし
       */
      p => {
        const commit = this.beginEdit();
        delete light.capCenter;
        Object.assign(
          light,
          { name: p.name, surface: p.surface, height: p.height, watts: p.watts },
          lightMount(p, target),
        );
        commit();
        refresh();
      },
    );
  }
  /**
   * 現在図面の光源と配置候補を描く。
   * @param ctx 描画先
   * @param origin 原点
   * @param step 分割幅
   * @param erasing 消去対象か
   * @returns なし
   */
  draw(ctx: CanvasRenderingContext2D, origin: Cell, step: number, erasing: boolean): void {
    const status = element('#light-guide-status');
    status.hidden = true;
    if (!this.visible(erasing)) {
      return;
    }
    for (const item of this.list()) {
      drawLightMarker(ctx, origin, step, item, item === this.selected ? 'selected' : 'normal');
    }
    if (this.preview && (this.active || this.pasting || this.dragging)) {
      const fixed = this.pasting ? this.copied : this.dragging ? this.selected : undefined;
      const issue = fixed ? placementIssue(fixed, this.preview) : this.preview.issue;
      if (issue) {
        status.textContent = issue;
        status.hidden = false;
      }
      const hoveringLight = this.list().some(
        /**
         * その場で選択可能な既設光源か。
         * @param light 光源
         * @returns 同じセルか
         */
        light => light.cell.x === this.preview!.cell.x && light.cell.y === this.preview!.cell.y,
      );
      if (!hoveringLight || this.dragging || this.pasting) {
        drawLightMarker(
          ctx,
          origin,
          step,
          { ...this.preview, edges: fixed && fixed.surface !== '壁・塀' ? [] : this.preview.edges },
          issue ? 'invalid' : 'valid',
        );
      }
    }
  }
}
