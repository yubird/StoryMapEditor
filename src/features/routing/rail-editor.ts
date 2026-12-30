/**
 * @file 地域の軌道ルートの駅指定、設定画面、全体選択と右ペインを管理する。
 * @see [ルート設定](../../../docs/specs/L5/editor.route-search.md)
 * @see [線路と駅](../../../docs/specs/L5/editor.track-lines.md)
 */
import type { Field, InputDialog } from '../../components/dialog.ts';
import { themedButton } from '../../components/themed-button.ts';
import type { Cell, Facility, MapDocument } from '../../models/map.ts';
import { shapeAt } from '../canvas/shape-index.ts';
import { walking, type TravelMode } from './travel-mode.ts';
import { RailDraft, type RailRoute } from './rail-draft.ts';
import { RailNetwork, railMeters } from './rail-path.ts';
import { drawRouteStroke, ROUTE_COLOR } from './render.ts';

/** 地域の表示中だけ使う編集状態。線路・駅・通常ルートの選択とは分ける。 */
export class RailEditor {
  private doc?: MapDocument;
  private modes: TravelMode[] = [];
  /**
   * 取得のたびに履歴復元後の地域を参照する。
   * @param なし
   * @returns 確定したルート
   */
  private get routes(): RailRoute[] {
    return this.doc?.railRoutes ?? [];
  }
  private draft?: RailDraft;
  private selected?: RailRoute;

  /**
   * 右ペインと図面の操作を接続する。
   * @param commit 確定した地域のルートを履歴に反映
   * @param dialog 入力画面
   * @param change ツールと選択状態の更新
   * @param update 画面の更新
   * @param status ステータス欄の更新
   * @returns 軌道ルートの操作
   */
  constructor(
    private commit: (routes: RailRoute[]) => void,
    private dialog: InputDialog,
    private change: (editing: boolean) => void,
    private update: () => void,
    private status: (issue?: string) => void,
  ) {}

  /**
   * 地域が変わったら前の下書きと選択を解除する。
   * @param doc 表示中の地域
   * @param modes 作品の移動手段
   * @returns なし
   */
  bind(doc: MapDocument | undefined, modes: readonly TravelMode[]): void {
    if (this.doc !== doc) {
      this.reset();
      this.doc = doc;
    }
    if (this.selected && !this.routes.includes(this.selected)) {
      this.reset();
    }
    this.modes = modes.filter(
      /**
       * 徒歩と未指定の手段を除く。
       * @param mode 移動手段
       * @returns 軌道用か
       */
      mode => mode.id !== walking.id && mode.railEligible === true,
    );
  }

  /**
   * 未登録の場合は操作中のツールを維持する。
   * @param なし
   * @returns 作成可能か
   */
  available(): boolean {
    if (!this.modes.length) {
      this.status('軌道用の移動手段が登録されていません。');
      return false;
    }
    return !!this.doc;
  }

  /**
   * 入力先が軌道ルートかを返す。
   * @param なし
   * @returns 駅を指定中か
   */
  get editing(): boolean {
    return !!this.draft;
  }

  /**
   * 下書きと選択を解除する。
   * @param なし
   * @returns なし
   */
  reset(): void {
    this.draft = undefined;
    this.selected = undefined;
  }

  /**
   * 駅指定を開始する。
   * @param original 再編集するルート。新規なら未指定
   * @returns なし
   */
  start(original?: RailRoute): void {
    if (!this.doc || !this.available()) {
      return;
    }
    this.selected = original;
    this.draft = new RailDraft(new RailNetwork(this.doc), original);
    this.change(true);
  }

  /**
   * 新規は開始待ち、再編集は元の全体選択へ戻す。
   * @param escape キーボードなら開始待ちから選択ツールにも戻る
   * @returns 取消を処理したか
   */
  cancel(escape = false): boolean {
    if (!this.draft) {
      return false;
    }
    if (this.selected || (escape && !this.draft.route.stops.length)) {
      this.draft = undefined;
    } else {
      this.draft.cancel();
    }
    this.change(!!this.draft);
    return true;
  }

  /**
   * 施設形状の内側にある駅だけを拾う。
   * @param at 分割セル座標
   * @returns 対象の駅ID
   */
  private station(at?: Cell): string | undefined {
    if (!this.doc || !at) {
      return;
    }
    const item = shapeAt(this.doc.facilities, at, this.doc.division);
    return item?.kind === 'station' ? item.id : undefined;
  }

  /**
   * 候補が変わった場合だけ描画を要求する。
   * @param at 分割セル座標
   * @returns 候補表示を更新するか
   */
  move(at?: Cell): boolean {
    const before = this.draft?.hover;
    this.draft?.move(this.station(at));
    return before !== this.draft?.hover;
  }

  /**
   * 延伸する端を選ぶか駅を追加し、右クリックなら通過変更・短縮を行う。
   * @param at 分割セル座標
   * @param right 右クリックか
   * @returns なし
   */
  click(at: Cell | undefined, right: boolean): void {
    const id = this.station(at);
    if (!id || !this.draft) {
      return;
    }
    const { stops } = this.draft.route;
    let issue: string | undefined;
    if (right) {
      const index = stops.findIndex(
        /**
         * 対象駅を特定する。
         * @param stop 駅の設定
         * @returns 一致するか
         */
        stop => stop.stationId === id,
      );
      if (index < 0) {
        return;
      }
      issue = this.draft.rightClick(index);
    } else if (this.selected && (stops[0].stationId === id || stops.at(-1)!.stationId === id)) {
      this.draft.extendFrom(stops[0].stationId === id ? 'start' : 'end');
    } else {
      issue = this.draft.add(id);
    }
    this.update();
    this.status(issue);
  }

  /**
   * 参照先の駅名を表示する。
   * @param id 駅ID
   * @returns 駅名
   */
  private name(id: string): string {
    return (
      this.doc?.facilities.find(
        /**
         * 駅を照合する。
         * @param item 配置物
         * @returns 対象の駅か
         */
        item => item.kind === 'station' && item.id === id,
      )?.name ?? id
    );
  }

  /**
   * ルートの設定画面を開く。設定画面だけの取消では駅の指定を変更しない。
   * @param draft 確定候補
   * @returns 処理の完了
   */
  private async configure(draft: RailDraft): Promise<void> {
    const { route } = draft;
    const options: string[] = [];
    let current = 0;
    for (const [i, mode] of this.modes.entries()) {
      options.push(i + 1 + '. ' + mode.name);
      if (mode.id === route.travelModeId) {
        current = i;
      }
    }
    const fields: Field[] = [
      { id: 'name', label: 'ルート名', value: route.name },
      { id: 'mode', label: '移動手段', type: 'select', options, value: options[current] },
      { id: 'minutes', label: '標準停車時間（分）', type: 'number', value: String(route.defaultMinutes), min: 0 },
    ];
    for (const [i, stop] of route.stops.entries()) {
      const label = this.name(stop.stationId);
      if (i === 0 || i === route.stops.length - 1) {
        fields.push({ type: 'heading', id: 'end' + i, label: (i === 0 ? '始発　' : '終着　') + label, value: '' });
      } else {
        fields.push({
          id: 'stop' + i,
          label,
          type: 'select',
          options: ['標準', '個別指定', '通過'],
          value: stop.pass ? '通過' : stop.minutes === undefined ? '標準' : '個別指定',
        });
        fields.push({
          id: 'time' + i,
          label: label + 'の停車時間（分）',
          type: 'number',
          min: 0,
          value: String(stop.minutes ?? route.defaultMinutes),
          showWhen: { id: 'stop' + i, value: '個別指定' },
        });
      }
    }
    const values = await this.dialog.open('軌道ルートの設定', fields);
    if (!values) {
      this.change(!!this.draft);
      return;
    }
    route.name = values.name.trim();
    route.travelModeId = this.modes[options.indexOf(values.mode)]?.id ?? '';
    route.defaultMinutes = Number(values.minutes);
    for (let i = 1; i < route.stops.length - 1; i++) {
      const stop = route.stops[i];
      stop.pass = values['stop' + i] === '通過';
      if (values['stop' + i] === '個別指定') {
        stop.minutes = Number(values['time' + i]);
      } else if (!stop.pass) {
        delete stop.minutes;
      }
    }
    const ids = new Set<string>();
    for (const mode of this.modes) {
      ids.add(mode.id);
    }
    const result = draft.confirm(this.routes, ids);
    if ('issue' in result) {
      let message = result.issue;
      for (const pair of result.conflicts ?? []) {
        message += '　' + this.name(pair.from) + '―' + this.name(pair.to) + '（' + pair.routeName + '）';
      }
      this.draft = draft;
      this.change(true);
      this.status(message);
      return;
    }
    const index = this.selected ? this.routes.indexOf(this.selected) : this.routes.length;
    const next = this.routes.slice();
    next[index] = result.route;
    this.commit(next);
    this.selected = result.route;
    this.draft = undefined;
    this.change(false);
  }

  /**
   * 対象駅に停車するルートから1本を選択する。
   * @param routes 停車するルート
   * @returns 選択完了
   */
  private async choose(routes: RailRoute[]): Promise<void> {
    const options: string[] = [];
    for (const [i, route] of routes.entries()) {
      options.push(i + 1 + '. ' + route.name);
    }
    const values = await this.dialog.open('接続済み軌道ルート', [
      { id: 'route', label: 'ルート名', type: 'select', options, value: options[0] },
    ]);
    if (values) {
      this.selected = routes[options.indexOf(values.route)];
      this.change(false);
    }
  }

  /**
   * 設定だけを編集する。
   * @param なし
   * @returns なし
   */
  private settings(): void {
    if (this.selected && this.doc && this.available()) {
      void this.configure(new RailDraft(new RailNetwork(this.doc), this.selected));
    }
  }

  /**
   * 選択中の1本だけを取り除く。
   * @param なし
   * @returns なし
   */
  private remove(): void {
    if (this.selected) {
      const next = this.routes.slice();
      next.splice(this.routes.indexOf(this.selected), 1);
      this.commit(next);
      this.reset();
      this.change(false);
    }
  }

  /**
   * 右ペインの駅一覧、下書き操作、選択したルートの操作を切り替える。
   * @param info 情報欄
   * @param actions 操作欄
   * @param station 選択中の駅
   * @returns なし
   */
  inspector(info: HTMLElement, actions: HTMLElement, station?: Facility): void {
    const route = this.draft?.route ?? this.selected;
    if (!route || !this.doc) {
      if (station?.kind === 'station') {
        const routes: RailRoute[] = [];
        for (const item of this.routes) {
          for (const stop of item.stops) {
            if (!stop.pass && stop.stationId === station.id) {
              routes.push(item);
              break;
            }
          }
        }
        const button = themedButton('接続済み軌道ルート', this.choose.bind(this, routes));
        button.disabled = routes.length === 0;
        actions.insertBefore(button, actions.querySelector('[data-action=delete]'));
      }
      return;
    }
    info.style.whiteSpace = 'pre-line';
    const labels: string[] = [];
    for (const stop of route.stops) {
      labels.push(this.name(stop.stationId) + (stop.pass ? '（通過）' : ''));
    }
    info.textContent =
      (this.draft ? '軌道ルートの下書き' : route.name) +
      '　' +
      railMeters(this.doc, route.legs).toLocaleString('ja-JP') +
      ' m\n' +
      labels.join(' ― ');
    actions.replaceChildren();
    if (this.draft) {
      const confirm = themedButton('確定', this.configure.bind(this, this.draft));
      confirm.disabled = route.stops.length < 2;
      actions.append(confirm, themedButton('キャンセル', this.cancel.bind(this, false)));
    } else {
      actions.append(
        themedButton('経路を編集', this.start.bind(this, route)),
        themedButton('ルート設定', this.settings.bind(this)),
        themedButton('ルートを削除', this.remove.bind(this)),
      );
    }
  }

  /**
   * 駅名や出入り口を覆わず、駅の塗り自体を切り替えるためのIDを集める。
   * @param なし
   * @returns 経路上の駅と入力候補の集合。ルート選択外は未指定
   */
  highlightedStations(): ReadonlySet<string> | undefined {
    const route = this.draft?.route ?? this.selected;
    if (!route) {
      return;
    }
    const stations = new Set<string>();
    for (const stop of route.stops) {
      stations.add(stop.stationId);
    }
    if (this.draft?.hover) {
      stations.add(this.draft.hover);
    }
    return stations;
  }

  /**
   * 経路編集中も確定済みルートの線路を表示する。
   * @param ctx 描画先
   * @param step 分割セル寸法
   * @param ox 左端
   * @param oy 上端
   * @returns なし
   */
  draw(ctx: CanvasRenderingContext2D, step: number, ox: number, oy: number): void {
    if (!this.selected) {
      return;
    }
    ctx.save();
    ctx.translate(ox, oy);
    for (const leg of this.selected.legs) {
      for (const section of leg) {
        drawRouteStroke(ctx, section.points, step, ROUTE_COLOR, true);
      }
    }
    ctx.restore();
  }
}
