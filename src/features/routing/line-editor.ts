/**
 * @file 通常ルートの入力と編集を管理する。
 * @see [ワールド・地域のルート設定と探索](../../../docs/specs/L5/editor.route-search.md)
 */
import { drawRouteStroke, ROUTE_COLOR } from './render.ts';
import type { Cell, MapDrawing } from '../../models/map.ts';
import { routeIssue as issue } from './geometry.ts';
import { themedButton } from '../../components/themed-button.ts';
import type { WaNumberInput } from '../../components/themed-input.ts';
import type { InputDialog } from '../../components/dialog.ts';
import {
  isSpeedRatio,
  lengthOf,
  nearLine,
  routeSpeed,
  speedRatio,
  type RoutePoint,
  type RouteBook,
  type LineRoute,
} from './network.ts';
import { levels, type TravelMode } from './travel-mode.ts';

/**
 * ルート設定の入力に合わせて3段階の適用速度を表示する。
 * @param modes 選択できる移動手段
 * @param options 各手段の選択肢
 * @param savedRatio 現在のルートに登録された速度比率
 * @returns ダイアログが入力時に呼ぶ更新処理
 */
function speedPreview(modes: TravelMode[], options: string[], savedRatio: number) {
  const table = document.createElement('table');
  table.className = 'route-speed-preview';
  table.createCaption().textContent = '移動速度（km/h）';
  const header = table.createTHead().insertRow();
  const body = table.createTBody();
  body.setAttribute('aria-live', 'polite');
  body.setAttribute('aria-atomic', 'true');
  const row = body.insertRow();
  for (const level of levels) {
    const label = document.createElement('th');
    label.scope = 'col';
    label.textContent = level;
    header.append(label);
    row.insertCell();
  }
  const format = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 2 });
  /**
   * 有効な入力に対応する速度だけを表示する。
   * @param values 確定前の移動手段と比率
   * @param form 設定フォーム
   * @returns 速度表
   */
  return function update(values: Record<string, string>, form: HTMLFormElement): HTMLTableElement {
    const mode = modes[options.indexOf(values.mode)];
    const field = form.querySelector<WaNumberInput>('wa-number-input[name="ratio"]')!;
    if (mode?.instant && !field.disabled) {
      field.value = String(savedRatio);
    }
    field.disabled = !!mode?.instant;
    const ratio = Number(field.value);
    for (const [index, cell] of Array.from(row.cells).entries()) {
      cell.textContent = mode?.instant
        ? '∞'
        : mode && isSpeedRatio(ratio)
          ? format.format(routeSpeed(mode.speeds[index], ratio))
          : '—';
    }
    return table;
  };
}

/**
 * 最寄りの頂点を探す。
 * @param lines 候補
 * @param p 位置
 * @param radius 許容距離
 * @param exclude 移動元
 * @returns 頂点
 */
function nearest(lines: LineRoute[], p: Cell, radius: number, exclude?: Cell) {
  let best: RoutePoint | undefined;
  for (const line of lines) {
    for (const v of line.points) {
      if (exclude && !lengthOf(exclude, v)) {
        continue;
      }
      const d = lengthOf(v, p);
      if (d <= radius) {
        best = v;
        radius = d;
      }
    }
  }
  return best;
}
/**
 * 端点をセル中央へ合わせる。
 * @param p 入力位置
 * @returns 中央
 */
function center(p: RoutePoint): RoutePoint {
  return { ...p, x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5 };
}

/**
 * 端点をセル中央に補正した場合も、重なった既存頂点の接続先を引き継ぐ。
 * @param lines 接続候補のルート
 * @param p 入力位置
 * @param radius 頂点に吸着する距離
 * @param exclude 再編集で移動中の頂点
 * @returns 位置と接続先をそろえた端点
 */
function endpointAt(lines: LineRoute[], p: RoutePoint, radius: number, exclude?: Cell): RoutePoint {
  // 明示的に選んだ記号は格子交点も含めて位置と接続先を維持する。
  if (p.stationEntrance) {
    return p;
  }
  if (p.regionId || p.landmarkId) {
    return nearest(lines, p, 0, exclude) ?? p;
  }
  const nearby = nearest(lines, p, radius, exclude);
  if (nearby) {
    return nearby;
  }
  const snapped = center(p);
  return nearest(lines, snapped, 0, exclude) ?? snapped;
}

/** ワールドと地域に共通の設定ルートの作図・選択。座標は各図面の最小セル単位。 */
export class LineEditor {
  /**
   * 編集と画面の切替を接続する。
   * @param changed 変更前のルートを受け取る処理
   * @param setEditing 再編集に合わせてツールを切り替える処理
   * @returns 編集ツール
   */
  constructor(
    private changed: (before: LineRoute[]) => void,
    private setEditing: (active: boolean) => void,
  ) {}
  book: RouteBook = { routes: [], modes: [] };
  selected?: LineRoute;
  /**
   * フィルターの変更を止める未確定操作があるか調べる。
   * @param なし
   * @returns 作業中か
   */
  get editing(): boolean {
    return !!(this.start || this.pending || this.drag);
  }
  private start?: RoutePoint;
  // 新規は追加する1本だけ、再編集は分岐の追従も取り消せるよう全ルートを図面と同じ順に保持する。
  private pending?: { lines: LineRoute[]; index: number; error?: string };
  /**
   * 手を加えている下書きを取得する。
   * @param なし
   * @returns 編集対象
   */
  private get draft(): LineRoute | undefined {
    return this.pending?.lines[this.pending.index];
  }
  private preview?: Cell;
  private hover?: Cell;
  private drag?: { origin: RoutePoint; index: number; vertex?: Cell; insert?: RoutePoint; lines?: LineRoute[] };
  /**
   * 図面切替時の設定を反映する。
   * @param book 作業対象
   * @returns なし
   */
  bind(book: RouteBook) {
    if (book.routes !== this.book.routes) {
      this.reset();
    }
    this.book = book;
  }
  /**
   * 未確定の操作を破棄する。
   * @param keepDraft 保存時に下書きを維持するか
   * @returns 入力中だったか
   */
  cancel(keepDraft = false) {
    const active = !!(this.start || this.draft || this.drag);
    if (!keepDraft) {
      if (this.pending && this.selected) {
        this.setEditing(false);
      }
      this.start = this.preview = this.pending = undefined;
    }
    this.hover = this.drag = undefined;
    return active;
  }
  /**
   * 選択と入力を消す。
   * @param なし
   * @returns なし
   */
  reset() {
    this.cancel();
    this.selected = undefined;
  }
  /**
   * 始点の指定後に接続先を探す必要があるか返す。
   * @param なし
   * @returns 作図中か
   */
  get placing(): boolean {
    return !!this.start || (!!this.draft && !!this.drag);
  }
  /**
   * 選択済みのルートを元の図面から切り離して編集する。
   * @param update 再描画
   * @returns なし
   */
  private beginEdit(update: () => void): void {
    if (!this.selected || this.pending) {
      return;
    }
    const index = this.book.routes.indexOf(this.selected);
    if (index < 0) {
      return;
    }
    this.pending = { lines: structuredClone(this.book.routes), index };
    this.setEditing(true);
    update();
  }
  /**
   * 全体を検証してから新規配置または共有点を含む形状変更を一度で反映する。
   * @param doc 図面
   * @param connect 共有頂点に接続先を反映する処理
   * @returns 確定できない理由、成功時は空文字
   */
  confirm(doc: MapDrawing, connect?: (routes: LineRoute[], targets: RoutePoint[]) => void): string {
    const line = this.draft;
    const lines = this.book.routes;
    if (!line || !this.pending || this.drag) {
      return 'ルートの編集中です。';
    }
    const next = this.selected ? this.pending.lines.slice() : [...lines, line];
    const index = this.selected ? this.pending.index : lines.length;
    connect?.(next, line.points);
    const error = issue(next, doc);
    if (error) {
      this.pending.error = error;
      return error;
    }
    const before = lines.slice();
    for (const [i, route] of next.entries()) {
      if (route !== lines[i]) {
        lines[i] = lines[i] ? { ...lines[i], points: route.points } : route;
      }
    }
    const selected = lines[index];
    this.cancel();
    this.selected = selected;
    this.changed(before);
    return '';
  }

  /**
   * 点配置・選択・ドラッグを開始する。
   * @param p 図面位置
   * @param step セル幅
   * @param placing 作図中
   * @param warn 警告先
   * @returns 処理したか
   */
  down(p: RoutePoint, step: number, placing: boolean, warn: (s: string) => void) {
    const lines = this.book.routes;
    const radius = Math.min(0.49, 6 / step);
    if (placing && !this.draft) {
      const at = endpointAt(lines, p, radius);
      this.selected = undefined;
      if (!this.start) {
        this.start = at;
        this.preview = at;
        return true;
      }
      if (!lengthOf(this.start, at)) {
        warn('始点と終点は別の位置にしてください。');
        return true;
      }
      const line = {
        id: crypto.randomUUID(),
        points: [{ ...this.start }, { ...at }],
        travelModeId: 'walk',
        speedPercent: 100,
      };
      this.pending = { lines: [line], index: 0 };
      this.start = this.preview = undefined;
      return true;
    }
    const hit = nearLine(this.draft ? [this.draft] : lines, p, 6 / step);
    if (!this.draft) {
      this.selected = hit?.line;
      return !!hit;
    }
    if (!hit) {
      return true;
    }
    const vertex = nearest([hit.line], p, Math.min(0.45, 7 / step));
    this.drag = { origin: p, vertex, index: hit.index, insert: !vertex ? (p.stationEntrance ? p : hit.at) : undefined };
    return true;
  }

  /**
   * 下書きだけを動かす。確定済みの編集では共有点を一緒に動かす。
   * @param p 図面位置
   * @param step セル幅
   * @returns 再描画の要否
   */
  move(p: RoutePoint, step: number) {
    const lines = this.book.routes;
    const radius = Math.min(0.49, 6 / step);
    if (this.start) {
      this.preview = endpointAt(lines, p, radius);
      return true;
    }
    const d = this.drag;
    const active = this.draft;
    if (!active || !this.pending) {
      return false;
    }
    if (!d) {
      const hover = nearest([active], p, Math.min(0.45, 7 / step));
      if (hover === this.hover) {
        return false;
      }
      this.hover = hover;
      return true;
    }
    if (lengthOf(d.origin, p) * step < 3) {
      d.lines = undefined;
      return true;
    }
    const source = this.pending.lines;
    let endpoint = false;
    if (d.vertex) {
      for (const line of source) {
        if (!lengthOf(d.vertex, line.points[0]) || !lengthOf(d.vertex, line.points.at(-1)!)) {
          endpoint = true;
        }
      }
    }
    const candidates = this.selected ? source : lines;
    const exclude = this.selected ? d.vertex : undefined;
    const target = p.stationEntrance
      ? p
      : endpoint
        ? endpointAt(candidates, p, radius, exclude)
        : (nearest(candidates, p, radius, exclude) ?? p);
    // ドラッグ中は動かす点を持つルートの配列だけを複製する。
    const next = source.slice();
    if (d.vertex) {
      for (const [i, line] of source.entries()) {
        for (const [j, v] of line.points.entries()) {
          if (lengthOf(d.vertex, v)) {
            continue;
          }
          const points = line.points.slice();
          points[j] = { ...target };
          next[i] = { ...line, points };
          break;
        }
      }
    } else {
      const points = active.points.slice();
      points.splice(d.index, 0, { ...target });
      next[this.pending.index] = { ...active, points };
    }
    d.lines = next;
    return true;
  }

  /**
   * 重複点がない変更だけを下書きに反映する。
   * @param warn 警告先
   * @returns 操作中だったか
   */
  up(warn: (s: string) => void) {
    const drag = this.drag;
    const pending = this.pending;
    if (!drag || !pending) {
      return false;
    }
    this.drag = this.hover = undefined;
    if (!drag.lines) {
      const line = pending.lines[pending.index];
      if (drag.vertex && drag.origin.stationEntrance && !lengthOf(drag.vertex, drag.origin)) {
        // 以前に切断され、同じ位置に残った頂点を記号の再指定で接続する。
        for (const route of pending.lines) {
          for (const point of route.points) {
            if (!lengthOf(point, drag.origin)) {
              point.stationEntrance = drag.origin.stationEntrance;
            }
          }
        }
        pending.error = undefined;
      } else if (drag.insert) {
        if (nearest([line], drag.insert, 0)) {
          warn('同じルートの点は重ねられません。');
        } else {
          const existing = nearest(this.selected ? pending.lines : this.book.routes, drag.insert, 0);
          line.points.splice(drag.index, 0, {
            ...(drag.insert.stationEntrance ? drag.insert : (existing ?? drag.insert)),
          });
          pending.error = undefined;
        }
      }
      return true;
    }
    for (const [i, line] of drag.lines.entries()) {
      if (line === pending.lines[i]) {
        continue;
      }
      const unique = new Set<string>();
      for (const p of line.points) {
        unique.add(p.x + ',' + p.y);
      }
      if (unique.size !== line.points.length) {
        warn('同じルートの点は重ねられません。');
        return true;
      }
    }
    pending.error = undefined;
    pending.lines = drag.lines;
    return true;
  }

  /**
   * 下書きの制御点だけを削除し、既存の分岐は維持する。
   * @param p 位置
   * @param step セル幅
   * @param warn 警告先
   * @returns 処理したか
   */
  context(p: Cell, step: number, warn: (s: string) => void) {
    const line = this.draft;
    if (!line || !this.pending) {
      return this.cancel() || !!(this.selected && nearLine([this.selected], p, 7 / step));
    }
    const v = nearest([line], p, 7 / step);
    if (!v || this.drag) {
      return true;
    }
    const i = line.points.indexOf(v);
    if (!i || i === line.points.length - 1) {
      return true;
    }
    for (const other of this.pending.lines) {
      if (other !== line && nearest([other], v, 0)) {
        warn('分岐のある制御点は削除できません。');
        return true;
      }
    }
    this.pending.error = undefined;
    line.points.splice(i, 1);
    this.hover = undefined;
    return true;
  }
  /**
   * 選択ルートを削除する。
   * @param なし
   * @returns なし
   */
  remove() {
    if (this.pending || !this.selected) {
      return;
    }
    const before = this.book.routes.slice();
    const i = before.indexOf(this.selected);
    this.reset();
    if (i >= 0) {
      this.book.routes.splice(i, 1);
      this.changed(before);
    }
  }
  /**
   * 選択中のルートの情報と操作を表示する。
   * @param info 選択欄
   * @param actions 編集欄
   * @param dialog 入力欄
   * @param update 再描画
   * @param meters セル実寸
   * @param finish 下書きを確定するか取り消す処理
   * @returns なし
   */
  inspector(
    info: HTMLElement,
    actions: HTMLElement,
    dialog: InputDialog,
    update: () => void,
    meters: number,
    finish: (confirm: boolean) => void,
  ) {
    const line = this.draft ?? this.selected;
    if (!line && !this.start) {
      return;
    }
    actions.replaceChildren();
    if (this.start || this.draft) {
      if (this.pending?.error) {
        const error = document.createElement('div');
        error.className = 'route-confirm-error';
        error.setAttribute('role', 'alert');
        error.textContent = this.pending.error;
        actions.append(error);
      }
      if (this.draft) {
        actions.append(themedButton('確定', finish.bind(null, true)));
      }
      actions.append(themedButton('キャンセル', finish.bind(null, false)));
    }
    if (!line) {
      info.textContent = 'ルート設定・終点を選択中';
      return;
    }
    const modes = this.book.modes.filter(
      /**
       * 通常ルートに割り当てられる手段に絞る。
       * @param candidate 登録手段
       * @returns 通常用か
       */
      candidate => !candidate.railEligible,
    );
    const editor = this;
    const mode =
      modes.find(
        /**
         * 割当先を照合する。
         * @param m 手段
         * @returns 一致
         */
        m => m.id === line.travelModeId,
      ) ?? modes[0];
    let distance = 0;
    for (let i = 1; i < line.points.length; i++) {
      distance += lengthOf(line.points[i - 1], line.points[i]) * meters;
    }
    info.style.whiteSpace = 'pre-line';
    if (this.draft) {
      info.textContent =
        'ルートの下書き　' + distance.toLocaleString('ja-JP') + ' m\n制御点 ' + (line.points.length - 2) + '個';
      return;
    }
    info.textContent =
      'ルート　' +
      distance.toLocaleString('ja-JP') +
      ' m\n' +
      mode.name +
      '　' +
      (mode.instant ? '∞' : line.speedPercent + '%');
    /**
     * 割り当てと補正率を変更する。
     * @param なし
     * @returns 完了
     */
    async function edit() {
      if (!line) {
        return;
      }
      const options = modes.map(
        /**
         * 表示名を作る。
         * @param m 手段
         * @param i 順番
         * @returns 名前
         */
        (m, i) => i + 1 + '. ' + m.name,
      );
      const values = await dialog.open(
        '移動手段を設定',
        [
          { id: 'mode', type: 'select', label: '移動手段', options, value: options[modes.indexOf(mode)] },
          { id: 'ratio', type: 'number', label: '速度比率（%）', ...speedRatio, value: String(line.speedPercent) },
        ],
        '',
        speedPreview(modes, options, line.speedPercent),
      );
      if (values && editor.book.routes.includes(line)) {
        const before = structuredClone(editor.book.routes);
        line.travelModeId = modes[options.indexOf(values.mode)].id;
        if (values.ratio !== undefined) {
          line.speedPercent = Number(values.ratio);
        }
        editor.changed(before);
      }
    }
    actions.append(
      themedButton('ルートを編集', this.beginEdit.bind(this, update)),
      themedButton('移動手段を設定', edit),
      themedButton(
        'ルートを削除',
        /**
         * 選択を削除する。
         * @param なし
         * @returns なし
         */
        () => {
          this.remove();
          update();
        },
      ),
    );
  }
  /**
   * ルートと編集ハンドルを描く。
   * @param ctx 描画先
   * @param step セル幅
   * @param ox 原点横
   * @param oy 原点縦
   * @param show 頂点を表示するか
   * @returns なし
   */
  draw(ctx: CanvasRenderingContext2D, step: number, ox: number, oy: number, show: boolean) {
    ctx.save();
    ctx.translate(ox, oy);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    /**
     * 線と頂点を描く。
     * @param points 折れ線
     * @param active 選択
     * @param draft 仮線
     * @returns なし
     */
    const paint = (points: RoutePoint[], active: boolean, draft = false) => {
      const color = active ? '#0077c7' : ROUTE_COLOR;
      drawRouteStroke(ctx, points, step, color, active, draft);
      if (draft || show) {
        for (const p of points) {
          ctx.fillStyle = '#fff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(
            p.x * step,
            p.y * step,
            p.stationEntrance ? 9 : p === this.hover ? 6 : active ? 4 : 3,
            0,
            Math.PI * 2,
          );
          if (!p.stationEntrance) {
            ctx.fill();
          }
          ctx.stroke();
        }
      }
    };
    const preview = this.drag?.lines ?? this.pending?.lines;
    const lines = this.selected && preview ? preview : this.book.routes;
    for (const [i, line] of lines.entries()) {
      if (this.selected && i === this.pending?.index) {
        continue;
      }
      paint(line.points, line === this.selected);
    }
    if (preview && this.pending) {
      paint(preview[this.pending.index].points, true, true);
    }
    if (this.start && this.preview) {
      paint([this.start, this.preview], true, true);
    }
    ctx.restore();
  }
}
