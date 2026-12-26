/**
 * @file 編集中の図面だけで使う指示点を基準セル単位で保持し、画面に記号を重ねる。
 * @see [図面と座標](../../../docs/specs/L6/mcp/mcp.protocol.md)
 */
import type { Cell } from '../../models/map.ts';
import { CANVAS_METRICS } from './metrics.ts';

const symbols = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const pointingLimitMessage = 'ポインティングは26点までです。';

export class Pointing {
  private points: (Cell & { label: string })[] = [];

  /**
   * 点を追加する。図面内の座標だけを呼び出し元で受け付ける。
   * @param at 図面左上からの位置
   * @param division 基準セルの分割数
   * @returns 追加できたか
   */
  add(at: Cell, division = 1): boolean {
    const label = symbols[this.points.length];
    if (!label) {
      return false;
    }
    this.points.push({ label, x: at.x / division, y: at.y / division });
    return true;
  }

  /**
   * 現在の図面の点をMCP照会用に切り離す。
   * @param なし
   * @returns 記号順の指示点
   */
  snapshot() {
    return this.points.slice();
  }

  /**
   * 全ての指示点を消す。
   * @param なし
   * @returns 点があったか
   */
  clear(): boolean {
    const hadPoints = this.points.length > 0;
    this.points = [];
    return hadPoints;
  }

  /**
   * クリック位置を点で示し、文字が点を隠さないように画面内側に記号を添える。
   * @param ctx 編集画面
   * @param origin 基準セルの原点
   * @param scale 基準セルの表示幅
   * @returns なし
   */
  draw(ctx: CanvasRenderingContext2D, origin: Cell, scale: number): void {
    if (!this.points.length) {
      return;
    }
    const { clientWidth: width, clientHeight: height } = ctx.canvas;
    const ruler = CANVAS_METRICS.rulerPx;
    const ink = '#173f80';
    ctx.save();
    ctx.beginPath();
    ctx.rect(ruler, ruler, width - ruler, height - ruler);
    ctx.clip();
    ctx.setLineDash([]);
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const visible = [];
    for (const point of this.points) {
      const x = origin.x + point.x * scale;
      const y = origin.y + point.y * scale;
      if (x >= ruler && y >= ruler && x < width && y < height) {
        visible.push({ x, y, label: point.label });
      }
    }
    const badges: Cell[] = [];
    for (const point of visible) {
      badges.push(badgePosition(point, visible, badges, width, height));
    }
    shortenLeaders(visible, badges);
    ctx.beginPath();
    for (const [index, point] of visible.entries()) {
      ctx.moveTo(point.x, point.y);
      ctx.lineTo(badges[index].x, badges[index].y);
    }
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    for (const [index, point] of visible.entries()) {
      const badge = badges[index];
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 4, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(badge.x, badge.y, 11, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillText(point.label, badge.x, badge.y);
    }
    ctx.restore();
  }
}

/**
 * 指示点を動かさず、近い位置から順に周囲を探して他の記号と点を避ける。
 * @param point 記号を付ける点
 * @param points 画面内の全点
 * @param badges 配置済みの記号
 * @param width 描画幅
 * @param height 描画高さ
 * @returns 記号の中心
 */
function badgePosition(point: Cell, points: Cell[], badges: Cell[], width: number, height: number): Cell {
  const min = CANVAS_METRICS.rulerPx + 12;
  for (let radius = 20; radius <= 220; radius += 25) {
    const steps = 8 * Math.ceil(radius / 25);
    for (let i = 0; i < steps; i++) {
      const angle = (2 * Math.PI * i) / steps;
      const x = point.x + Math.sin(angle) * radius;
      const y = point.y - Math.cos(angle) * radius;
      if (x < min || y < min || x > width - 12 || y > height - 12) {
        continue;
      }
      if (hasSpace(x, y, points, 18) && hasSpace(x, y, badges, 25)) {
        return { x, y };
      }
    }
  }
  return { x: Math.max(min, Math.min(width - 12, point.x)), y: Math.max(min, point.y - 20) };
}

/**
 * 記号を置ける間隔が空いているか判定する。
 * @param x 候補の横位置
 * @param y 候補の縦位置
 * @param items 既存の点または記号
 * @param distance 必要な中心間距離
 * @returns 間隔を確保できるか
 */
function hasSpace(x: number, y: number, items: Cell[], distance: number): boolean {
  for (const item of items) {
    if ((x - item.x) ** 2 + (y - item.y) ** 2 < distance ** 2) {
      return false;
    }
  }
  return true;
}

/**
 * 引き出し線が交差する密集箇所では、線の合計が短くなる組だけ記号の表示位置を交換する。
 * @param points 画面上の指示点
 * @param badges 対応する記号の表示位置
 * @returns なし
 */
function shortenLeaders(points: Cell[], badges: Cell[]): void {
  /**
   * 点と記号の距離を求める。
   * @param i 点の番号
   * @param j 記号の配置場所の番号
   * @returns 画面上の長さ
   */
  function distance(i: number, j: number): number {
    return Math.hypot(points[i].x - badges[j].x, points[i].y - badges[j].y);
  }
  for (let pass = 0; pass < points.length; pass++) {
    let changed = false;
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        if (distance(i, j) + distance(j, i) < distance(i, i) + distance(j, j)) {
          [badges[i], badges[j]] = [badges[j], badges[i]];
          changed = true;
        }
      }
    }
    if (!changed) {
      break;
    }
  }
}
