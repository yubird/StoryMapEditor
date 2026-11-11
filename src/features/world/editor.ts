import { decorateToolPalette } from '../../components/tool-icons.ts';
import { terrainPalette } from '../../components/environment-tools.ts';
import { landmarkAt, type WorldLandmark } from './landmarks.ts';
import { drawLandmarks } from './landmark-render.ts';
import { editWorldPalette } from './palette.ts';
import { InputDialog } from '../../components/dialog.ts';
import { PAINTS, type Cell, type CellKey, type Edge, type NameRange, type Paint } from '../../models/map.ts';
import { key, point, rectangle } from '../../utils/grid.ts';
import { drawDocument, drawRulers, outline, reuseMapRendering } from '../canvas/render.ts';
import { invalidateMapCell } from '../canvas/map-blocks.ts';
import { BrushLineTool, type LineBrushContext } from '../brush/line-tool.ts';
import { lineFootprint } from '../brush/line.ts';
import { isBrushReplay } from '../brush/replay.ts';
import { enclosedFill, fillBoundary, blankFillBoundary } from '../brush/fill.ts';
import { cell } from '../../utils/grid.ts';
import { History } from '../history/history.ts';
import { TrackEditor } from '../track/editor.ts';
import { cleanTrackConnections, hitTrack } from '../track/geometry.ts';
import { TunnelEditor } from '../tunnel/editor.ts';
import { reconcileTunnels } from '../tunnel/editing.ts';
import { moveNameRange } from '../labels/move.ts';
import { WorldRoute } from './route.ts';
import { drawRoute } from '../routing/render.ts';
import { extendWorld, needsWideApproval, worldState, type WorldState } from './editing.ts';
import { WORLD_MAX, type WorldDocument } from './model.ts';

type WorldTool = 'landmark' | 'route' | 'select' | 'erase' | 'track' | 'tunnel' | 'name' | 'measure' | Paint;
type Gesture = { start: Cell; last: Cell; before: WorldState; label?: NameRange; landmark?: WorldLandmark; pan?: { x: number; y: number; left: number; top: number } };

/** 基準セルのみのワールド編集と画面を管理する。 */
export class WorldEditor {
  private state: WorldState;
  private root = document.createElement('section');
  private stage: HTMLElement;
  private extent: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dialog = new InputDialog();
  private brush: BrushLineTool;
  private penListener = this.refreshBrush.bind(this);
  private history = new History<WorldState>();
  private route = new WorldRoute();
  private track = new TrackEditor();
  private tunnel = new TunnelEditor();
  private tool: WorldTool = 'select';
  private selectedLandmark: string | null = null;
  private selectedLabel: string | null = null;
  private selectedCell: Cell | null = null;
  private gesture: Gesture | null = null;
  private measurementTool: WorldTool = 'select';
  private measure: { start: Cell; end: Cell } | null = null;
  private scale = 16;
  private frame: number | null = null;
  private closed = false;
  private resize = new ResizeObserver(this.requestRender.bind(this));
  private keyListener = this.keyboard.bind(this);
  private cacheListener = this.requestRender.bind(this);

  /** ワールドのツール・画面・イベントを作成する。@param info 設定 @param onClose 閉じた後の処理 @returns 編集画面 */
  constructor(info: WorldDocument, private onClose: () => void) {
    this.state = worldState(info); this.root.className = 'world-view';
    this.root.innerHTML = `<header class="world-header"><button type="button" data-world-command="rename" class="world-name"></button><button type="button" data-world-command="palette">カラーパレット</button><button type="button" data-world-command="undo">戻す</button><button type="button" data-world-command="redo">やり直す</button><button type="button" data-world-command="close">ワールドを閉じる</button></header>
      <div class="world-toolbar"><button type="button" data-world-command="zoom-out" aria-label="縮小">−</button><span class="world-zoom"></span><button type="button" data-world-command="zoom-in" aria-label="拡大">＋</button><button type="button" data-world-command="zoom-fit">全体表示</button></div>
      <main class="world-main"><aside class="world-tools"><div class="section"><h3>操作</h3><button class="tool" data-world-tool="select">選択・編集</button><button class="tool" data-world-tool="erase">消しゴム</button><button class="tool" data-world-tool="route">ルート探索</button><button class="tool" data-world-tool="measure">計測</button></div>
      ${terrainPalette('world-tool', ['stone'])}
      <div class="section"><h3>軌道</h3><button class="tool" data-world-tool="track" data-tooltip-detail="クリックで通過点を追加。Enterで確定、Escapeで取消。選択後は両端アンカーで伸縮。">軌道</button></div>
      <div class="section"><h3>隧道</h3><button class="tool" data-world-tool="tunnel" data-tooltip-detail="入口と出口を順にクリック。道路はガイドを調整してEnterで確定。">隧道</button></div>
      <div class="section"><h3>目印</h3><button class="tool" data-world-tool="landmark" data-tooltip-detail="関所などの目印を置きます。選択・編集で移動し、名称・補足・色を設定できます。">目印を置く</button></div><div class="section"><h3>名称範囲</h3><button class="tool" data-world-tool="name" data-tooltip-detail="ドラッグで四角形の範囲を作成。選択・編集で移動できます。">名称範囲</button></div></aside>
      <section class="map-area world-map-area"><div class="floating-controls world-brush-controls" hidden><strong class="world-active-tool"></strong><label>ブラシサイズ<input class="brush-size" type="range" aria-label="ブラシサイズ" min="1" max="8" value="1"></label><div class="brush-size-guide" aria-hidden="true"></div><output class="world-brush-size">1セル</output><p class="hint world-brush-info"></p><fieldset class="world-erase-controls" hidden><legend>消去対象</legend><div class="world-erase-targets"></div></fieldset></div>
      <div class="world-stage"><div class="world-extent"><canvas aria-label="ワールド表示キャンバス" tabindex="0"></canvas></div></div></section>
      <aside class="world-info"><h3>ワールド</h3><p class="world-dimensions"></p><label>北の向き<select aria-label="北の向き"><option value="top">上 ↑</option><option value="right">右 →</option><option value="bottom">下 ↓</option><option value="left">左 ←</option></select></label><h3>範囲拡張</h3><div class="world-extensions"></div><h3>選択中</h3><div class="world-pen-actions"></div><p class="world-selection">選択なし</p><div class="world-route-actions" hidden><button type="button" data-world-command="route-waypoint">経由地を追加</button><button type="button" data-world-command="route-clear">ルート探索を解除</button></div><button type="button" data-world-command="settings">名称を編集</button><button type="button" data-world-command="delete">選択を削除</button><button type="button" data-world-command="confirm">確定（Enter）</button><p class="hint">この段階のワールドは保存できません。閉じると失われます。</p></aside></main><footer class="world-status" role="status"></footer>`;
    for (const [id, title] of [['terrain', '地形'], ['road', '道'], ['track', '軌道'], ['tunnel', '隧道'], ['name', '名称範囲'], ['landmark', '目印']]) { const label = document.createElement('label'), input = document.createElement('input'); input.type = 'checkbox'; input.dataset.worldErase = id; input.checked = id === 'terrain' || id === 'road'; label.append(input, title); this.root.querySelector('.world-erase-targets')!.append(label); }
    for (const [edge, title] of [['left', '左に列を追加'], ['right', '右に列を追加'], ['top', '上に行を追加'], ['bottom', '下に行を追加']]) { const button = document.createElement('button'); button.type = 'button'; button.dataset.worldCommand = `add-${edge}`; button.textContent = title; this.root.querySelector('.world-extensions')!.append(button); }
    document.querySelector<HTMLElement>('.shell')!.style.display = 'none'; document.body.append(this.root); decorateToolPalette(this.root);
    this.stage = this.root.querySelector('.world-stage')!; this.extent = this.root.querySelector('.world-extent')!; this.canvas = this.root.querySelector('canvas')!; this.ctx = this.canvas.getContext('2d')!;
    this.brush = new BrushLineTool(this.canvas, this.brushContext.bind(this), this.brushEligible.bind(this), this.requestRender.bind(this));
    document.addEventListener('pen-brush-change', this.penListener);
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-world-tool]')) if (this.brushEligible(button)) button.dataset.tooltipDetail = '長押しで描き方を選択（フリー・直線など）';
    this.root.addEventListener('click', this.click.bind(this)); this.root.addEventListener('change', this.change.bind(this)); this.root.addEventListener('input', this.input.bind(this));
    this.canvas.addEventListener('pointerdown', this.down.bind(this)); this.canvas.addEventListener('pointermove', this.move.bind(this)); this.canvas.addEventListener('pointerup', this.up.bind(this)); this.canvas.addEventListener('pointercancel', this.cancelGesture.bind(this));
    this.stage.addEventListener('scroll', this.requestRender.bind(this)); this.stage.addEventListener('wheel', this.wheel.bind(this), { passive: false });
    window.addEventListener('keydown', this.keyListener); window.addEventListener('render-cache-ready', this.cacheListener); this.resize.observe(this.stage);
    this.update(); this.notify('地形・軌道・隧道・名称範囲・目印を編集できます。');
  }

  /** 編集画面のボタン操作を処理する。@param event クリック @returns 完了 */
  private async click(event: MouseEvent): Promise<void> {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button'); if (!button || button.disabled || document.querySelector('dialog[open]')) return;
    const tool = button.dataset.worldTool as WorldTool | undefined;
    if (tool) { if (tool === 'measure' && this.tool !== 'measure') this.measurementTool = this.tool; this.brush.cancel(); if (tool !== 'measure') this.route.clear(); this.cancelGesture(); this.track.reset(); this.tunnel.reset(); this.tool = tool; this.selectedLandmark = null; this.selectedLabel = null; this.selectedCell = null; this.measure = null; this.update(); return; }
    await this.command(button.dataset.worldCommand ?? '');
  }

  /** UIやネイティブメニューから操作を実行する。@param action 操作ID @returns 完了 */
  async command(action: string): Promise<void> {
    if (document.querySelector('dialog[open]')) return;
    try {
      if (action === 'route-waypoint') { this.route.beginWaypoint(); this.update(); return; }
      if (action === 'route-clear') { this.endRoute(); return; }
      if (action === 'close') { await this.close(); return; }
      if (action.startsWith('zoom-')) { this.zoom(action); return; }
      if (action === 'undo' || action === 'redo') {
        this.brush.cancel(); this.measure = null;
        this.route.clear(); this.cancelGesture(); const previous = this.state, approved = this.state.info.wideWorldApproved;
        this.state = action === 'undo' ? this.history.undo(this.state) : this.history.redo(this.state); this.state.info.wideWorldApproved ||= approved;
        reuseMapRendering(previous.drawing, this.state.drawing); this.track.reset(); this.tunnel.reset(); this.selectedLandmark = null; this.selectedLabel = null; this.selectedCell = null; this.update(); return;
      }
      if (action.startsWith('add-')) { await this.extend(action.slice(4) as Edge); return; }
      if (action === 'rename') {
        const values = await this.dialog.open('作品名を変更', [{ id: 'name', label: '作品名', value: this.state.info.name }]);
        if (values?.name.trim()) { const before = structuredClone(this.state); this.state.info.name = this.state.drawing.name = values.name.trim(); this.commit(before); } return;
      }
      if (action === 'palette') { await this.editPalette(); return; }
      if (action === 'settings') { await this.settings(); return; }
      if (action === 'delete') { this.remove(); return; }
      if (action === 'confirm') { this.confirm(); return; }
      if (action === 'save' || action === 'save-as') this.notify('ワールドの保存は次のステップで対応します。');
    } catch (error) { this.notify(error instanceof Error ? error.message : '操作を実行できませんでした。'); }
  }

  /** 方位の変更を履歴へ記録する。@param event 入力変更 @returns なし */
  private change(event: Event): void {
    if (event.target !== this.root.querySelector('select')) return;
    const before = structuredClone(this.state); this.state.info.north = this.state.drawing.north = (event.target as HTMLSelectElement).value as Edge; this.commit(before);
  }
  /** ブラシサイズの表示を更新する。@param なし @returns なし */
  private input(): void { const size = this.brushSize(), distance = size * this.state.info.cellKilometers; this.root.querySelector('.world-brush-size')!.textContent = `${size}セル`; this.root.querySelector('.world-brush-info')!.textContent = `${size} × ${size}セル（${distance} km × ${distance} km）`; this.requestRender(); }
  /** ブラシの辺長を取得する。@param なし @returns 基準セル数 */
  private brushSize(): number { return Number(this.root.querySelector<HTMLInputElement>('input[type=range]')!.value); }
  /** 画面位置をワールドのセル座標へ変換する。@param event ポインタ @returns 基準セル位置 */
  private at(event: MouseEvent): Cell { const rect = this.canvas.getBoundingClientRect(); return { x: (event.clientX - rect.left + this.stage.scrollLeft - 56) / this.scale, y: (event.clientY - rect.top + this.stage.scrollTop - 56) / this.scale }; }
  /** セルがワールド内か確認する。@param p 座標 @returns 内側ならtrue */
  private inside(p: Cell): boolean { return p.x >= 0 && p.y >= 0 && p.x < this.state.info.cols && p.y < this.state.info.rows; }
  /** 基準セルの整数座標を返す。@param p 座標 @returns セル */
  private integer(p: Cell): Cell { return { x: Math.floor(p.x), y: Math.floor(p.y) }; }

  /** 描画・選択・計測を開始する。@param event ポインタ @returns なし */
  private down(event: PointerEvent): void {
    if (document.querySelector('dialog[open]')) return;
    const panning = event.button === 1 || event.button === 0 && event.altKey;
    const rect = this.canvas.getBoundingClientRect(); if (!panning && (event.clientX - rect.left < 32 || event.clientY - rect.top < 32)) return;
    const at = this.at(event); if (!panning && (!this.inside(at) || event.button !== 0)) return;
    event.preventDefault(); this.canvas.focus(); if (!isBrushReplay(event)) this.canvas.setPointerCapture(event.pointerId);
    if (this.tool === 'route' && event.button === 0 && !panning) { const atCell = this.integer(at); this.route.click(this.state.drawing, key(atCell.x, atCell.y), this.update.bind(this)); return; }
    if (this.tool === 'landmark' && !panning) { void this.addLandmark(this.integer(at)); return; }
    const before = structuredClone(this.state), start = this.integer(at); this.gesture = { start, last: start, before };
    if (panning) { this.gesture.pan = { x: event.clientX, y: event.clientY, left: this.stage.scrollLeft, top: this.stage.scrollTop }; return; }
    const doc = this.state.drawing, tolerance = Math.min(.45, 7 / this.scale);
    if (this.tool === 'track') { const result = this.track.down(doc, at, tolerance, true, false); if (result.issue) this.notify(result.issue); }
    else if (this.tool === 'tunnel') {
      if (!this.tunnel.beginGuideDrag(doc, at, tolerance)) { const result = this.tunnel.down(doc, at, tolerance); if (result.issue) this.notify(result.issue); if (result.candidate) { doc.tunnels ??= []; doc.tunnels.push(result.candidate); } }
    } else if (this.tool === 'select') {
      this.selectedLandmark = null; this.selectedLabel = null; this.selectedCell = null;
      const landmark = landmarkAt(this.state.landmarks, start);
      const label = [...doc.labels].reverse().find(/** ポインタが範囲に含まれるか確認する。@param item 名称範囲 @returns 含まれるか */ item => item.cells.includes(key(start.x, start.y)));
      if (landmark) { this.selectedLandmark = landmark.id; this.gesture.landmark = structuredClone(landmark); this.track.reset(); this.tunnel.reset(); }
      else if (this.tunnel.select(doc, at, tolerance, this.scale)) this.track.reset();
      else if (this.track.down(doc, at, tolerance, false, true).handled) this.tunnel.reset();
      else if (label) { this.selectedLabel = label.id; this.gesture.label = structuredClone(label); }
      else this.selectedCell = start;
    } else if (this.tool === 'measure') this.measure = { start: { x: start.x + .5, y: start.y + .5 }, end: { x: start.x + .5, y: start.y + .5 } };
    else if (this.tool !== 'name') this.paint(start, start, event.shiftKey ? 1 : this.brushSize());
    this.update();
  }

  /** ドラッグと仮線を更新する。@param event ポインタ @returns なし */
  private move(event: PointerEvent): void {
    const at = this.at(event), doc = this.state.drawing, g = this.gesture, tolerance = Math.min(.45, 7 / this.scale);
    if (g?.pan) { this.stage.scrollLeft = g.pan.left - event.clientX + g.pan.x; this.stage.scrollTop = g.pan.top - event.clientY + g.pan.y; return; }
    if (this.tool === 'track' || this.tool === 'select') this.track.move(doc, at, tolerance);
    if (this.tool === 'tunnel') this.tunnel.move(doc, at, tolerance);
    if (g && this.inside(at)) {
      const end = this.integer(at);
      if (g.landmark) {
        const x = g.landmark.position.X + end.x - g.start.x, y = g.landmark.position.Y + end.y - g.start.y;
        if (this.inside({ x, y }) && !landmarkAt(this.state.landmarks, { x, y }, g.landmark.id)) {
          const item = this.state.landmarks.find(/** 移動する目印を探す。@param marker 目印 @returns 一致するか */ marker => marker.id === g.landmark!.id)!; item.position = point(x, y, 1);
        }
      } else if (g.label) {
        try { const moved = moveNameRange(g.label, { x: end.x - g.start.x, y: end.y - g.start.y }, doc, false); const index = doc.labels.findIndex(/** 移動対象を探す。@param item 名称範囲 @returns 一致するか */ item => item.id === moved.id); doc.labels[index] = moved; } catch { /* 範囲外の候補は適用しない。 */ }
      } else if (this.tool === 'measure' && this.measure) { this.measure.end = { x: end.x + .5, y: end.y + .5 }; const label = this.measurementLabel(); this.root.querySelector('.world-selection')!.textContent = label; this.notify(`距離：${label}`); }
      else if (Object.hasOwn(PAINTS, this.tool) || this.tool === 'erase') this.paint(g.last, end, event.shiftKey ? 1 : this.brushSize());
      g.last = end;
    }
    this.requestRender();
  }

  /** 一連の編集を確定する。@param event ポインタ @returns 完了 */
  private async up(event: PointerEvent): Promise<void> {
    const g = this.gesture; if (!g) return; this.gesture = null;
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    if (g.pan) return;
    const result = this.track.up(this.state.drawing); if (result.issue) this.notify(result.issue); if (result.candidate) this.track.apply(this.state.drawing, result.candidate);
    this.tunnel.endGuideDrag();
    if (this.tool === 'name') { await this.createLabel(g.start, g.last); return; }
    this.commit(g.before);
  }
  /** 編集前の状態へ戻してドラッグを取り消す。@param なし @returns なし */
  private cancelGesture(): void { if (this.gesture) { this.state = this.gesture.before; this.gesture = null; } this.track.cancel(); this.tunnel.cancel(); this.requestRender(); }

  /** 連続ブラシで塗りまたは対象別の消去を行う。@param start 前回セル @param end 今回セル @param size ブラシの辺長 @returns なし */
  private paint(start: Cell, end: Cell, size: number): void {
    const doc = this.state.drawing;
    this.paintCells(lineFootprint(start, end, size, doc.cols, doc.rows));
  }

  /** ブラシの確定セルを塗りまたは消去へ反映する。@param cells 対象セル @returns なし */
  private paintCells(cells: Iterable<CellKey>): void {
    const doc = this.state.drawing, erased = new Set<string>();
    for (const input of this.root.querySelectorAll<HTMLInputElement>('[data-world-erase]:checked')) erased.add(input.dataset.worldErase!);
    for (const at of cells) {
      const { x, y } = cell(at); if (!this.inside({ x, y })) continue;
      if (this.tool !== 'erase') doc.paint[at] = this.tool as Paint;
      else {
        const current = doc.paint[at]; if (current && erased.has(current === 'road' || current === 'street' ? 'road' : 'terrain')) delete doc.paint[at];
        if (erased.has('track')) { const line = hitTrack(doc, { x: x + .5, y: y + .5 }, .6); if (line) doc.trackLines = doc.trackLines?.filter(/** 消去対象を除く。@param item 軌道 @returns 残すか */ item => item.id !== line.id); }
        if (erased.has('tunnel')) doc.tunnels = doc.tunnels?.filter(/** 隧道の占有セルを確認する。@param item 隧道 @returns 残すか */ item => !item.cells.includes(at));
        if (erased.has('landmark')) this.state.landmarks = this.state.landmarks.filter(/** ブラシに含まれる目印を除く。@param item 目印 @returns 残すか */ item => item.position.X !== x || item.position.Y !== y);
        if (erased.has('name')) doc.labels = doc.labels.filter(/** 消去する名称範囲を除く。@param item 名称範囲 @returns 残すか */ item => !item.cells.includes(at));
      }
      invalidateMapCell(doc, at);
    }
  }

  /** 長押しで描き方を選べるボタンか判定する。@param button ツール @returns 対象ならtrue */
  private brushEligible(button: HTMLButtonElement): boolean { const tool = button.dataset.worldTool; return this.root.contains(button) && !!tool && (Object.hasOwn(PAINTS, tool) || tool === 'erase'); }

  /** 共通ブラシへ現在の寸法・表示座標・適用処理を渡す。@param なし @returns 操作情報、対象外ならnull */
  private brushContext(): LineBrushContext | null {
    if (this.closed || document.querySelector('dialog[open]') || !(Object.hasOwn(PAINTS, this.tool) || this.tool === 'erase')) return null;
    const drawing = this.state.drawing, paint = Object.hasOwn(PAINTS, this.tool);
    return { key: `world:${this.tool}`, label: this.root.querySelector<HTMLElement>('.world-active-tool')!, size: this.brushSize(), cols: drawing.cols, rows: drawing.rows, step: this.scale, ox: 56 - this.stage.scrollLeft, oy: 56 - this.stage.scrollTop, color: paint ? PAINTS[this.tool as Paint].color : '#cf4e4e', aligned: false, apply: paint ? this.applyPen.bind(this) : undefined, fill: paint ? this.fillBrush.bind(this) : undefined };
  }

  /** 共通ペンが確定した範囲を一度の履歴へ反映する。@param cells 塗るセル @returns なし */
  private applyPen(cells: CellKey[]): void { const before = structuredClone(this.state); this.paintCells(cells); this.commit(before); }

  /** 共通の閉塞判定で内側を塗りつぶす。@param at 内側の基準セル @returns なし */
  private fillBrush(at: Cell): void {
    const doc = this.state.drawing, occupied = new Set<CellKey>(); for (const label of doc.labels) for (const value of label.cells) occupied.add(value);
    const boundary = doc.paint[key(at.x, at.y)] ? fillBoundary(this.tool, doc) : blankFillBoundary(doc, occupied);
    const cells = enclosedFill(at, doc.cols, doc.rows, boundary);
    if (!cells) { this.notify('ブラシや名称範囲で閉じた範囲の内側をクリックしてください。'); return; }
    if (cells.length) this.applyPen(cells);
  }

  /** 共通ペンの状態変化を操作欄へ反映する。@param なし @returns なし */
  private refreshBrush(): void { if (!this.closed) this.update(); }

  /** 矩形の名称範囲を入力して作成する。@param start 始点 @param end 終点 @returns 完了 */
  private async createLabel(start: Cell, end: Cell): Promise<void> {
    const values = await this.dialog.open('名称範囲', [{ id: 'name', label: '名称', value: '' }]); if (!values?.name.trim()) return;
    const before = structuredClone(this.state), cells = rectangle(start, end);
    this.state.drawing.labels.push({ id: crypto.randomUUID(), name: values.name.trim(), cells, label: point(Math.floor((start.x + end.x) / 2), Math.floor((start.y + end.y) / 2), 1), fontSize: 20, paletteId: 'standard', fillColor: '#86ab70', showRange: true, translucent: true }); this.commit(before);
  }
  /** クリックしたセルへ目印を作成する。@param at 基準セル @returns 完了 */
  private async addLandmark(at: Cell): Promise<void> {
    const existing = landmarkAt(this.state.landmarks, at);
    if (existing) { this.selectedLandmark = existing.id; this.update(); await this.editLandmark(existing); return; }
    await this.editLandmark({ id: crypto.randomUUID(), name: '', subtitle: '', paletteId: 'standard', position: point(at.x, at.y, 1) }, true);
  }

  /** 名称・補足・ワールド色を入力して目印を確定する。@param item 対象 @param creating 新規か @returns 完了 */
  private async editLandmark(item: WorldLandmark, creating = false): Promise<void> {
    const values = await this.dialog.open(creating ? '目印を置く' : '目印の設定', [
      { id: 'name', label: '名称', value: item.name }, { id: 'subtitle', label: '補足', value: item.subtitle, required: false },
      { id: 'palette', label: '色（ワールド用パレット）', type: 'palette', value: item.paletteId, palette: this.state.palette },
    ]);
    if (!values?.name.trim()) return;
    const before = structuredClone(this.state); item.name = values.name.trim(); item.subtitle = values.subtitle; item.paletteId = values.palette;
    if (creating) this.state.landmarks.push(item); this.selectedLandmark = item.id; this.commit(before);
  }

  /** 色の使用先をワールド内から取得する。@param id 色ID @returns 使用先の名称 */
  private paletteUsages(id: string): string[] {
    const names: string[] = [];
    for (const item of this.state.landmarks) if (item.paletteId === id) names.push(`目印：${item.name}`);
    for (const item of this.state.drawing.labels) if (item.paletteId === id) names.push(`名称範囲：${item.name}`);
    return names;
  }

  /** 使用中の色の削除と置換を確認する。@param names 使用先 @returns 続行するか */
  private async confirmPaletteRemoval(names: string[]): Promise<boolean> {
    return !!await this.dialog.open('使用中の色を削除', [], `以下の使用箇所を標準色へ置き換えます。\n${names.join('\n')}`, undefined, '削除');
  }

  /** ワールド専用パレットを変更し、参照先へ反映する。@param なし @returns 完了 */
  private async editPalette(): Promise<void> {
    this.brush.cancel(); const entries = await editWorldPalette(this.state.palette, this.paletteUsages.bind(this), this.confirmPaletteRemoval.bind(this)); if (!entries) return;
    const before = structuredClone(this.state), colors = new Map(entries.map(/** 色IDの対応を作る。@param item 色 @returns IDと定義 */ item => [item.id, item])); this.state.palette = entries;
    for (const item of this.state.landmarks) if (!colors.has(item.paletteId)) item.paletteId = entries[0].id;
    for (const item of this.state.drawing.labels) { const color = colors.get(item.paletteId ?? 'standard') ?? entries[0]; item.paletteId = color.id; item.fillColor = color.color; }
    this.commit(before);
  }

  /** 選択した名称または隧道の設定を変更する。@param なし @returns 完了 */
  private async settings(): Promise<void> {
    const landmark = this.state.landmarks.find(/** 選択中の目印を探す。@param item 目印 @returns 一致するか */ item => item.id === this.selectedLandmark);
    if (landmark) { await this.editLandmark(landmark); return; }
    const label = this.state.drawing.labels.find(/** 選択中の名称を探す。@param item 名称範囲 @returns 対象か */ item => item.id === this.selectedLabel), tunnel = this.tunnel.selection(this.state.drawing), item = label ?? tunnel;
    if (!item) return;
    const values = await this.dialog.open('名称を編集', [{ id: 'name', label: '名称', value: item.name, required: false }, { id: 'font', label: '文字サイズ', value: String(item.fontSize), type: 'number', min: 8, max: 72 }]);
    if (!values) return; const before = structuredClone(this.state); item.name = values.name; item.fontSize = Number(values.font); this.commit(before);
  }
  /** 選択した要素を削除する。@param なし @returns なし */
  private remove(): void {
    const before = structuredClone(this.state), doc = this.state.drawing;
    if (this.selectedLandmark) this.state.landmarks = this.state.landmarks.filter(/** 選択中の目印を除く。@param item 目印 @returns 残すか */ item => item.id !== this.selectedLandmark);
    else if (this.selectedLabel) doc.labels = doc.labels.filter(/** 選択中を除く。@param item 名称範囲 @returns 残すか */ item => item.id !== this.selectedLabel);
    else if (this.tunnel.selected) doc.tunnels = doc.tunnels?.filter(/** 選択中を除く。@param item 隧道 @returns 残すか */ item => item.id !== this.tunnel.selected);
    else if (!this.track.remove(doc) && this.selectedCell) { const at = key(this.selectedCell.x, this.selectedCell.y); delete doc.paint[at]; invalidateMapCell(doc, at); }
    this.selectedLandmark = null; this.selectedLabel = null; this.selectedCell = null; this.track.reset(); this.tunnel.reset(); this.commit(before);
  }
  /** 軌道や隧道の作成を確定する。@param なし @returns なし */
  private confirm(): void {
    const before = structuredClone(this.state), doc = this.state.drawing;
    if (this.tool === 'track') { const result = this.track.confirm(doc); if (result.issue) this.notify(result.issue); if (result.candidates) { for (const line of result.candidates) this.track.apply(doc, line); this.track.cancel(); } }
    else { const result = this.tunnel.confirm(doc); if (result.issue) this.notify(result.issue); if (result.candidate) { doc.tunnels = (doc.tunnels ?? []).filter(/** 同じIDの旧隧道を除く。@param item 隧道 @returns 残すか */ item => item.id !== result.candidate!.id); doc.tunnels.push(result.candidate); } }
    this.commit(before);
  }

  /** 拡張数と必要な広域承認を入力する。@param edge 拡張辺 @returns 完了 */
  private async extend(edge: Edge): Promise<void> {
    if (!['left', 'right', 'top', 'bottom'].includes(edge)) return;
    this.brush.cancel(); this.route.clear(); this.cancelGesture(); const remaining = WORLD_MAX - this.state.info[edge === 'left' || edge === 'right' ? 'cols' : 'rows'];
    if (!remaining) { this.notify('上限4096セルに達しています。'); return; }
    const values = await this.dialog.open('空白の行・列を追加', [{ id: 'count', label: '追加数', value: '1', type: 'number', min: 1, max: remaining }]); if (!values) return;
    const count = Number(values.count); let approved = false;
    if (needsWideApproval(this.state, edge, count)) {
      const choice = await this.dialog.open('広域ワールドへの拡張', [{ id: 'approved', label: '負荷の増大を理解し、広域ワールドを許可する', value: 'false', type: 'checkbox' }], '2049セル以上では描画・編集・保存時の負荷が増大する可能性があります。', undefined, '拡張');
      if (choice?.approved !== 'true') return; approved = true;
    }
    this.measure = null; const before = structuredClone(this.state); extendWorld(this.state, edge, count, approved); this.track.reset(); this.tunnel.reset(); this.selectedCell = null; this.commit(before);
  }
  /** 整合性を保ち変更を履歴へ記録する。@param before 編集前 @returns なし */
  private commit(before: WorldState): void {
    cleanTrackConnections(this.state.drawing); const issue = reconcileTunnels(before.drawing, this.state.drawing);
    if (issue) { this.state = before; this.notify(issue); } else this.history.record(before, this.state);
    this.update();
  }
  /** 情報欄とツール、履歴操作を更新する。@param なし @returns なし */
  private update(): void {
    const info = this.state.info, doc = this.state.drawing;
    this.root.querySelector('.world-name')!.textContent = info.name; document.title = `${info.name} — StoryMapEditor`;
    this.root.querySelector('.world-dimensions')!.textContent = `${info.cols}列 × ${info.rows}行\n${info.cellKilometers} km / 基準セル\n${info.cols * info.cellKilometers} km × ${info.rows * info.cellKilometers} km`;
    this.root.querySelector<HTMLSelectElement>('select')!.value = info.north;
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-world-tool]')) button.classList.toggle('active', button.dataset.worldTool === this.tool);
    const brush = Object.hasOwn(PAINTS, this.tool) || this.tool === 'erase';
    this.root.querySelector<HTMLElement>('.world-brush-controls')!.hidden = !brush;
    this.root.querySelector<HTMLElement>('.world-erase-controls')!.hidden = this.tool !== 'erase';
    this.root.querySelector('.world-active-tool')!.textContent = this.root.querySelector(`[data-world-tool="${this.tool}"]`)?.getAttribute('aria-label') ?? ''; this.input();
    this.root.querySelector<HTMLButtonElement>('[data-world-command=undo]')!.disabled = !this.history.canUndo(); this.root.querySelector<HTMLButtonElement>('[data-world-command=redo]')!.disabled = !this.history.canRedo();
    const label = doc.labels.find(/** 選択対象を探す。@param item 名称範囲 @returns 対象か */ item => item.id === this.selectedLabel), tunnel = this.tunnel.selection(doc), track = this.track.selection(doc);
    const material = this.selectedCell ? doc.paint[key(this.selectedCell.x, this.selectedCell.y)] : undefined;
    const landmark = this.state.landmarks.find(/** 選択中の目印を探す。@param item 目印 @returns 一致するか */ item => item.id === this.selectedLandmark);
    this.root.querySelector('.world-selection')!.textContent = landmark ? `目印：${landmark.name}${landmark.subtitle ? `\n${landmark.subtitle}` : ''}\n色：${this.state.palette.find(/** 色名を取得する。@param entry 色 @returns 一致するか */ entry => entry.id === landmark.paletteId)?.name ?? '標準色'}` : label ? `名称範囲：${label.name}` : tunnel ? `隧道：${tunnel.name || '名称なし'}` : track ? '軌道' : material ? PAINTS[material].name : '選択なし';
    const routing = this.tool === 'route';
    this.root.querySelector<HTMLElement>('.world-route-actions')!.hidden = !routing;
    if (routing) this.root.querySelector('.world-selection')!.textContent = this.route.description(doc);
    if (this.tool === 'measure') this.root.querySelector('.world-selection')!.textContent = this.measure ? this.measurementLabel() : 'ドラッグでセル数と距離（km）を計測';
    const waypoint = this.root.querySelector<HTMLButtonElement>('[data-world-command=route-waypoint]')!; waypoint.hidden = !this.route.path.length; waypoint.disabled = this.route.busy || this.route.addingWaypoint || this.route.stops.length >= 12; waypoint.textContent = this.route.addingWaypoint ? '経由地を選択中' : '経由地を追加';
    this.root.querySelector<HTMLButtonElement>('[data-world-command=settings]')!.hidden = routing; this.root.querySelector<HTMLButtonElement>('[data-world-command=delete]')!.hidden = routing;
    this.root.querySelector<HTMLButtonElement>('[data-world-command=settings]')!.disabled = !landmark && !label && !tunnel;
    this.root.querySelector('[data-world-command=settings]')!.textContent = landmark ? '設定を編集' : '名称を編集';
    this.root.querySelector<HTMLButtonElement>('[data-world-command=delete]')!.disabled = !landmark && !label && !tunnel && !track && !material;
    this.root.querySelector<HTMLButtonElement>('[data-world-command=confirm]')!.hidden = this.tool !== 'track' && this.tool !== 'tunnel';
    const actions = this.root.querySelector<HTMLElement>('.world-pen-actions')!; actions.replaceChildren(); this.brush.controls(actions);
    this.syncCommands();
    this.requestRender();
  }
  /** テキスト入力とワールド編集に合わせてOSメニューを更新する。@param なし @returns なし */
  syncCommands(): void {
    const focused = document.activeElement, text = focused instanceof HTMLTextAreaElement || focused instanceof HTMLInputElement && !['range', 'checkbox', 'color'].includes(focused.type);
    window.desktop?.setCommandState({ created: true, worldActive: true, undo: text || this.history.canUndo(), redo: text || this.history.canRedo(), rename: true, selectAll: text, copy: text, paste: text, textEditing: text, cut: text, mapName: this.state.info.name, busy: false });
  }
  /** 案内を画面に表示する。@param text 案内文 @returns なし */
  private notify(text: string): void { this.root.querySelector('.world-status')!.textContent = text; }
  /** 表示更新を次のフレームへまとめる。@param なし @returns なし */
  private requestRender(): void { if (this.closed || this.frame !== null) return; this.frame = requestAnimationFrame(this.render.bind(this)); }
  /** 表示範囲と共有ブロックキャッシュを使いワールドを描画する。@param なし @returns なし */
  private render(): void {
    this.frame = null; const width = this.stage.clientWidth, height = this.stage.clientHeight, ratio = Math.min(2, window.devicePixelRatio || 1); if (!width || !height) return;
    const doc = this.state.drawing; this.extent.style.width = `${Math.max(width, doc.cols * this.scale + 80)}px`; this.extent.style.height = `${Math.max(height, doc.rows * this.scale + 80)}px`;
    this.canvas.style.width = `${width}px`; this.canvas.style.height = `${height}px`; this.canvas.width = Math.ceil(width * ratio); this.canvas.height = Math.ceil(height * ratio);
    const ctx = this.ctx, x = 56 - this.stage.scrollLeft, y = 56 - this.stage.scrollTop;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.fillStyle = '#202328'; ctx.fillRect(0, 0, width, height);
    ctx.save(); ctx.beginPath(); ctx.rect(32, 32, width - 32, height - 32); ctx.clip(); drawDocument(ctx, doc, this.scale, x, y, true, this.tunnel.hiddenId()); this.track.draw(ctx, doc, this.scale, x, y); this.tunnel.draw(ctx, doc, this.scale, x, y);
    if (this.tool === 'route') drawRoute(ctx, this.route.path, this.route.stops, this.scale, x, y);
    const label = doc.labels.find(/** 選択した範囲を描く。@param item 名称範囲 @returns 対象か */ item => item.id === this.selectedLabel); if (label) outline(ctx, label.cells, this.scale, x, y, '#26734c');
    if (this.gesture && this.tool === 'name') { const a = this.gesture.start, b = this.gesture.last; ctx.strokeStyle = '#26734c'; ctx.lineWidth = 2; ctx.strokeRect(x + Math.min(a.x, b.x) * this.scale, y + Math.min(a.y, b.y) * this.scale, (Math.abs(a.x - b.x) + 1) * this.scale, (Math.abs(a.y - b.y) + 1) * this.scale); }
    drawLandmarks(ctx, this.state.landmarks, this.state.palette, this.scale, x, y, this.selectedLandmark);
    this.drawMeasurement(x, y);
    ctx.restore(); this.brush.draw(ctx); drawRulers(ctx, doc, this.scale, this.stage.scrollLeft - 24, this.stage.scrollTop - 24, width, height);
    this.root.querySelector('.world-zoom')!.textContent = `${Number((this.scale / 16 * 100).toFixed(1))}%`;
  }
  /** 計測値をセル数とkmで表示する。@param なし @returns 計測結果 */
  private measurementLabel(): string {
    if (!this.measure) return '';
    const cells = Math.hypot(this.measure.end.x - this.measure.start.x, this.measure.end.y - this.measure.start.y);
    return `${Number(cells.toFixed(2))} セル / ${Number((cells * this.state.info.cellKilometers).toFixed(2))} km`;
  }

  /** 計測線・両端・距離ラベルを表示位置に合わせて描く。@param ox 横原点 @param oy 縦原点 @returns なし */
  private drawMeasurement(ox: number, oy: number): void {
    if (this.tool !== 'measure' || !this.measure) return;
    const ctx = this.ctx, start = this.measure.start, end = this.measure.end;
    const x = ox + start.x * this.scale, y = oy + start.y * this.scale, ex = ox + end.x * this.scale, ey = oy + end.y * this.scale;
    ctx.save(); ctx.strokeStyle = '#df5f35'; ctx.fillStyle = '#df5f35'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
    for (const p of [start, end]) { ctx.beginPath(); ctx.arc(ox + p.x * this.scale, oy + p.y * this.scale, 4, 0, Math.PI * 2); ctx.fill(); }
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    const text = this.measurementLabel(), half = ctx.measureText(text).width / 2;
    const tx = Math.max(36 + half, Math.min(this.stage.clientWidth - half - 4, (x + ex) / 2)), ty = Math.max(50, Math.min(this.stage.clientHeight - 4, (y + ey) / 2 - 10));
    ctx.lineWidth = 4; ctx.strokeStyle = '#fffef9'; ctx.strokeText(text, tx, ty); ctx.fillText(text, tx, ty); ctx.restore();
  }

  /** 中央の位置を保ちながら倍率を変える。@param action 倍率操作 @returns なし */
  private zoom(action: string): void {
    const old = this.scale, center = { x: (this.stage.scrollLeft + this.stage.clientWidth / 2 - 56) / old, y: (this.stage.scrollTop + this.stage.clientHeight / 2 - 56) / old };
    if (action === 'zoom-fit') this.scale = Math.max(.05, Math.min(32, (this.stage.clientWidth - 80) / this.state.info.cols, (this.stage.clientHeight - 80) / this.state.info.rows));
    else this.scale = Math.max(.05, Math.min(64, old * (action === 'zoom-in' ? 1.25 : .8)));
    this.render(); this.stage.scrollLeft = action === 'zoom-fit' ? 0 : center.x * this.scale + 56 - this.stage.clientWidth / 2; this.stage.scrollTop = action === 'zoom-fit' ? 0 : center.y * this.scale + 56 - this.stage.clientHeight / 2;
  }
  /** 修飾キー付きホイールで拡大縮小する。@param event ホイール @returns なし */
  private wheel(event: WheelEvent): void { if (event.ctrlKey || event.metaKey) { event.preventDefault(); this.zoom(event.deltaY < 0 ? 'zoom-in' : 'zoom-out'); } }
  /** 編集用ショートカットを処理する。@param event キー入力 @returns なし */
  private keyboard(event: KeyboardEvent): void {
    if (document.querySelector('dialog[open]') || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    if (window.desktop && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); void this.command(event.shiftKey ? 'redo' : 'undo'); }
    else if (event.key === 'Enter' && (this.tool === 'track' || this.tool === 'tunnel')) { event.preventDefault(); this.confirm(); }
    else if (event.key === 'Escape') {
      if (this.tool === 'route') this.endRoute();
      else { this.cancelGesture(); if (this.tool === 'measure') { this.measure = null; this.tool = this.measurementTool; this.notify('計測を解除しました。'); } this.update(); }
    }
    else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); this.remove(); }
  }
  /** ルート探索とWorkerを終了し選択ツールに戻す。@param なし @returns なし */
  private endRoute(): void { this.route.clear(); this.tool = 'select'; this.update(); }
  /** 破棄を確認してワールド画面を閉じる。@param なし @returns 完了 */
  private async close(): Promise<void> {
    const values = await this.dialog.open('ワールドを閉じる', [], 'このワールドは保存できません。編集内容を破棄して閉じますか？', undefined, '破棄して閉じる'); if (!values) return;
    this.route.clear(); this.closed = true; document.removeEventListener('pen-brush-change', this.penListener); this.brush.dispose(); this.resize.disconnect(); window.removeEventListener('keydown', this.keyListener); window.removeEventListener('render-cache-ready', this.cacheListener); if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.root.remove(); document.querySelector<HTMLElement>('.shell')!.style.display = ''; this.onClose();
  }
}
