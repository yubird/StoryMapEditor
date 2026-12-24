import { facilityCells } from '../placed-assets/facility-cells.ts';
import type { Cell, MapDocument } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';
import { activeTrackConnection, trackCenter, trackInCell } from '../track/geometry.ts';
import { closestTrackPoint } from '../track/line-geometry.ts';
import { tunnelPath } from './endpoints.ts';
import { touchingCells, segmentInMountain, tunnelPathsMeet, tunnelPathTouchesItself } from './path-geometry.ts';
import { hitTunnelPortal, portalAt, type TunnelPortal } from './portal.ts';

const sides = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/**
 * 二点間の分割セル距離を求める。
 * @param a 始点
 * @param b 終点
 * @returns 距離
 */
function distance(a: Cell, b: Cell): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * 坑口と制御点の選択余白を分割セルに換算する。
 * @param step 分割セル当たりの画素数
 * @returns 選択余白
 */
export function tunnelHitTolerance(step: number): number {
  return Math.max(0.2, 6 / step);
}

/**
 * ポインタ近傍の山際、または線路終端の正面にある山セルを探す。
 * @param doc 地域
 * @param at ポインタの分割セル座標
 * @returns 最寄りの候補
 */
export function mountainPortalCandidate(doc: MapDocument, at: Cell): Cell | undefined {
  const col = Math.floor(at.x);
  const row = Math.floor(at.y);
  const nearTracks: { start: Cell; end: Cell }[] = [];
  let best: Cell | undefined;
  let limit = 0.55;
  /**
   * 操作位置に近い候補を残す。
   * @param p 候補
   * @returns なし
   */
  function consider(p: Cell): void {
    const d = distance(at, p);
    if (d < limit) {
      best = p;
      limit = d;
    }
  }
  for (const line of doc.trackLines ?? []) {
    const a = trackCenter(line, 'start', doc.division);
    const b = trackCenter(line, 'end', doc.division);
    if (
      col < Math.min(a.x, b.x) - 3 ||
      col > Math.max(a.x, b.x) + 2 ||
      row < Math.min(a.y, b.y) - 3 ||
      row > Math.max(a.y, b.y) + 2
    ) {
      continue;
    }
    nearTracks.push({ start: a, end: b });
    for (const end of ['start', 'end'] as const) {
      const p = end === 'start' ? a : b;
      const other = end === 'start' ? b : a;
      const angle = (Math.round(Math.atan2(p.y - other.y, p.x - other.x) / (Math.PI / 4)) * Math.PI) / 4;
      const target = { x: p.x + Math.round(Math.cos(angle)), y: p.y + Math.round(Math.sin(angle)) };
      if (
        doc.paint[key(Math.floor(target.x), Math.floor(target.y))] === 'mountain' &&
        distance(at, target) <= limit &&
        !activeTrackConnection(doc, line, end)
      ) {
        consider(target);
      }
    }
  }
  for (let y = row - 1; y <= row + 1; y++) {
    for (let x = col - 1; x <= col + 1; x++) {
      if (doc.paint[key(x, y)] !== 'mountain') {
        continue;
      }
      for (const [dx, dy] of sides) {
        const nx = x + dx;
        const ny = y + dy;
        const outside = doc.paint[key(nx, ny)];
        if (
          nx < 0 ||
          ny < 0 ||
          nx >= doc.cols * doc.division ||
          ny >= doc.rows * doc.division ||
          outside === 'mountain' ||
          outside === 'water'
        ) {
          continue;
        }
        const candidate = { x: x + 0.5 + dx * 0.5, y: y + 0.5 + dy * 0.5 };
        if (railAt(x, y) || railAt(nx, ny)) {
          continue;
        }
        consider(candidate);
        if (outside !== 'road' && outside !== 'street') {
          continue;
        }
        // 同じ辺に沿って道が続く場合、隣の辺の中央との中間も選べる。
        const tx = dy === 0 ? 0 : 1;
        const ty = dx === 0 ? 0 : 1;
        const nextRoad = doc.paint[key(nx + tx, ny + ty)];
        if (
          doc.paint[key(x + tx, y + ty)] === 'mountain' &&
          (nextRoad === 'road' || nextRoad === 'street') &&
          !railAt(x + tx, y + ty) &&
          !railAt(nx + tx, ny + ty)
        ) {
          consider({ x: candidate.x + tx / 2, y: candidate.y + ty / 2 });
        }
      }
    }
  }
  return best;

  /**
   * 候補の境界セルが地上線路に接するか調べる。
   * @param x 分割セル列
   * @param y 分割セル行
   * @returns 線路が接するか
   */
  function railAt(x: number, y: number): boolean {
    return nearTracks.some(
      /**
       * セルと線路を照合する。
       * @param line 近傍の線路
       * @returns 接するか
       */
      line => trackInCell(line.start, line.end, { x, y }),
    );
  }
}

/**
 * 隣の経路頂点へ向く坑口の弧を返す。
 * @param points 表示中の経路
 * @param index 坑口の頂点番号
 * @param step 分割セル画素
 * @param size 坑口サイズ
 * @returns 表示と選択に使う弧
 */
function draftPortal(points: readonly Cell[], index: number, step: number, size: '小' | '中' | '大'): TunnelPortal {
  const p = points[index];
  const next = points[index === 0 ? 1 : index - 1];
  return portalAt(p, (Math.atan2(next.y - p.y, next.x - p.x) * 180) / Math.PI, step, size);
}

/**
 * 経路の表示用に角を丸めたパスを作る。
 * @param ctx 描画先
 * @param points 折れ線
 * @returns なし
 */
export function traceTunnelPath(ctx: CanvasRenderingContext2D, points: readonly Cell[]): void {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1];
    const b = points[i];
    const c = points[i + 1];
    const ab = distance(a, b);
    const bc = distance(b, c);
    const radius = Math.min(0.6, ab / 2, bc / 2);
    if (!radius) {
      continue;
    }
    ctx.lineTo(b.x + ((a.x - b.x) * radius) / ab, b.y + ((a.y - b.y) * radius) / ab);
    ctx.quadraticCurveTo(b.x, b.y, b.x + ((c.x - b.x) * radius) / bc, b.y + ((c.y - b.y) * radius) / bc);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
}

/**
 * 確定または追従後の坑口・山内経路・施設・他経路を検証する。
 * @param doc 編集後の地域
 * @param points 両端を含む経路
 * @param editingId 編集元のID
 * @returns 拒否理由
 */
export function mountainPathIssue(doc: MapDocument, points: readonly Cell[], editingId?: string): string | undefined {
  for (const p of [points[0], points[points.length - 1]]) {
    const candidate = mountainPortalCandidate(doc, p);
    if (!candidate || distance(candidate, p) > 1e-8) {
      return '坑口を置ける位置に移動してください。';
    }
  }
  const protectedCells = new Set(points.flatMap(touchingCells));
  for (const facility of doc.facilities) {
    for (const at of facilityCells(facility, doc.division)) {
      if (protectedCells.has(at)) {
        return '施設がトンネルの坑口または制御点をふさぎます。';
      }
    }
  }
  if (tunnelPathTouchesItself(points)) {
    return 'トンネルの経路が自身と交差または接触しています。';
  }
  for (let i = 1; i < points.length; i++) {
    if (!segmentInMountain(points[i - 1], points[i], doc.paint)) {
      return 'トンネルの経路が山の外を通っています。';
    }
  }
  for (const tunnel of doc.tunnels ?? []) {
    if (tunnel.id !== editingId && tunnelPathsMeet(points, tunnelPath(tunnel))) {
      return '別のトンネルと交差または接触しています。';
    }
  }
}

/** 山のトンネルの両端と折れ線の編集状態。座標は分割セル単位。 */
export class MountainTunnelDraft {
  points: Cell[] = [];
  editingId?: string;
  size: '小' | '中' | '大' = '中';
  hover?: Cell;
  pointer?: Cell;
  dragIndex?: number;
  private beforeDrag?: Cell[];
  private portalGrip?: Cell;

  /**
   * 入力内容を破棄する。
   * @param なし
   * @returns 入力中だったか
   */
  clear(): boolean {
    const pending = this.points.length > 0;
    this.editingId = undefined;
    this.size = '中';
    this.beforeDrag = this.portalGrip = undefined;
    this.points = [];
    this.hover = this.pointer = this.dragIndex = undefined;
    return pending;
  }

  /**
   * ホバー候補またはドラッグ中の制御点を更新する。
   * @param doc 地域
   * @param at ポインタ
   * @returns なし
   */
  move(doc: MapDocument, at: Cell): void {
    this.pointer = at;
    if (this.portalGrip && this.dragIndex !== undefined) {
      const center = { x: at.x - this.portalGrip.x, y: at.y - this.portalGrip.y };
      this.hover = mountainPortalCandidate(doc, center);
      this.points[this.dragIndex] = this.hover ?? center;
      return;
    }
    this.hover = this.points.length < 2 ? mountainPortalCandidate(doc, at) : undefined;
    if (
      this.dragIndex !== undefined &&
      at.x >= 0 &&
      at.y >= 0 &&
      at.x < doc.cols * doc.division &&
      at.y < doc.rows * doc.division
    ) {
      this.points[this.dragIndex] = at;
    }
  }

  /**
   * 近くの中間制御点を探す。
   * @param at ポインタ
   * @param tolerance 余白
   * @returns 制御点番号または-1
   */
  private handle(at: Cell, tolerance: number): number {
    for (let i = 1; i < this.points.length - 1; i++) {
      if (distance(at, this.points[i]) <= tolerance) {
        return i;
      }
    }
    return -1;
  }

  /**
   * カーソルでつかめる頂点を描画と同じ弧から選ぶ。
   * @param at ポインタ
   * @param step 分割セル画素
   * @returns 頂点番号、対象外は-1
   */
  private draggablePoint(at: Cell, step: number): number {
    if (this.points.length < 2) {
      return -1;
    }
    const tolerance = tunnelHitTolerance(step);
    const handle = this.handle(at, tolerance);
    if (handle >= 0) {
      return handle;
    }
    let nearest = Infinity;
    let hit = -1;
    for (const index of [0, this.points.length - 1]) {
      const portal = draftPortal(this.points, index, step, this.size);
      const d = distance(at, portal.center);
      if (d < nearest && hitTunnelPortal(portal, at, tolerance)) {
        nearest = d;
        hit = index;
      }
    }
    return hit;
  }

  /**
   * 候補を選択し、経路上のクリックで制御点を挿入する。
   * @param doc 地域
   * @param at ポインタ
   * @param step 分割セル画素
   * @returns なし
   */
  down(doc: MapDocument, at: Cell, step: number): void {
    if (this.dragIndex !== undefined) {
      return;
    }
    this.move(doc, at);
    if (this.points.length < 2) {
      if (this.hover && (!this.points.length || distance(this.points[0], this.hover) > 0)) {
        this.points.push(this.hover);
      }
      this.hover = undefined;
      return;
    }
    const hit = this.draggablePoint(at, step);
    if (hit >= 0) {
      this.beforeDrag = [...this.points];
      this.dragIndex = hit;
      if (hit === 0 || hit === this.points.length - 1) {
        const center = this.points[hit];
        this.portalGrip = { x: at.x - center.x, y: at.y - center.y };
        this.hover = center;
      }
      return;
    }
    let tolerance = tunnelHitTolerance(step);
    let insert = -1;
    let nearest: Cell | undefined;
    for (let i = 1; i < this.points.length; i++) {
      const p = closestTrackPoint({ start: this.points[i - 1], end: this.points[i] }, at);
      if (p && distance(at, p) <= tolerance) {
        nearest = p;
        tolerance = distance(at, p);
        insert = i;
      }
    }
    if (nearest) {
      this.beforeDrag = [...this.points];
      this.points.splice(insert, 0, nearest);
      this.dragIndex = insert;
    }
  }

  /**
   * ドラッグを終了し、自己交差する変更は開始前へ戻す。
   * @param なし
   * @returns 拒否した場合の理由
   */
  finishDrag(): string | undefined {
    const before = this.beforeDrag;
    const portal = this.portalGrip !== undefined;
    const candidate = this.hover;
    this.portalGrip = this.beforeDrag = undefined;
    this.hover = undefined;
    this.dragIndex = undefined;
    if (before && portal && !candidate) {
      this.points = before;
      return '移動先に坑口を置けないため、元の位置に戻しました。';
    }
    if (before && tunnelPathTouchesItself(this.points)) {
      this.points = before;
      return portal
        ? 'トンネルの経路が自身と交差または接触するため、坑口を元の位置に戻しました。'
        : 'トンネルの経路が自身と交差または接触するため、制御点の変更を取り消しました。';
    }
  }

  /**
   * 中間点を取り除いた経路を検証して適用する。
   * @param at ポインタ
   * @param tolerance 選択余白
   * @returns 拒否した場合の理由
   */
  remove(at: Cell, tolerance: number): string | undefined {
    if (this.dragIndex !== undefined) {
      return;
    }
    const index = this.handle(at, tolerance);
    if (index < 0) {
      return;
    }
    const remaining = [...this.points];
    remaining.splice(index, 1);
    if (tunnelPathTouchesItself(remaining)) {
      return '削除するとトンネルの経路が自身と交差または接触するため、この制御点は削除できません。';
    }
    this.points = remaining;
  }

  /**
   * 現在の地域を使って確定時の配置条件を検証する。
   * @param doc 地域
   * @returns 拒否理由、配置できる場合はundefined
   */
  issue(doc: MapDocument): string | undefined {
    const points = this.points;
    if (points.length < 2 || this.dragIndex !== undefined) {
      return '両坑口の位置を指定してください。';
    }
    return mountainPathIssue(doc, points, this.editingId);
  }

  /**
   * 下書きの点線、坑口と制御点を描く。
   * @param ctx 描画先
   * @param step 分割セル画素
   * @param ox 横原点
   * @param oy 縦原点
   * @returns なし
   */
  draw(ctx: CanvasRenderingContext2D, step: number, ox: number, oy: number): void {
    if (!this.points.length && !this.hover) {
      return;
    }
    const points = [...this.points];
    if (points.length === 1) {
      points.push(this.hover ?? this.pointer ?? points[0]);
    }
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(step, step);
    ctx.lineCap = 'round';
    if (points.length >= 2) {
      traceTunnelPath(ctx, points);
      ctx.setLineDash([3 / step, 5 / step]);
      ctx.lineWidth = 2 / step;
      ctx.strokeStyle = '#285d57';
      ctx.stroke();
      ctx.setLineDash([]);
      const active = this.dragIndex ?? (this.pointer ? this.draggablePoint(this.pointer, step) : -1);
      for (const index of this.points.length === 1 ? [0] : [0, points.length - 1]) {
        const portal = draftPortal(points, index, step, this.size);
        ctx.beginPath();
        ctx.moveTo(portal.start.x, portal.start.y);
        ctx.quadraticCurveTo(portal.control.x, portal.control.y, portal.end.x, portal.end.y);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = portal.lineWidth + 4 / step;
        ctx.stroke();
        ctx.strokeStyle = index === active ? '#ffd45c' : '#27564e';
        ctx.lineWidth = portal.lineWidth;
        ctx.stroke();
      }
      for (let i = 1; i < this.points.length - 1; i++) {
        const p = this.points[i];
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4 / step, 0, 2 * Math.PI);
        ctx.fillStyle = i === active ? '#ffd45c' : '#fff';
        ctx.fill();
        ctx.strokeStyle = '#27564e';
        ctx.lineWidth = 1.5 / step;
        ctx.stroke();
      }
    }
    if (this.hover) {
      ctx.beginPath();
      ctx.arc(this.hover.x, this.hover.y, 6 / step, 0, 2 * Math.PI);
      ctx.strokeStyle = '#245646';
      ctx.lineWidth = 4 / step;
      ctx.stroke();
      ctx.strokeStyle = '#deff86';
      ctx.lineWidth = 2 / step;
      ctx.stroke();
    }
    ctx.restore();
  }
}
