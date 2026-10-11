import { terrainPalette, railwayPalette } from '../components/environment-tools.ts';
import { isEnvironmentTool, paintEnvironment } from '../features/brush/environment.ts';
import { FloorplanEditor, PLAN_PALETTE } from '../features/floorplan/editor.ts';
import { drawFloorplan, drawRoomPreview, drawRoomRegion } from '../features/floorplan/render.ts';
import './style.css';
import { InputDialog } from '../components/dialog.ts';
import { type Cell, type CellKey, type Division, type Edge, type Facility, type MapDocument, type NameRange, type Tool } from '../models/map.ts';
import { bounds, cell, center, columnName, key, point, position, rectangle } from '../utils/grid.ts';
import { addEdge, addFacility, changeDivision, connectedPaint, createDocument, deleteLine, facilityCells, recenterFacility } from '../features/map/document.ts';
import { History } from '../features/history/history.ts';
import { drawDocument, drawRulers, outline } from '../features/canvas/render.ts';
import { download, parseDocument } from '../features/persistence/files.ts';
import { addEntrance, nearestEntrance } from '../features/placed-assets/entrances.ts';
import { paintStairs } from '../features/brush/stairs.ts';
import { placementError, stationsError } from '../features/brush/tracks.ts';
import { drawNorth, NORTH_DIRECTIONS } from '../features/map/orientation.ts';

/** 必須の画面要素を取得する。@param selector CSSセレクタ @returns 要素 */
function element<T extends HTMLElement>(selector: string): T { const result = document.querySelector<T>(selector); if (!result) throw new Error(`画面要素がありません: ${selector}`); return result; }

document.querySelector('#app')!.innerHTML = `
<div class="shell">
  <header class="header"><div class="brand">StoryMapEditor<small>マップ・間取り編集 · PHASE 2</small></div>
    <div class="header-actions"><button data-action="new">新規マップ</button><button data-action="open">開く</button><button data-action="save">保存</button><button data-action="export" class="primary">PNG出力</button></div></header>
  <div class="toolbar"><nav class="map-name breadcrumbs" id="map-name" aria-label="編集中の場所"></nav><button data-action="rename">名前変更</button><button data-action="undo" id="undo">戻す</button><button data-action="redo" id="redo">やり直す</button>
    <label>分割 <select id="division"><option>1</option><option>2</option><option selected>4</option></select></label>
    <button data-action="zoom-out" aria-label="縮小">−</button><span id="zoom">100%</span><button data-action="zoom-in" aria-label="拡大">＋</button></div>
  <main class="workspace">
    <aside class="sidebar"><div id="map-tools"><div class="section"><h3>操作</h3><button class="tool active" data-tool="select">選択・編集</button></div>
      ${terrainPalette('tool')}
      <div class="section rail-settings"><h3>階段</h3>
        <label>階段の向き<select id="stairs-direction"><option value="horizontal">横向き（縦線）</option><option value="vertical">縦向き（横線）</option></select></label>
        <button class="tool" data-tool="stairs">階段を上塗り</button><button class="tool" data-tool="stairs-erase">階段を消す</button>
        <p class="hint">基準セル単位で上塗りし、分割セルごとに段線を入れます。下地は街道・その他の道・石垣。Shiftで分割セル単位。</p></div>
      ${railwayPalette('tool')}
      <div class="section"><h3>配置</h3><button class="tool" data-tool="facility" draggable="true" id="facility-palette">施設を置く／ドラッグ</button></div>
      <div class="section"><h3>名称範囲</h3><button class="tool" data-tool="name">四角形で範囲選択</button><button class="tool" data-tool="name-brush">ブラシで範囲を追加</button><button class="side-action" data-action="make-name">範囲に名称を設定</button><button class="side-action" data-action="clear-range">範囲選択をクリア</button><p class="hint">範囲選択とブラシを併用できます。Option＋クリックで同種の塗りをまとめて選択。</p></div>
      </div><div id="plan-tools" hidden>${PLAN_PALETTE}</div><div class="section" id="brush-controls"><h3>ブラシサイズ</h3>        <label for="brush-size">ブラシサイズ（分割）</label><input id="brush-size" class="brush-size" type="range" min="0" max="2" step="1" value="0" aria-describedby="brush-size-info" />
        <div class="brush-ticks" aria-hidden="true"><span data-brush-division="1">1</span><span data-brush-division="2">2</span><span data-brush-division="4">4</span></div>
        <p class="hint" id="brush-size-info"></p></div>
    </aside>
    <section class="map-area"><div class="edge-bar"><button data-edge="left">左に列を追加</button><button data-edge="top">上に行を追加</button><button data-edge="right">右に列を追加</button></div>
      <div class="empty-map" id="empty-map"><h2>地域マップを作成</h2><p>基準セルの縮尺を選んで、編集を始めます。</p><button class="primary" data-action="new">新規マップを作成</button></div><div class="stage" id="stage"><div class="extent" id="extent"><canvas id="map-canvas" aria-label="地域マップ編集キャンバス" tabindex="0"></canvas></div></div>
      <div class="edge-bar"><button data-edge="bottom">下に行を追加</button></div></section>
    <aside class="sidebar inspector"><div class="section"><h3>マップ</h3><div class="info" id="map-info"></div>
      <label>北の向き<select id="north"><option value="top">上 ↑</option><option value="right">右 →</option><option value="bottom">下 ↓</option><option value="left">左 ←</option></select></label>
      </div>
      <div class="section"><h3>選択中</h3><div class="info" id="selection-info">選択なし</div><div id="selection-actions"></div></div>
      <div class="section"><label>施設・名称を選択<select id="objects"><option value="">選択なし</option></select></label></div>
      <div class="section"><h3>操作メモ</h3><p class="hint" id="operation-note">見出しクリックで行・列選択。Deleteまたは右クリックで削除。<br><br>施設はCommand＋ドラッグで移動。Command＋Shiftで細かく移動。<br><br>ラベルをドラッグすると、表示位置だけ移動します。</p></div>
    </aside>
  </main>
  <footer class="status"><span id="status">地域マップを作成して編集できます</span><span id="coordinates">左上原点 · X → / Y ↓</span></footer>
</div><div id="toast" class="toast" role="status" hidden></div><menu id="context" class="context" hidden></menu><input type="file" id="file" accept=".json,application/json" hidden />`;

type Selection = { kind: 'facility' | 'label'; id: string } | { kind: 'line'; axis: 'x' | 'y'; index: number } | null;
type Gesture = { mode: 'paint' | 'range' | 'move' | 'resize' | 'label' | 'shape' | 'entrance'; start: Cell; last: Cell; before: MapDocument; target?: string; entranceIndex?: number; initial?: Facility | NameRange; invalid?: string; fine: boolean; erase: boolean };

class Editor {
  doc = createDocument();
  private created = false;
  private canvas = element<HTMLCanvasElement>('#map-canvas');
  private stage = element('#stage');
  private extent = element('#extent');
  private context = this.canvas.getContext('2d')!;
  private dialog = new InputDialog();
  private history = new History();
  private floorplan = new FloorplanEditor({ document: this.document.bind(this), replace: this.replace.bind(this), commit: this.commit.bind(this), refresh: this.update.bind(this), notify: this.message.bind(this), dialog: this.dialog, scale: this.scale.bind(this) });
  private tool: Tool = 'select';
  private brushDivision: Division = 1;
  private selection: Selection = null;
  private nameCells = new Set<CellKey>();
  private editingFacility: string | null = null;
  private gesture: Gesture | null = null;
  private zoom = 1;
  private dirty = false;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  /** 画面のイベントと初期表示を用意する。@param なし @returns 編集画面 */
  constructor() {
    document.addEventListener('click', this.click.bind(this)); document.addEventListener('keydown', this.keyboard.bind(this));
    this.canvas.addEventListener('pointerdown', this.down.bind(this)); this.canvas.addEventListener('pointermove', this.move.bind(this));
    this.canvas.addEventListener('pointerup', this.up.bind(this)); this.canvas.addEventListener('pointercancel', this.cancelGesture.bind(this));
    this.canvas.addEventListener('contextmenu', this.contextMenu.bind(this)); this.stage.addEventListener('scroll', this.render.bind(this));
    this.canvas.addEventListener('dragover', this.dragOver.bind(this)); this.canvas.addEventListener('drop', this.drop.bind(this));
    element('#facility-palette').addEventListener('dragstart', this.dragStart.bind(this));
    element('#station-palette').addEventListener('dragstart', this.dragStart.bind(this));
    element('#plan-station-palette').addEventListener('dragstart', this.dragStart.bind(this));
    element('#division').addEventListener('change', this.divisionChange.bind(this)); element('#objects').addEventListener('change', this.objectChange.bind(this));
    element('#brush-size').addEventListener('input', this.brushSizeChange.bind(this));
    element('#north').addEventListener('change', this.northChange.bind(this));
    element('#file').addEventListener('change', this.load.bind(this)); new ResizeObserver(this.render.bind(this)).observe(this.stage);
    window.addEventListener('beforeunload', this.beforeUnload.bind(this));
    window.desktop?.onAction(this.menuAction.bind(this));
    this.update();
  }
  /** アプリメニューのUndo・Redoを処理する。@param action 操作名 @returns なし */
  private menuAction(action: 'undo' | 'redo'): void {
    const focused = document.activeElement;
    if (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) { document.execCommand(action); return; }
    if (!document.querySelector('dialog[open]')) element(`#${action}`).click();
  }
  /** 施設と間取りを含む保存文書を返す。@param なし @returns 文書 */
  private document(): MapDocument { return this.doc; }
  /** 履歴や中断から文書を置き換える。@param doc 文書 @returns なし */
  private replace(doc: MapDocument): void { this.doc = doc; }
  /** 表示上のセルサイズを返す。@param なし @returns 基準セルの画素数 */
  private scale(): number { return 32 * this.zoom; }
  /** イベント位置をサブガイドセルに変換する。@param event ポインタイベント @returns セル位置 */
  private at(event: MouseEvent): Cell {
    const p = this.pointerPosition(event); return { x: Math.floor(p.x), y: Math.floor(p.y) };
  }
  /** ポインタ位置を小数を保持したサブガイド座標へ変換する。@param event ポインタイベント @returns 位置 */
  private pointerPosition(event: MouseEvent): Cell {
    const rect = this.canvas.getBoundingClientRect(), step = this.scale() / this.doc.division;
    return { x: (event.clientX - rect.left + this.stage.scrollLeft - 32) / step, y: (event.clientY - rect.top + this.stage.scrollTop - 32) / step };
  }
  /** セルがマップ内か判定する。@param p セル位置 @returns 内側ならtrue */
  private inside(p: Cell): boolean { return p.x >= 0 && p.y >= 0 && p.x < this.doc.cols * this.doc.division && p.y < this.doc.rows * this.doc.division; }
  /** セル位置をマップ内に収める。@param p 位置 @returns 範囲内の位置 */
  private clamp(p: Cell): Cell { return { x: Math.max(0, Math.min(this.doc.cols * this.doc.division - 1, p.x)), y: Math.max(0, Math.min(this.doc.rows * this.doc.division - 1, p.y)) }; }
  /** 編集前の文書を履歴へ保存する。@param before 編集前 @returns なし */
  private commit(before: MapDocument): void { this.history.record(before); this.dirty = true; this.update(); }
  /** エラーまたは通知を表示する。@param message 内容 @param error エラー状態 @returns なし */
  private message(message: string, error = false): void {
    const toast = element('#toast'); toast.textContent = message; toast.className = error ? 'toast error' : 'toast'; toast.hidden = false;
    clearTimeout(this.toastTimer); this.toastTimer = setTimeout(this.hideMessage.bind(this), error ? 7000 : 4000);
    element('#status').textContent = message;
  }
  /** 通知を閉じる。@param なし @returns なし */
  private hideMessage(): void { element('#toast').hidden = true; }
  /** 描画と情報パネルを更新する。@param なし @returns なし */
  private update(): void {
    this.floorplan.reconcile();
    const plan = this.floorplan.plan(), view = plan ?? this.doc, crumbs = element('#map-name'); crumbs.replaceChildren();
    const mapButton = document.createElement('button'); mapButton.dataset.action = 'map-back'; mapButton.textContent = this.created ? this.doc.name : 'マップ未作成'; mapButton.disabled = !this.created; crumbs.append(mapButton);
    if (plan) { const facility = document.createElement('span'); facility.textContent = ` > ${this.floorplan.facility()!.name} > ${plan.level}`; crumbs.append(facility); }
    if (this.dirty) crumbs.append(' •');
    element('#map-tools').hidden = !!plan; element('#plan-tools').hidden = !plan; element('#empty-map').hidden = this.created;
    this.canvas.hidden = !this.created; const brushControls = element('#brush-controls'); brushControls.hidden = !this.created;
    const firstSection = element(plan ? '#plan-tools' : '#map-tools').querySelector('.section')!; if (firstSection.nextElementSibling !== brushControls) firstSection.after(brushControls);
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-edge], [data-tool]')) button.disabled = !this.created;
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action="save"], [data-action="export"], [data-action="zoom-in"], [data-action="zoom-out"]')) button.disabled = !this.created;
    element<HTMLButtonElement>('[data-action="rename"]').disabled = !this.created || !!plan;
    element<HTMLSelectElement>('#north').disabled = !this.created || !!plan; element<HTMLSelectElement>('#division').disabled = !this.created;
    element('#map-info').textContent = this.created ? `${view.cols}列 × ${view.rows}行\n${view.cellMeters}m / 基準セル\n${view.cols * view.cellMeters}m × ${view.rows * view.cellMeters}m\n編集刻み ${view.cellMeters / view.division}m` : '「新規マップ」で縮尺を選択してください。';
    element('#map-info').style.whiteSpace = 'pre-line'; element('#map-info').previousElementSibling!.textContent = plan ? '間取り' : 'マップ';
    this.canvas.setAttribute('aria-label', plan ? '間取り編集キャンバス' : '地域マップ編集キャンバス');
    element<HTMLSelectElement>('#division').value = String(view.division); element('#zoom').textContent = `${Math.round(this.zoom * 100)}%`;
    element<HTMLSelectElement>('#north').value = this.doc.north;
    element<HTMLButtonElement>('#undo').disabled = !this.created || !this.history.canUndo(); element<HTMLButtonElement>('#redo').disabled = !this.created || !this.history.canRedo();
    for (const button of document.querySelectorAll<HTMLElement>('[data-tool]')) button.classList.toggle('active', button.dataset.tool === this.tool && !this.editingFacility);
    element('#operation-note').textContent = plan ? '敷地・床はブラシで編集。壁・塀はドラッグで描き、選択した終点アンカーで長さを変更。選択・編集でCommand＋ドラッグすると建具も追従して移動。閉塞範囲を「部屋を設定」で登録。Command＋Shift＋室内ドラッグで部屋を移動・コピー。カットは交点で2本に分割。選択・壁・塀ツールでShift＋クリックするとサブガイド1区間を削除。戸・窓は壁、門は塀の上で始点から終点へドラッグして配置。Deleteで選択要素を削除。マップ名をクリックすると戻ります。' : '見出しクリックで行・列選択。Deleteまたは右クリックで削除。施設はCommand＋ドラッグで移動。右クリック「間取りの編集」で1階を開きます。';
    element<HTMLSelectElement>('#objects').parentElement!.hidden = !!plan;
    this.updateBrushControls(); if (plan) this.floorplan.update(); else this.inspector(); this.render();
  }
  /** 地域マップの北方向を変更し履歴へ保存する。@param event 方位選択 @returns なし */
  private northChange(event: Event): void {
    if (!this.created || this.floorplan.plan()) return;
    const north = (event.target as HTMLSelectElement).value as Edge; if (north === this.doc.north) return;
    const before = structuredClone(this.doc); this.doc.north = north; this.commit(before);
    this.message(`北の向きを${NORTH_DIRECTIONS[north].name}に設定しました。`);
  }
  /** 通常ブラシの分割サイズを切り替える。@param event スライダー入力 @returns なし */
  private brushSizeChange(event: Event): void {
    const requested = 2 ** Number((event.target as HTMLInputElement).value);
    if (this.floorplan.plan()) { this.floorplan.brushDivision = Math.min(requested, this.floorplan.plan()!.division) as Division; this.updateBrushControls(); return; }
    this.brushDivision = Math.min(requested, this.doc.division) as Division;
    if (requested > this.doc.division) this.message(`このサイズを使うには、マップの分割を${requested}にしてください。`);
    this.updateBrushControls();
  }
  /** マップの刻みに合わせてブラシサイズと説明を表示する。@param なし @returns なし */
  private updateBrushControls(): void {
    const plan = this.floorplan.plan();
    if (plan) {
      this.floorplan.brushDivision = Math.min(this.floorplan.brushDivision, plan.division) as Division;
      const slider = element<HTMLInputElement>('#brush-size'); slider.value = String(Math.log2(this.floorplan.brushDivision)); slider.setAttribute('aria-valuetext', `基準セルの1/${this.floorplan.brushDivision}`);
      for (const tick of document.querySelectorAll<HTMLElement>('[data-brush-division]')) tick.classList.toggle('unavailable', Number(tick.dataset.brushDivision) > plan.division);
      element('#brush-size-info').textContent = `通常：一辺${1 / this.floorplan.brushDivision}m。Shift併用：${1 / plan.division}m。敷地・床・消去に共通。`; return;
    }
    this.brushDivision = Math.min(this.brushDivision, this.doc.division) as Division;
    const slider = element<HTMLInputElement>('#brush-size'); slider.value = String(Math.log2(this.brushDivision));
    const size = this.brushDivision === 1 ? '基準セル1個' : `基準セルの1/${this.brushDivision}（一辺）`;
    slider.setAttribute('aria-valuetext', size);
    for (const tick of document.querySelectorAll<HTMLElement>('[data-brush-division]')) tick.classList.toggle('unavailable', Number(tick.dataset.brushDivision) > this.doc.division);
    element('#brush-size-info').textContent = `通常：${size}。Shift併用：サブガイド1セル。地形・軌道・消しゴム・名称範囲に共通。`;
  }
  /** 選択中の対象を返す。@param なし @returns 施設または名称 */
  private selected(): Facility | NameRange | undefined {
    if (this.selection?.kind === 'facility') return this.doc.facilities.find(this.matchesSelection.bind(this));
    if (this.selection?.kind === 'label') return this.doc.labels.find(this.matchesSelection.bind(this)); return undefined;
  }
  /** IDが選択対象と一致するか判定する。@param item 対象 @returns 一致可否 */
  private matchesSelection(item: { id: string }): boolean { return this.selection !== null && 'id' in this.selection && item.id === this.selection.id; }
  /** 右側の情報と操作を表示する。@param なし @returns なし */
  private inspector(): void {
    const object = this.selected(), info = element('#selection-info'), actions = element('#selection-actions'); actions.replaceChildren();
    const choices = element<HTMLSelectElement>('#objects'); choices.replaceChildren(new Option('選択なし', ''));
    for (const facility of this.doc.facilities) choices.add(new Option(`${facility.kind === 'station' ? '駅' : '施設'} · ${facility.name}`, `facility:${facility.id}`));
    for (const label of this.doc.labels) choices.add(new Option(`名称 · ${label.name}`, `label:${label.id}`));
    if (this.selection && 'id' in this.selection) choices.value = `${this.selection.kind}:${this.selection.id}`;
    if (this.editingFacility) { info.textContent = '施設の形状をブラシ編集中\nShiftで形状を削る'; this.actionButton(actions, 'finish-shape', '形状編集を終了'); }
    else if (this.selection?.kind === 'line') { info.textContent = this.selection.axis === 'x' ? `列${columnName(this.selection.index)}を選択` : `行${this.selection.index + 1}を選択`; this.actionButton(actions, 'delete', '選択行・列を削除'); }
    else if (object) {
      info.textContent = object.name; this.actionButton(actions, 'object-name', '名称を設定'); this.actionButton(actions, 'font', `文字サイズ · ${object.fontSize}`);
      if ('origin' in object) {
        this.actionButton(actions, 'floorplan', '間取りの編集');
        this.actionButton(actions, 'shape', 'ブラシで形状を変更');
        if (object.kind !== 'station') this.actionButton(actions, 'color', object.appeared ? '未登場にする（白）' : '登場にする（オレンジ）');
        this.actionButton(actions, 'remove-entrances', '追加の出入り口を削除', object.entrances.length === 1);
        const hint = document.createElement('p'); hint.className = 'hint'; hint.textContent = `出入り口：標準1・追加${object.entrances.length - 1}/3。三角をドラッグすると、サブガイドの半分の刻みで辺と向きを変更できます。`; actions.append(hint);
      }
      else { this.actionButton(actions, 'edit-range', '名称範囲を編集'); }
      this.actionButton(actions, 'delete', '選択した対象を削除');
    } else info.textContent = this.nameCells.size ? `${this.nameCells.size}サブガイドセルを名称範囲に選択` : '選択なし';
    info.style.whiteSpace = 'pre-line';
  }
  /** データ操作ボタンを作る。@param parent 追加先 @param action 操作名 @param text 表示文 @param disabled 無効にするか @returns なし */
  private actionButton(parent: HTMLElement, action: string, text: string, disabled = false): void { const button = document.createElement('button'); button.dataset.action = action; button.textContent = text; button.className = 'side-action'; button.disabled = disabled; parent.append(button); }
  /** 見えている領域だけのキャンバスを描く。@param なし @returns なし */
  private render(): void {
    const width = this.stage.clientWidth, height = this.stage.clientHeight; if (!width || !height) return;
    if (!this.created) { this.extent.style.width = '100%'; this.extent.style.height = '100%'; return; }
    const plan = this.floorplan.plan();
    if (plan) {
      const dpr = window.devicePixelRatio || 1;
      this.extent.style.width = `${plan.cols * this.scale() + 64}px`; this.extent.style.height = `${plan.rows * this.scale() + 64}px`;
      this.canvas.style.width = `${width}px`; this.canvas.style.height = `${height}px`; this.canvas.width = Math.round(width * dpr); this.canvas.height = Math.round(height * dpr);
      const ctx = this.context; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#202328'; ctx.fillRect(0, 0, width, height);
      drawFloorplan(ctx, plan, this.scale(), 32 - this.stage.scrollLeft, 32 - this.stage.scrollTop, true, this.floorplan.selection && 'id' in this.floorplan.selection ? this.floorplan.selection.id : undefined, this.floorplan.gesture?.wall, this.floorplan.gesture?.fixture);
      if (this.floorplan.roomRegionPreview) drawRoomRegion(ctx, this.floorplan.roomRegionPreview, this.scale(), plan.division, 32 - this.stage.scrollLeft, 32 - this.stage.scrollTop);
      if (this.floorplan.roomPreview) drawRoomPreview(ctx, this.floorplan.roomPreview, this.scale(), 32 - this.stage.scrollLeft, 32 - this.stage.scrollTop);
      drawRulers(ctx, plan, this.scale(), this.stage.scrollLeft, this.stage.scrollTop, width, height);
      const selection = this.floorplan.selection; if (selection?.kind === 'line') { ctx.fillStyle = '#39724c33'; if (selection.axis === 'x') ctx.fillRect(32 + selection.index * this.scale() - this.stage.scrollLeft, 0, this.scale(), height); else ctx.fillRect(0, 32 + selection.index * this.scale() - this.stage.scrollTop, width, this.scale()); }
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    this.extent.style.width = `${this.doc.cols * this.scale() + 64}px`; this.extent.style.height = `${this.doc.rows * this.scale() + 64}px`;
    this.canvas.style.width = `${width}px`; this.canvas.style.height = `${height}px`; this.canvas.width = Math.round(width * dpr); this.canvas.height = Math.round(height * dpr);
    const ctx = this.context; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#202328'; ctx.fillRect(0, 0, width, height);
    const ox = 32 - this.stage.scrollLeft, oy = 32 - this.stage.scrollTop, step = this.scale() / this.doc.division;
    drawDocument(ctx, this.doc, this.scale(), ox, oy, true);
    if (this.nameCells.size) { ctx.fillStyle = '#538f6638'; for (const value of this.nameCells) { const p = cell(value); ctx.fillRect(ox + p.x * step, oy + p.y * step, step, step); } outline(ctx, [...this.nameCells], step, ox, oy, '#4c8d61'); }
    if (this.gesture?.mode === 'range') outline(ctx, rectangle(this.gesture.start, this.gesture.last), step, ox, oy, '#447953');
    const object = this.selected();
    if (object) {
      const cells = 'origin' in object ? facilityCells(object, this.doc.division) : object.cells;
      outline(ctx, cells, step, ox, oy, '#2c7653');
      if ('origin' in object && !object.brushed) { const b = bounds(cells); ctx.fillStyle = '#2d7252'; ctx.fillRect(ox + (b.x + b.width) * step - 5, oy + (b.y + b.height) * step - 5, 10, 10); }
    }
    drawRulers(ctx, this.doc, this.scale(), this.stage.scrollLeft, this.stage.scrollTop, width, height);
    if (this.selection?.kind === 'line') { ctx.fillStyle = '#39724c33'; if (this.selection.axis === 'x') ctx.fillRect(32 + this.selection.index * this.scale() - this.stage.scrollLeft, 0, this.scale(), height); else ctx.fillRect(0, 32 + this.selection.index * this.scale() - this.stage.scrollTop, width, this.scale()); }
  }
  /** クリックされた操作を実行する。@param event クリック @returns 非同期操作の完了 */
  private async click(event: MouseEvent): Promise<void> {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button'); element('#context').hidden = true; if (!button || button.disabled) return;
    try {
      if (button.dataset.action === 'map-back') { this.floorplan.close(); this.selection = null; this.stage.scrollTo(0, 0); this.update(); return; }
      if (!this.created && button.dataset.action !== 'new' && button.dataset.action !== 'open') return;
      if (this.floorplan.plan() && (button.dataset.planTool || button.dataset.edge || button.dataset.action?.startsWith('plan-'))) { await this.floorplan.action(button); return; }
      if (button.dataset.action === 'floorplan-delete') { const facility = this.selected(); if (facility && 'origin' in facility) await this.floorplan.removeData(facility); return; }
      if (button.dataset.action === 'floorplan') { const facility = this.selected(); if (facility && 'origin' in facility) { this.editingFacility = null; await this.floorplan.open(facility); this.stage.scrollTo(0, 0); this.update(); } return; }
      if (button.dataset.tool) { this.tool = button.dataset.tool as Tool; this.editingFacility = null; this.selection = null; this.update(); return; }
      if (button.dataset.edge) { await this.add(button.dataset.edge as Edge); return; }
      const action = button.dataset.action;
      if (action === 'new') await this.newMap();
      if (action === 'open') { element<HTMLInputElement>('#file').value = ''; element('#file').click(); }
      if (action === 'save') await this.save();
      if (action === 'export') this.exportPNG();
      if (action === 'undo' || action === 'redo') { this.cancelGesture(); this.floorplan.selection = null; this.doc = action === 'undo' ? this.history.undo(this.doc) : this.history.redo(this.doc); this.selection = null; this.editingFacility = null; this.nameCells.clear(); this.dirty = true; this.update(); }
      if (action === 'zoom-in' || action === 'zoom-out') { this.zoom = Math.max(.4, Math.min(2, this.zoom + (action === 'zoom-in' ? .2 : -.2))); this.update(); }
      if (action === 'rename') { const values = await this.dialog.open('マップ名', [{ id: 'name', label: '名前', value: this.doc.name }]); if (values) { const before = structuredClone(this.doc); this.doc.name = values.name; this.commit(before); } }
      if (action === 'clear-range') { this.nameCells.clear(); this.update(); }
      if (action === 'make-name') await this.makeName();
      if (action === 'delete') this.removeSelected();
      if (action === 'object-name' || action === 'font') await this.editObject(action);
      if (action === 'color') { const object = this.selected(); if (object && 'appeared' in object) { const before = structuredClone(this.doc); object.appeared = !object.appeared; this.commit(before); } }
      if (action === 'shape') await this.beginShape();
      if (action === 'finish-shape') { this.editingFacility = null; this.update(); }
      if (action === 'add-entrance' || action === 'remove-entrances') {
        const object = this.selected(); if (object && 'origin' in object) {
          const before = structuredClone(this.doc);
          if (action === 'add-entrance') addEntrance(object, this.doc.division); else object.entrances.splice(1);
          this.commit(before);
        }
      }
      if (action === 'edit-range') { const object = this.selected(); if (object && !('origin' in object)) { this.nameCells = new Set(object.cells); this.tool = 'name'; this.message('範囲選択やブラシで追加し、「範囲に名称を設定」で更新できます。'); this.update(); } }
    } catch (error) { this.message(error instanceof Error ? error.message : '操作を実行できませんでした。', true); }
  }
  /** 新規マップの入力を受け付ける。@param なし @returns 操作完了 */
  private async newMap(): Promise<void> {
    if (this.dirty) { const choice = await this.dialog.open('新しいマップを作成', [{ id: 'choice', label: '保存していない編集があります', value: 'キャンセル', type: 'select', options: ['キャンセル', '編集を破棄して作成'] }]); if (!choice || choice.choice === 'キャンセル') return; }
    const values = await this.dialog.open('地域マップを作成', [
      { id: 'name', label: 'マップ名', value: '新しい地域マップ' },
      { id: 'cols', label: '列数（16〜256）', value: '50', type: 'number', min: 16, max: 256 },
      { id: 'rows', label: '行数（16〜256）', value: '50', type: 'number', min: 16, max: 256 },
      { id: 'meters', label: '基準セル（m）', value: '5', type: 'select', options: ['5', '10', '20'] },
    ], '', this.creationNote);
    if (!values) return;
    const next = createDocument(Number(values.cols), Number(values.rows), Number(values.meters) as 5 | 10 | 20); next.name = values.name;
    this.floorplan.activeId = null; this.created = true; this.zoom = 1; this.doc = next;
    this.history.clear(); this.selection = null; this.nameCells.clear(); this.editingFacility = null; this.dirty = true; this.stage.scrollTo(0, 0); this.update();
    this.message(`${this.doc.cols * this.doc.cellMeters}m × ${this.doc.rows * this.doc.cellMeters}mの地域マップを作成しました。`);
  }
  /** 作成画面に実際の描画範囲を表示する。@param values 入力値 @returns 説明文 */
  private creationNote(values: Record<string, string>): string {
    const cols = Number(values.cols), rows = Number(values.rows), meters = Number(values.meters);
    const range = Number.isInteger(cols) && Number.isInteger(rows) && cols >= 16 && rows >= 16 && cols <= 256 && rows <= 256 ? `描画範囲：${cols * meters}m × ${rows * meters}m` : '列数・行数は16〜256の整数で入力してください。';
    return `${range}\n50×50の場合：5m＝250m四方 / 10m＝500m四方 / 20m＝1km四方。\n基準セルの縮尺は作成後に変更できません。`;
  }
  /** 端への追加数を入力する。@param edge 追加側 @returns 操作完了 */
  private async add(edge: Edge): Promise<void> {
    const max = 256 - (edge === 'left' || edge === 'right' ? this.doc.cols : this.doc.rows); if (!max) throw new Error('上限256に達しているため追加できません。');
    const values = await this.dialog.open('空白の行・列を追加', [{ id: 'count', label: `追加数（最大${max}）`, value: '1', type: 'number', min: 1, max }]);
    if (!values) return; const before = structuredClone(this.doc); addEdge(this.doc, edge, Number(values.count)); this.selection = null; this.nameCells.clear(); this.commit(before);
  }
  /** 名称範囲を作成または更新する。@param なし @returns 操作完了 */
  private async makeName(): Promise<void> {
    if (!this.nameCells.size) throw new Error('まず名称の範囲を選択・ブラシ描画してください。');
    const selected = this.selected(), existing = selected && !('origin' in selected) ? selected : null;
    const values = await this.dialog.open(existing ? '名称範囲を更新' : '名称範囲を設定', [{ id: 'name', label: '名称', value: existing?.name ?? '' }, { id: 'size', label: 'フォントサイズ（8〜72）', value: String(existing?.fontSize ?? 18), type: 'number', min: 8, max: 72 }]);
    if (!values) return; const before = structuredClone(this.doc), cells = [...this.nameCells];
    const label: NameRange = { id: existing?.id ?? crypto.randomUUID(), name: values.name, cells, fontSize: Number(values.size), label: center(cells, this.doc.division) };
    if (existing) this.doc.labels[this.doc.labels.indexOf(existing)] = label; else this.doc.labels.push(label);
    this.nameCells.clear(); this.selection = { kind: 'label', id: label.id }; this.tool = 'select'; this.commit(before);
  }
  /** 名称またはサイズを変更する。@param action 操作種別 @returns 操作完了 */
  private async editObject(action: string): Promise<void> {
    const object = this.selected(); if (!object) return;
    const values = await this.dialog.open(action === 'font' ? 'フォントサイズ' : '名称設定', action === 'font' ? [{ id: 'size', label: 'フォントサイズ（8〜72）', value: String(object.fontSize), type: 'number', min: 8, max: 72 }] : [{ id: 'name', label: '名称', value: object.name }]);
    if (!values) return; const before = structuredClone(this.doc); if (action === 'font') object.fontSize = Number(values.size); else object.name = values.name; this.commit(before);
  }
  /** 多角形編集へ切り替える。@param なし @returns 操作完了 */
  private async beginShape(): Promise<void> {
    const object = this.selected(); if (!object || !('origin' in object)) return;
    if (!object.brushed) {
      const values = await this.dialog.open('施設の形状をブラシで編集', [], 'ブラシで形状を編集すると、アンカーによる拡大・縮小はできなくなります。以後の形状変更はブラシで行ってください。', undefined, 'ブラシ編集を開始');
      if (!values) return; const before = structuredClone(this.doc); object.brushed = true; this.commit(before);
    }
    this.editingFacility = object.id; this.update();
  }
  /** 選択対象を削除する。@param なし @returns なし */
  private removeSelected(): void {
    if (!this.selection) return; const before = structuredClone(this.doc);
    if (this.selection.kind === 'line') deleteLine(this.doc, this.selection.axis, this.selection.index);
    else if (this.selection.kind === 'facility') this.doc.facilities = this.doc.facilities.filter(this.notSelected.bind(this));
    else this.doc.labels = this.doc.labels.filter(this.notSelected.bind(this));
    this.selection = null; this.editingFacility = null; this.nameCells.clear(); this.commit(before);
  }
  /** 選択されていない要素を判定する。@param item 対象 @returns 非選択ならtrue */
  private notSelected(item: { id: string }): boolean { return !this.matchesSelection(item); }
  /** マップをJSONとして保存する。@param なし @returns 保存操作の完了 */
  private async save(): Promise<void> {
    const snapshot = JSON.stringify(this.doc);
    const saved = await download(new Blob([JSON.stringify(this.doc, null, 2)], { type: 'application/json' }), `${this.doc.name}.storymap.json`);
    if (!saved) return; if (JSON.stringify(this.doc) === snapshot) this.dirty = false; this.update(); this.message('保存ファイルを書き出しました。');
  }
  /** 地図をPNGに出力する。@param なし @returns なし */
  private exportPNG(): void {
    const plan = this.floorplan.plan(), filename = `${this.doc.name}${plan ? `-${this.floorplan.facility()!.name}-${plan.level}` : ''}.png`; if (plan) {
      const canvas = document.createElement('canvas'), footer = 48, scale = Math.min(32, 4096 / plan.cols, (4096 - footer) / plan.rows), height = Math.round(plan.rows * scale); canvas.width = Math.round(plan.cols * scale); canvas.height = height + footer;
      const ctx = canvas.getContext('2d')!; drawFloorplan(ctx, plan, scale, 0, 0, false); ctx.fillStyle = '#fffef9'; ctx.fillRect(0, height, canvas.width, footer); drawNorth(ctx, this.doc.north, 16, height + footer / 2); canvas.toBlob(this.pngReady.bind(this, filename), 'image/png'); return;
    }
    const canvas = document.createElement('canvas'), footer = 48, scale = Math.min(32, 4096 / this.doc.cols, (4096 - footer) / this.doc.rows), mapHeight = Math.round(this.doc.rows * scale);
    canvas.width = Math.round(this.doc.cols * scale); canvas.height = mapHeight + footer;
    const ctx = canvas.getContext('2d')!; drawDocument(ctx, this.doc, scale, 0, 0, false);
    ctx.fillStyle = '#fffef9'; ctx.fillRect(0, mapHeight, canvas.width, footer); drawNorth(ctx, this.doc.north, 16, mapHeight + footer / 2);
    canvas.toBlob(this.pngReady.bind(this, filename), 'image/png');
  }
  /** PNG生成結果を保存する。@param filename 出力名 @param blob PNGデータ @returns 保存操作の完了 */
  private async pngReady(filename: string, blob: Blob | null): Promise<void> {
    try { if (blob) { if (await download(blob, filename)) this.message('編集枠を除いたPNGを書き出しました。'); } else this.message('PNGを書き出せませんでした。', true); }
    catch (error) { this.message((error as Error).message, true); }
  }
  /** ファイルを検証して読み込む。@param event ファイル選択 @returns 操作完了 */
  private async load(event: Event): Promise<void> {
    try {
      const file = (event.target as HTMLInputElement).files?.[0]; if (!file) return;
      if (file.size > 100 * 1024 * 1024) throw new Error('100MBを超えるファイルは開けません。');
      const next = parseDocument(await file.text());
      if (this.dirty) { const values = await this.dialog.open('保存していない編集があります', [{ id: 'choice', label: '現在の編集', type: 'select', value: 'キャンセル', options: ['キャンセル', '破棄して開く'] }]); if (!values || values.choice === 'キャンセル') return; }
      this.floorplan.activeId = null; this.created = true; this.zoom = 1; this.doc = next; this.history.clear(); this.selection = null; this.editingFacility = null; this.nameCells.clear(); this.dirty = false; this.stage.scrollTo(0, 0); this.update(); this.message('マップを読み込みました。');
    } catch (error) { this.message(error instanceof Error ? error.message : 'ファイルを開けませんでした。', true); }
  }
  /** 分割数変更を検証して適用する。@param event 選択変更 @returns なし */
  private divisionChange(event: Event): void {
    if (!this.created) return;
    try { if (this.floorplan.plan()) { this.floorplan.division(Number((event.target as HTMLSelectElement).value) as Division); return; } const before = structuredClone(this.doc); this.doc = changeDivision(this.doc, Number((event.target as HTMLSelectElement).value) as Division); this.nameCells.clear(); this.commit(before); }
    catch (error) { this.update(); this.message((error as Error).message, true); }
  }
  /** 一覧から編集対象を選ぶ。@param event 一覧選択 @returns なし */
  private objectChange(event: Event): void { const [kind, id] = (event.target as HTMLSelectElement).value.split(':'); this.selection = id ? { kind: kind as 'facility' | 'label', id } : null; this.editingFacility = null; this.tool = 'select'; this.update(); }
  /** 未保存の編集を閉じる前に確認する。@param event 終了イベント @returns なし */
  private beforeUnload(event: BeforeUnloadEvent): void { if (this.dirty) { event.preventDefault(); event.returnValue = ''; } }
  /** ショートカットキーを処理する。@param event キー入力 @returns なし */
  private keyboard(event: KeyboardEvent): void {
    if (!this.created || document.querySelector('dialog[open]') || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    try {
      if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); if (this.floorplan.plan()) void this.floorplan.remove().catch(this.saveError.bind(this)); else this.removeSelected(); }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); this.cancelGesture(); this.floorplan.selection = null; this.doc = event.shiftKey ? this.history.redo(this.doc) : this.history.undo(this.doc); this.selection = null; this.editingFacility = null; this.nameCells.clear(); this.dirty = true; this.update(); }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void this.save().catch(this.saveError.bind(this)); }
      if (event.key === 'Escape') { this.floorplan.cancel(); this.cancelGesture(); this.floorplan.selection = null; this.editingFacility = null; this.selection = null; element('#context').hidden = true; this.update(); }
    } catch (error) { this.message((error as Error).message, true); }
  }
  /** 非同期保存の失敗を通知する。@param error 保存エラー @returns なし */
  private saveError(error: Error): void { this.message(error.message, true); }
  /** ラベルをクリックで見つける。@param p セル @returns ラベルの選択情報 */
  private labelAt(p: Cell): Selection {
    const all: Array<{ kind: 'facility' | 'label'; object: Facility | NameRange }> = [];
    for (const f of this.doc.facilities) all.push({ kind: 'facility', object: f }); for (const l of this.doc.labels) all.push({ kind: 'label', object: l });
    for (const item of all.reverse()) {
      const at = position(item.object.label, this.doc.division), width = Math.min(bounds('origin' in item.object ? item.object.cells : item.object.cells).width, item.object.name.length * item.object.fontSize * this.doc.division / 32);
      if (Math.abs(p.x - at.x) <= Math.max(.5, width / 2) && Math.abs(p.y - at.y) <= Math.max(.5, item.object.fontSize * this.doc.division / 64)) return { kind: item.kind, id: item.object.id };
    }
    return null;
  }
  /** セルの施設を上から見つける。@param p セル @returns 施設 */
  private facilityAt(p: Cell): Facility | undefined {
    for (let i = this.doc.facilities.length - 1; i >= 0; i--) if (facilityCells(this.doc.facilities[i], this.doc.division).includes(key(p.x, p.y))) return this.doc.facilities[i]; return undefined;
  }
  /** ポインタが指す出入り口を表示上の大きさで探す。@param event ポインタイベント @returns 施設と出入り口番号 */
  private entranceAt(event: MouseEvent): { facility: Facility; index: number } | undefined {
    const p = this.pointerPosition(event), n = this.doc.division, tolerance = 8 * this.zoom;
    for (let i = this.doc.facilities.length - 1; i >= 0; i--) {
      const facility = this.doc.facilities[i], origin = position(facility.origin, n);
      for (let index = facility.entrances.length - 1; index >= 0; index--) {
        const entrance = facility.entrances[index], dx = (p.x - origin.x - entrance.x * n) * this.scale() / n, dy = (p.y - origin.y - entrance.y * n) * this.scale() / n;
        if (Math.hypot(dx, dy) <= tolerance) return { facility, index };
      }
    }
    return undefined;
  }
  /** ドラッグ操作を開始する。@param event 開始イベント @returns なし */
  private down(event: PointerEvent): void {
    if (!this.created) return;
    if (this.floorplan.plan()) { void this.floorplan.down(event).catch(this.saveError.bind(this)); return; }
    if (event.button !== 0) return; element('#context').hidden = true; this.canvas.focus();
    const p = this.at(event), rect = this.canvas.getBoundingClientRect(), localX = event.clientX - rect.left, localY = event.clientY - rect.top;
    const entrance = !this.editingFacility && !event.metaKey && !event.ctrlKey ? this.entranceAt(event) : undefined;
    if (entrance) {
      this.selection = { kind: 'facility', id: entrance.facility.id }; this.tool = 'select';
      this.gesture = { mode: 'entrance', start: p, last: p, before: structuredClone(this.doc), target: entrance.facility.id, entranceIndex: entrance.index, fine: true, erase: false };
      this.canvas.setPointerCapture(event.pointerId); this.update(); return;
    }
    if (localY < 32 && localX > 32 && p.x >= 0 && p.x < this.doc.cols * this.doc.division) { this.selection = { kind: 'line', axis: 'x', index: Math.floor(p.x / this.doc.division) }; this.editingFacility = null; this.update(); return; }
    if (localX < 32 && localY > 32 && p.y >= 0 && p.y < this.doc.rows * this.doc.division) { this.selection = { kind: 'line', axis: 'y', index: Math.floor(p.y / this.doc.division) }; this.editingFacility = null; this.update(); return; }
    if (!this.inside(p)) return;
    const before = structuredClone(this.doc), n = this.doc.division;
    const movingFacility = event.metaKey || event.ctrlKey ? this.facilityAt(p) : undefined;
    if (this.editingFacility) this.gesture = { mode: 'shape', start: p, last: p, before, target: this.editingFacility, fine: true, erase: event.shiftKey };
    else if (movingFacility) {
      this.selection = { kind: 'facility', id: movingFacility.id }; this.tool = 'select';
      this.gesture = { mode: 'move', start: p, last: p, before, target: movingFacility.id, initial: structuredClone(movingFacility), fine: event.shiftKey, erase: false };
    }
    else if (this.tool === 'facility' || this.tool === 'station') {
      try { const facility = addFacility(this.doc, Math.floor(p.x / n), Math.floor(p.y / n), this.tool); this.selection = { kind: 'facility', id: facility.id }; this.tool = 'select'; this.commit(before); }
      catch (error) { this.message((error as Error).message, true); } return;
    }
    else if (this.tool === 'name' || this.tool === 'name-brush') {
      if (event.altKey) { for (const value of connectedPaint(this.doc, key(p.x, p.y))) this.nameCells.add(value); this.update(); return; }
      this.gesture = { mode: this.tool === 'name' ? 'range' : 'paint', start: p, last: p, before, fine: event.shiftKey, erase: false };
    } else if (this.tool !== 'select') this.gesture = { mode: 'paint', start: p, last: p, before, fine: event.shiftKey, erase: false };
    else {
      const selected = this.selected();
      if (selected && 'origin' in selected && !selected.brushed) {
        const b = bounds(facilityCells(selected, n)), step = this.scale() / n;
        if (Math.abs((p.x + .5 - b.x - b.width) * step) < 10 && Math.abs((p.y + .5 - b.y - b.height) * step) < 10) this.gesture = { mode: 'resize', start: p, last: p, before, target: selected.id, initial: structuredClone(selected), fine: event.shiftKey, erase: false };
      }
      if (!this.gesture) {
        const label = this.labelAt(p);
        if (label) { this.selection = label; this.gesture = { mode: 'label', start: p, last: p, before, target: 'id' in label ? label.id : undefined, initial: structuredClone(this.selected()), fine: true, erase: false }; }
        else { const facility = this.facilityAt(p); this.selection = facility ? { kind: 'facility', id: facility.id } : null; }
      }
    }
    if (this.gesture) { this.canvas.setPointerCapture(event.pointerId); this.applyStroke(p); }
    this.update();
  }
  /** ポインタの移動を編集へ反映する。@param event 移動イベント @returns なし */
  private move(event: PointerEvent): void {
    if (!this.created) return;
    if (this.floorplan.plan()) { this.floorplan.move(event); return; }
    this.canvas.style.cursor = this.gesture?.mode === 'entrance' ? 'grabbing' : !this.editingFacility && this.entranceAt(event) ? 'grab' : '';
    const raw = this.at(event); if (this.inside(raw)) { const p = point(raw.x, raw.y, this.doc.division); element('#coordinates').textContent = `列${columnName(p.X)} · 行${p.Y + 1} / X=${p.X} SX=${p.SX} Y=${p.Y} SY=${p.SY}`; }
    if (!this.gesture) return; const p = this.clamp(raw), g = this.gesture;
    if (g.mode === 'entrance') {
      const facility = this.doc.facilities.find(this.matchesGesture.bind(this));
      if (facility && g.entranceIndex !== undefined) {
        const at = this.pointerPosition(event), origin = position(facility.origin, this.doc.division), previous = facility.entrances[g.entranceIndex];
        facility.entrances[g.entranceIndex] = nearestEntrance(facility, this.doc.division, { x: (at.x - origin.x) / this.doc.division, y: (at.y - origin.y) / this.doc.division }, previous.side);
      }
    } else if (g.mode === 'paint' || g.mode === 'shape') {
      const dx = p.x - g.last.x, dy = p.y - g.last.y, count = Math.max(Math.abs(dx), Math.abs(dy));
      for (let i = 1; i <= count; i++) this.applyStroke({ x: Math.round(g.last.x + dx * i / count), y: Math.round(g.last.y + dy * i / count) });
    } else if (g.mode === 'move' && g.initial && 'origin' in g.initial) {
      const facility = this.doc.facilities.find(this.matchesGesture.bind(this)); if (facility) {
        const origin = position(g.initial.origin, this.doc.division), b = bounds(g.initial.cells), step = g.fine ? 1 : this.doc.division;
        const x = Math.round((origin.x + p.x - g.start.x) / step) * step, y = Math.round((origin.y + p.y - g.start.y) / step) * step;
        g.invalid = undefined;
        if (x + b.x >= 0 && y + b.y >= 0 && x + b.x + b.width <= this.doc.cols * this.doc.division && y + b.y + b.height <= this.doc.rows * this.doc.division) {
          const candidate = { ...facility, origin: point(x, y, this.doc.division) }; g.invalid = placementError(this.doc, candidate);
          if (!g.invalid) { facility.origin = candidate.origin; const label = position(g.initial.label, this.doc.division), target = this.clamp({ x: label.x + x - origin.x, y: label.y + y - origin.y }); facility.label = point(target.x, target.y, this.doc.division); }
        } else g.invalid = 'マップの範囲外に出るため、移動を取り消しました。';
      }
    } else if (g.mode === 'resize' && g.initial && 'origin' in g.initial) {
      const facility = this.doc.facilities.find(this.matchesGesture.bind(this)); if (facility) {
        const origin = position(facility.origin, this.doc.division), cells = rectangle({ x: 0, y: 0 }, { x: Math.max(0, p.x - origin.x), y: Math.max(0, p.y - origin.y) });
        g.invalid = placementError(this.doc, { ...facility, cells }); if (!g.invalid) { facility.cells = cells; recenterFacility(facility, this.doc.division); }
      }
    } else if (g.mode === 'label' && g.initial) {
      const object = this.selected(); if (object) { const at = position(g.initial.label, this.doc.division); const target = this.clamp({ x: at.x + p.x - g.start.x, y: at.y + p.y - g.start.y }); object.label = point(target.x, target.y, this.doc.division); }
    }
    g.last = p; this.render();
  }
  /** ドラッグ対象のIDを判定する。@param item 対象 @returns 一致可否 */
  private matchesGesture(item: { id: string }): boolean { return item.id === this.gesture?.target; }
  /** ブラシの一地点を適用する。@param p セル位置 @returns なし */
  private applyStroke(p: Cell): void {
    const g = this.gesture; if (!g) return;
    if (g.mode === 'shape') {
      const facility = this.doc.facilities.find(this.matchesGesture.bind(this)); if (!facility) return;
      const origin = position(facility.origin, this.doc.division), value = key(p.x - origin.x, p.y - origin.y), cells = new Set(facility.cells);
      if (g.erase) { if (cells.size > 1) cells.delete(value); } else cells.add(value);
      g.invalid = placementError(this.doc, { ...facility, cells: [...cells] });
      if (!g.invalid) { facility.cells = [...cells]; recenterFacility(facility, this.doc.division); } return;
    }
    if (g.mode !== 'paint') return;
    const size = g.fine ? 1 : this.tool === 'stairs' || this.tool === 'stairs-erase' ? this.doc.division : this.doc.division / this.brushDivision;
    const start = { x: Math.floor(p.x / size) * size, y: Math.floor(p.y / size) * size };
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
      const value = key(start.x + dx, start.y + dy);
      if (this.tool === 'name-brush') this.nameCells.add(value);
      else if (isEnvironmentTool(this.tool)) paintEnvironment(this.doc, value, this.tool, element<HTMLSelectElement>('#track-crossing').value === 'block');
      else if (this.tool === 'stairs') paintStairs(this.doc, value, element<HTMLSelectElement>('#stairs-direction').value === 'vertical' ? 'vertical' : 'horizontal');
      else if (this.tool === 'stairs-erase') delete this.doc.stairs[value];

    }
  }
  /** ドラッグを確定する。@param event 終了イベント @returns なし */
  private up(event: PointerEvent): void {
    if (this.floorplan.plan()) { void this.floorplan.up(event).catch(this.saveError.bind(this)); return; }
    if (!this.gesture) return; const g = this.gesture;
    if (g.mode === 'range') for (const value of rectangle(g.start, this.clamp(this.at(event)))) this.nameCells.add(value);
    this.gesture = null; if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    const invalid = g.invalid ?? stationsError(this.doc);
    if (invalid) { this.doc = g.before; this.update(); this.message(invalid, true); return; }
    if (JSON.stringify(g.before) !== JSON.stringify(this.doc)) this.commit(g.before); else this.update();
  }
  /** 中断された編集を元へ戻す。@param なし @returns なし */
  private cancelGesture(): void { this.floorplan.cancel(); if (this.gesture) this.doc = this.gesture.before; this.gesture = null; this.update(); }
  /** 対象に合わせた右クリックメニューを開く。@param event 右クリック @returns なし */
  private contextMenu(event: MouseEvent): void {
    if (!this.created) { event.preventDefault(); return; }
    if (this.floorplan.plan()) { this.floorplan.context(event); return; }
    event.preventDefault(); const rect = this.canvas.getBoundingClientRect(), p = this.at(event), menu = element('#context');
    if (event.clientY - rect.top < 32) this.selection = { kind: 'line', axis: 'x', index: Math.floor(p.x / this.doc.division) };
    else if (event.clientX - rect.left < 32) this.selection = { kind: 'line', axis: 'y', index: Math.floor(p.y / this.doc.division) };
    else { const facility = this.entranceAt(event)?.facility ?? this.facilityAt(p); if (facility) this.selection = { kind: 'facility', id: facility.id }; else this.selection = this.labelAt(p); }
    this.update(); menu.replaceChildren();
    if (this.selection?.kind === 'line') this.actionButton(menu, 'delete', this.selection.axis === 'x' ? '列を削除' : '行を削除');
    else if (this.selection) { this.actionButton(menu, 'object-name', '名称を設定'); this.actionButton(menu, 'font', 'フォントサイズ'); if (this.selection.kind === 'facility') {
      this.actionButton(menu, 'floorplan', '間取りの編集');
      this.actionButton(menu, 'shape', 'ブラシで形状を変更');
      const object = this.selected(); if (object && 'origin' in object && object.floorplan) this.actionButton(menu, 'floorplan-delete', '間取りデータを削除');
      if (object && 'origin' in object && object.kind !== 'station') this.actionButton(menu, 'color', '登場／未登場を切替');
      this.actionButton(menu, 'add-entrance', '追加の出入り口を追加', !!object && 'origin' in object && object.entrances.length >= 4);
    } this.actionButton(menu, 'delete', '削除'); }
    if (!menu.children.length) return; menu.hidden = false;
    menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`; menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`;
  }
  /** 施設・駅パレットのドラッグを開始する。@param event ドラッグ @returns なし */
  private dragStart(event: DragEvent): void { event.dataTransfer?.setData('text/plain', `storymap:${((event.currentTarget as HTMLElement).dataset.tool ?? (event.currentTarget as HTMLElement).dataset.planTool)}`); }
  /** キャンバスへのドロップを受け付ける。@param event ドラッグ @returns なし */
  private dragOver(event: DragEvent): void { event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'; }
  /** 施設を指定セルへドロップする。@param event ドロップ @returns なし */
  private drop(event: DragEvent): void {
    event.preventDefault(); if (!this.created) return; if (this.floorplan.plan()) { try { this.floorplan.drop(event); } catch (error) { this.message((error as Error).message, true); } return; } const data = event.dataTransfer?.getData('text/plain'); if (data !== 'storymap:facility' && data !== 'storymap:station') return;
    const p = this.at(event); if (!this.inside(p)) return; const before = structuredClone(this.doc);
    try { const facility = addFacility(this.doc, Math.floor(p.x / this.doc.division), Math.floor(p.y / this.doc.division), data === 'storymap:station' ? 'station' : 'facility');
      this.selection = { kind: 'facility', id: facility.id }; this.tool = 'select'; this.commit(before);
    } catch (error) { this.message((error as Error).message, true); }
  }
}
new Editor();
