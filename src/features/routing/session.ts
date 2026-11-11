import type { CellKey, MapDrawing } from '../../models/map.ts';
/** モード別の探索を支える一時表示・経由地・時間表示の共通基盤。 */
export abstract class RouteSession {
  /** モード専用の探索Workerを作る。@param なし @returns Worker */
  protected abstract createWorker(): Worker;
  /** モードの接続条件に沿った距離を求める。@param path 経路 @returns セル単位の行程 */
  protected abstract distanceInCells(path: readonly CellKey[]): number;
  stops: CellKey[] = [];
  path: CellKey[] = [];
  busy = false;
  addingWaypoint = false;
  warning = '';
  private worker: Worker | null = null;
  private retryIndex: number | null = null;
  /** 探索を終了し、処理中の計算も取り消す。@param なし @returns なし */
  clear(): void { this.worker?.terminate(); this.worker = null; this.stops = []; this.path = []; this.busy = false; this.warning = ''; this.retryIndex = null; this.addingWaypoint = false; }
  /** 次の道路クリックで経由地を一つ追加する状態にする。@param なし @returns なし */
  beginWaypoint(): void { if (!this.busy && this.path.length && this.stops.length < 12) { this.addingWaypoint = true; this.warning = ''; } }
  /** 出発・到着または任意の道路上の経由地を追加する。@param doc 道路を持つ編集面 @param at 選択セル @param changed 画面更新 @returns なし */
  click(doc: Pick<MapDrawing, 'paint'>, at: CellKey, changed: () => void): void {
    if (this.busy) return;
    if (this.stops.length >= 2 && this.retryIndex === null && !this.addingWaypoint) return;
    if (doc.paint[at] !== 'road' && doc.paint[at] !== 'street') { this.path = []; this.warning = '街道またはその他の道をクリックしてください。'; changed(); return; }
    if (!this.stops.length) { this.stops = [at]; this.warning = ''; changed(); return; }
    if (this.stops.includes(at)) { this.warning = '別の位置を選んでください。'; changed(); return; }
    let editedIndex: number;
    if (this.stops.length === 1) { this.stops.push(at); editedIndex = 1; }
    else if (this.retryIndex !== null) { editedIndex = this.retryIndex; this.stops[editedIndex] = at; }
    else {
      if (this.stops.length >= 12) { this.warning = '経由地は最大10か所です。'; changed(); return; }
      editedIndex = this.stops.length - 1; this.stops.splice(editedIndex, 0, at);
    }
    this.retryIndex = null; this.addingWaypoint = false;
    this.warning = ''; this.busy = true; this.path = []; changed();
    this.worker?.terminate(); this.worker = this.createWorker();
    this.worker.onmessage = completed; this.worker.onerror = failed;
    const roads: CellKey[] = []; for (const [key, value] of Object.entries(doc.paint)) if (value === 'road' || value === 'street') roads.push(key as CellKey);
    this.worker.postMessage({roads, stops:this.stops}); const session = this;
    /** 結果を一時表示へ反映する。@param event 経路 @returns なし */
    function completed(event: MessageEvent<CellKey[] | null>): void { session.busy = false; session.path = event.data ?? []; session.retryIndex = event.data ? null : editedIndex; session.warning = event.data ? '' : '到達できる道路経路がありません。最後に指定したポイントを選び直してください。'; session.worker?.terminate(); session.worker = null; changed(); }
    /** 探索失敗を通知する。@param なし @returns なし */
    function failed(): void { session.busy = false; session.retryIndex = editedIndex; session.warning = 'ルート探索に失敗しました。'; session.worker?.terminate(); session.worker = null; changed(); }
  }
  /** 距離と3種類の徒歩時間を表示する。@param doc 道路を持つ編集面 @returns 右ペイン説明 */
  description(doc: Pick<MapDrawing, 'cellMeters' | 'division'>): string {
    const lines = ['ルート探索', !this.stops.length ? '道路上の出発点をクリック' : this.stops.length === 1 ? '道路上の到着点をクリック' : `出発 → 経由地${this.stops.length - 2}か所 → 到着`];
    if (this.busy) lines.push('探索中…');
    if (this.path.length) {
      const meters = this.distanceInCells(this.path) * doc.cellMeters / doc.division;
      lines.push(`行程 ${meters.toLocaleString('ja-JP')}m`);
      for (const [name, speed] of [['ゆっくり目',3],['普通',4],['早足',5]] as const) lines.push(`${name}：約${Math.max(1, Math.ceil(meters / (speed * 1000 / 60)))}分（${speed}km/h）`);
      lines.push(this.addingWaypoint ? '経由地にする道路上の点をクリックしてください。' : '「経由地を追加」で次の経由地を指定（クリック順・最大10か所）');
    }
    if (this.warning) lines.push(`⚠ ${this.warning}`);
    lines.push('Escapeまたは解除で終了'); return lines.join('\n');
  }
}
