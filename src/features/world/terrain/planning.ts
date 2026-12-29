/**
 * @file 地形生成プレビューで地域と仮ルートを操作し、右ペインの計測結果と同期する。
 * @see [ワールド地形生成](../../../../docs/specs/L5/editor.world-terrain.md)
 */
import { InputDialog } from '../../../components/dialog.ts';
import { pressButton, themedButton } from '../../../components/themed-button.ts';
import type { Cell } from '../../../models/map.ts';
import { formatRouteDistance, formatRouteTime } from '../../routing/format.ts';
import type { WorldDocument } from '../model.ts';
import { promptRegion } from '../region-input.ts';
import { measureTrial, type PlannedRegion, type TerrainPlan, type TrialRoute } from './plan.ts';

type Target = PlannedRegion | TrialRoute;
type Hit = { region: PlannedRegion } | { route: TrialRoute; index: number; point?: Cell };
interface Gesture {
  pointer: number;
  origin: Cell;
  hit?: Hit;
  original?: Cell;
}

let modal: InputDialog | undefined;

/** 操作途中の状態は表示中の画面だけに持つ。 */
export class TerrainPlanning {
  private readonly stage: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly toast: HTMLElement;
  private readonly place = themedButton('地域を配置', this.toggle.bind(this, 'region'));
  private readonly connect = themedButton('仮ルート', this.toggle.bind(this, 'route'));
  private readonly measurements = new WeakMap<TrialRoute, HTMLElement>();
  private readonly hits = new WeakMap<Element, Hit>();
  private world?: WorldDocument;
  private tool?: 'region' | 'route';
  private start?: PlannedRegion;
  private selected?: Target;
  private via?: Cell;
  private gesture?: Gesture;
  private timer?: number;

  /**
   * プレビューの上に配置層を重ね、操作を結ぶ。
   * @param root 生成画面
   * @param plan 新規作成中に保持する配置
   * @returns 操作担当
   */
  constructor(
    root: HTMLElement,
    private readonly plan: TerrainPlan,
  ) {
    this.stage = root.querySelector('.terrain-stage')!;
    this.overlay = root.querySelector('.terrain-overlay')!;
    this.panel = root.querySelector('.terrain-list')!;
    this.toast = root.querySelector('.terrain-map .toast')!;
    root.querySelector('.terrain-tools')!.append(this.place, this.connect);
    this.place.disabled = this.connect.disabled = true;
    this.stage.addEventListener('pointerdown', this.down.bind(this));
    this.stage.addEventListener('pointermove', this.move.bind(this));
    this.stage.addEventListener('pointerup', this.up.bind(this));
    this.stage.addEventListener('lostpointercapture', this.cancelDrag.bind(this));
  }

  /**
   * 既存候補の復元時と再生成の成功時にだけ表示を同期する。
   * @param world 表示したワールド
   * @param replace 新たに生成したか
   * @returns なし
   */
  show(world: WorldDocument, replace: boolean): void {
    if (replace) {
      this.plan.clear();
      this.dispose();
      this.toast.hidden = true;
    }
    this.world = world;
    this.select();
  }

  /**
   * 地域がある場合に再生成による破棄を確認する。
   * @param なし
   * @returns 生成してよいか
   */
  async confirmReset(): Promise<boolean> {
    const objects = this.plan.routes.length ? '地域と仮ルート' : '地域';
    return !!(await (modal ??= new InputDialog()).open(
      '地形を再生成',
      [],
      `地形を再生成すると、配置した${objects}がすべて消えます。この操作は元に戻せません。`,
      undefined,
      '再生成',
    ));
  }

  /**
   * 入力中の操作を一段戻す。
   * @param なし
   * @returns この画面で取消を処理したか
   */
  escape(): boolean {
    if (this.gesture) {
      this.cancelDrag();
    } else if (this.start) {
      this.start = undefined;
      this.render();
    } else if (this.tool || this.selected) {
      this.select();
    } else {
      return false;
    }
    this.stage.focus({ preventScroll: true });
    return true;
  }

  /**
   * 通知のタイマーを解除する。
   * @param なし
   * @returns なし
   */
  dispose(): void {
    window.clearTimeout(this.timer);
  }

  /**
   * 地図の操作を妨げず、描画領域の下部に短時間表示する。
   * @param text 通知
   * @param error 配置できない理由か
   * @returns なし
   */
  private notify(text: string, error = true): void {
    this.dispose();
    this.toast.textContent = text;
    this.toast.hidden = false;
    this.toast.classList.toggle('error', error);
    this.timer = window.setTimeout(
      /**
       * 表示時間を終えた通知を隠す。
       * @param なし
       * @returns なし
       */
      () => {
        this.toast.hidden = true;
      },
      4000,
    );
  }

  /**
   * 操作待ちと通常選択を切り替える。
   * @param tool 押されたツール
   * @returns なし
   */
  private toggle(tool: 'region' | 'route'): void {
    this.tool = this.tool === tool ? undefined : tool;
    this.selected = undefined;
    this.start = undefined;
    this.via = undefined;
    this.render();
    this.stage.focus({ preventScroll: true });
  }

  /**
   * 操作を確定し、対象を選択して通常状態へ戻す。
   * @param target 地域または仮ルート
   * @param point 選択する経由点
   * @returns なし
   */
  private select(target?: Target, point?: Cell): void {
    this.tool = undefined;
    this.start = undefined;
    this.selected = target;
    this.via = point;
    this.render();
    this.panel.querySelector('.terrain-item-actions')?.scrollIntoView({ block: 'nearest' });
  }

  /**
   * ポインター位置を基準セル座標に直す。
   * @param event ポインター入力
   * @returns 端数を含む位置
   */
  private location(event: PointerEvent): Cell {
    const rect = this.overlay.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) * this.world!.cols) / rect.width,
      y: ((event.clientY - rect.top) * this.world!.rows) / rect.height,
    };
  }

  /**
   * 地点のつかみ位置を保って移動先をセル中央へ合わせる。
   * @param event ポインター入力
   * @param drag 操作開始時の値
   * @returns 図面外なら未定義
   */
  private destination(event: PointerEvent, drag: Gesture): Cell | undefined {
    const at = this.location(event);
    const x = Math.floor(at.x + ((drag.original?.x ?? drag.origin.x) - drag.origin.x));
    const y = Math.floor(at.y + ((drag.original?.y ?? drag.origin.y) - drag.origin.y));
    if (x >= 0 && y >= 0 && x < this.world!.cols && y < this.world!.rows) {
      return { x: x + 0.5, y: y + 0.5 };
    }
  }

  /**
   * 背景と中ボタンはプレビューのパンに任せ、配置・選択とドラッグだけを受け取る。
   * @param event 押下
   * @returns なし
   */
  private down(event: PointerEvent): void {
    if (!this.world || event.button !== 0 || !event.isPrimary || this.gesture || !(event.target instanceof Element)) {
      return;
    }
    const hit = this.hits.get(event.target);
    if (!this.tool && !hit) {
      if (this.selected) {
        this.select();
      }
      return;
    }
    if (!hit && !event.target.closest('.terrain-surface')) {
      return;
    }
    event.preventDefault();
    this.stage.focus({ preventScroll: true });
    this.stage.setPointerCapture(event.pointerId);
    const point = hit && ('region' in hit ? hit.region : hit.point);
    const original = point && !this.tool ? { x: point.x, y: point.y } : undefined;
    this.gesture = { pointer: event.pointerId, origin: this.location(event), hit, original };
  }

  /**
   * 移動中も端点を共有する全経路の距離を更新する。
   * @param event 移動
   * @returns なし
   */
  private move(event: PointerEvent): void {
    const drag = this.gesture;
    if (!drag || drag.pointer !== event.pointerId || !drag.original || !drag.hit) {
      return;
    }
    const point = 'region' in drag.hit ? drag.hit.region : drag.hit.point!;
    const at = this.destination(event, drag);
    if (at && (point.x !== at.x || point.y !== at.y)) {
      Object.assign(point, at);
      this.draw();
      for (const route of this.plan.routes) {
        if (route.start === point || route.end === point || route.via.includes(point)) {
          this.measurements.get(route)!.textContent = this.measurement(route);
        }
      }
    }
  }

  /**
   * ポインターの中断またはEscapeで移動前の位置を復元する。
   * @param なし
   * @returns なし
   */
  private cancelDrag(): void {
    const drag = this.gesture;
    if (!drag) {
      return;
    }
    this.gesture = undefined;
    if (drag.hit && drag.original) {
      Object.assign('region' in drag.hit ? drag.hit.region : drag.hit.point!, drag.original);
      this.render();
    }
    if (this.stage.hasPointerCapture(drag.pointer)) {
      this.stage.releasePointerCapture(drag.pointer);
    }
  }

  /**
   * 図面外と近すぎる地域への移動を拒否し、配置または経由点の編集を確定する。
   * @param event 解放
   * @returns なし
   */
  private up(event: PointerEvent): void {
    const drag = this.gesture;
    if (!drag || drag.pointer !== event.pointerId) {
      return;
    }
    const at = this.destination(event, drag);
    if (!at) {
      this.cancelDrag();
      return;
    }
    const hit = drag.hit;
    if (drag.original && hit) {
      if ('route' in hit && this.hasVertex(hit.route, at, hit.point)) {
        this.cancelDrag();
        return;
      }
      if ('region' in hit && !this.plan.available(at, hit.region)) {
        this.cancelDrag();
        this.notify('配置先から1基準セル以内に地域があります。');
        return;
      }
      Object.assign('region' in hit ? hit.region : hit.point!, at);
    }
    this.gesture = undefined;
    if (this.tool === 'region') {
      if (!this.plan.available(at)) {
        this.notify('配置先から1基準セル以内に地域があります。');
      } else {
        void this.editRegion(at);
      }
    } else if (hit && 'region' in hit) {
      this.chooseRegion(hit.region);
    } else if (hit && !this.tool) {
      const { route, index, point } = hit;
      if (point || this.selected !== route) {
        this.select(route, point);
      } else if (!this.hasVertex(route, at)) {
        route.via.splice(index, 0, at);
        this.select(route, at);
      }
    }
  }

  /**
   * 同じ位置に経由点を重ねて、選択や移動ができなくなることを防ぐ。
   * @param route 編集する仮ルート
   * @param at 配置候補
   * @param moving 移動中の経由点
   * @returns 他の頂点と一致するか
   */
  private hasVertex(route: TrialRoute, at: Cell, moving?: Cell): boolean {
    for (const point of [route.start, ...route.via, route.end]) {
      if (point !== moving && point.x === at.x && point.y === at.y) {
        return true;
      }
    }
    return false;
  }

  /**
   * 地域を選択するか、仮ルートの端点を確定する。
   * @param region 地域
   * @returns なし
   */
  private chooseRegion(region: PlannedRegion): void {
    if (this.tool !== 'route') {
      this.select(region);
      return;
    }
    const start = this.start;
    if (!start || start === region) {
      this.start = start ? undefined : region;
      this.render();
      return;
    }
    for (const route of this.plan.routes) {
      if ((route.start === start && route.end === region) || (route.start === region && route.end === start)) {
        this.select(route);
        return;
      }
    }
    const route = { start, end: region, via: [] };
    this.plan.routes.push(route);
    this.select(route);
  }

  /**
   * 通常の空白地域と同じ入力条件で地域の名前と寸法を決める。
   * @param at 地点
   * @param region 設定を変更する場合の地域
   * @returns 完了
   */
  private async editRegion(at: Cell, region?: PlannedRegion): Promise<void> {
    try {
      const values = await promptRegion((modal ??= new InputDialog()), region);
      if (!values) {
        return;
      }
      if (region) {
        Object.assign(region, values);
        this.select(region);
      } else {
        const item = { ...at, ...values };
        if (this.plan.add(item)) {
          this.notify('作品作成後も、地域の追加や地形の編集ができます。', false);
        }
        this.select(item);
      }
    } catch (error) {
      this.notify(error instanceof Error ? error.message : '地域を配置できませんでした。');
    } finally {
      this.stage.focus({ preventScroll: true });
    }
  }

  /**
   * 地域と接続する仮ルート、または選択した仮ルートだけを取り除く。
   * @param item 削除対象
   * @returns 完了
   */
  private async remove(item: Target): Promise<void> {
    if ('name' in item) {
      const connected = this.plan.routes.some(
        /**
         * この地域を端点に使っているか調べる。
         * @param route 経路
         * @returns 接続しているか
         */
        route => route.start === item || route.end === item,
      );
      if (
        !(await (modal ??= new InputDialog()).open(
          '地域を削除',
          [],
          connected ? 'この地域に接続する仮ルートも削除します。' : item.name,
          undefined,
          '削除',
        ))
      ) {
        return;
      }
      this.plan.remove(item);
    } else {
      this.plan.routes.splice(this.plan.routes.indexOf(item), 1);
    }
    this.select();
    this.stage.focus({ preventScroll: true });
  }

  /**
   * 地点と経由点を倍率にかかわらず同じ大きさで描く。
   * @param at 地点
   * @param hit 選択時の対象
   * @param selected 強調するか
   * @returns なし
   */
  private marker(at: Cell, hit: Hit, selected: boolean): void {
    const mark = document.createElement('span');
    mark.className = 'region' in hit ? 'terrain-pin' : 'terrain-via';
    mark.classList.toggle('active', selected);
    mark.style.left = (100 * at.x) / this.world!.cols + '%';
    mark.style.top = (100 * at.y) / this.world!.rows + '%';
    if ('region' in hit) {
      const text = document.createElement('span');
      text.textContent = mark.title = hit.region.name;
      if (at.x > this.world!.cols * 0.75) {
        text.className = 'left';
      }
      mark.append(text);
    }
    this.hits.set(mark, hit);
    this.overlay.append(mark);
  }

  /**
   * 倍率変更時に画像と同じ比率で動く線と記号を重ねる。
   * @param なし
   * @returns なし
   */
  private draw(): void {
    this.overlay.replaceChildren();
    if (!this.world) {
      return;
    }
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    this.overlay.append(svg);
    for (const route of this.plan.routes) {
      let prev: Cell = route.start;
      for (const [index, next] of [...route.via, route.end].entries()) {
        const line = document.createElementNS(ns, 'line');
        line.setAttribute('x1', (100 * prev.x) / this.world.cols + '%');
        line.setAttribute('y1', (100 * prev.y) / this.world.rows + '%');
        line.setAttribute('x2', (100 * next.x) / this.world.cols + '%');
        line.setAttribute('y2', (100 * next.y) / this.world.rows + '%');
        line.classList.toggle('active', route === this.selected);
        const target = line.cloneNode() as SVGLineElement;
        target.setAttribute('class', 'terrain-line-hit');
        svg.append(line, target);
        this.hits.set(target, { route, index });
        prev = next;
      }
      if (route === this.selected) {
        for (const [index, point] of route.via.entries()) {
          this.marker(point, { route, index, point }, point === this.via);
        }
      }
    }
    for (const region of this.plan.regions) {
      this.marker(region, { region }, this.selected === region || this.start === region);
    }
  }

  /**
   * 地域や経由点の移動中も一覧の他の項目を作り直さずに表示値を求める。
   * @param route 対象の仮ルート
   * @returns 距離と標準徒歩の所要時間
   */
  private measurement(route: TrialRoute): string {
    const { meters, minutes } = measureTrial(route, this.world!.cellKilometers);
    return `${formatRouteDistance(meters)}　徒歩${formatRouteTime(minutes)}`;
  }

  /**
   * 更新した名称・計測結果と選択中の項目の操作を表示する。
   * @param なし
   * @returns なし
   */
  private details(): void {
    const items = document.createDocumentFragment();
    for (const item of [...this.plan.regions, ...this.plan.routes]) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'terrain-row';
      row.setAttribute('aria-pressed', String(this.start === item || this.selected === item));
      const title = document.createElement('span');
      const summary = document.createElement('small');
      if ('name' in item) {
        title.textContent = item.name;
        summary.textContent = `${item.cols} × ${item.rows} セル`;
      } else {
        title.textContent = item.start.name + ' → ' + item.end.name;
        summary.textContent = this.measurement(item);
        this.measurements.set(item, summary);
      }
      title.title = title.textContent;
      row.append(title, summary);
      row.addEventListener(
        'click',
        /**
         * 一覧からも小さな地図上の地域や重なった仮ルートを選べるようにする。
         * @param なし
         * @returns なし
         */
        () => {
          if ('name' in item) {
            this.chooseRegion(item);
          } else {
            this.select(item);
          }
          this.stage.focus({ preventScroll: true });
        },
      );
      items.append(row);
      if (this.selected !== item) {
        continue;
      }
      const actions = document.createElement('div');
      actions.className = 'terrain-item-actions';
      if ('name' in item) {
        actions.append(themedButton('地域の設定', this.editRegion.bind(this, item, item)));
      } else if (this.via) {
        const point = this.via;
        actions.append(
          themedButton(
            '経由点を削除',
            /**
             * 選択した経由点を外して前後を直線でつなぐ。
             * @param なし
             * @returns なし
             */
            () => {
              item.via.splice(item.via.indexOf(point), 1);
              this.select(item);
              this.stage.focus({ preventScroll: true });
            },
          ),
        );
      }
      actions.append(themedButton('name' in item ? '地域を削除' : '仮ルートを削除', this.remove.bind(this, item)));
      items.append(actions);
    }
    this.panel.replaceChildren(items);
  }

  /**
   * ツールの状態、表示と選択結果をそろえる。
   * @param なし
   * @returns なし
   */
  private render(): void {
    this.place.disabled = !this.world;
    this.connect.disabled = this.plan.regions.length < 2;
    pressButton(this.place, this.tool === 'region');
    pressButton(this.connect, this.tool === 'route');
    this.overlay.classList.toggle('placing', !!this.tool);
    this.draw();
    this.details();
  }
}
