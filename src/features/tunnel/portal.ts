import type { Cell } from '../../models/map.ts';
import type { Tunnel } from './model.ts';

/** 描画と選択判定で共有する、分割セル単位の坑口の形状。 */
export interface TunnelPortal {
  center: Cell;
  start: Cell;
  control: Cell;
  end: Cell;
  lineWidth: number;
}
/**
 * 坑口の弧を求める。線路の細い描画線でも記号を識別できる最小サイズを確保する。
 * @param tunnel トンネル
 * @param end 入口0または出口1
 * @param step 分割セル当たりのCSS画素
 * @returns 弧の制御点と線幅
 */
export function tunnelPortal(tunnel: Tunnel, end: 0 | 1, step: number): TunnelPortal {
  const center = end ? tunnel.end : tunnel.start;
  return portalAt(center, center.angleDeg, step, tunnel.portalSize);
}

/**
 * 中心と凸面の向きから坑口の弧を作る。
 * @param center 中心
 * @param angleDeg 向き
 * @param step 分割セル画素
 * @param size 坑口倍率
 * @returns 坑口形状
 */
export function portalAt(center: Cell, angleDeg: number, step: number, size?: Tunnel['portalSize']): TunnelPortal {
  const angle = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const half = Math.max(1, 8 / step) * portalScale(size);
  return {
    center,
    start: { x: center.x - dy * half, y: center.y + dx * half },
    control: { x: center.x + dx * half * 0.9, y: center.y + dy * half * 0.9 },
    end: { x: center.x + dy * half, y: center.y - dx * half },
    lineWidth: Math.max(0.09, 4 / step),
  };
}
/**
 * 坑口の中心または描画された弧付近をクリックしたか調べる。
 * @param portal 坑口形状
 * @param at ポインタ
 * @param tolerance 選択余白（分割セル単位）
 * @returns 坑口を選べる位置ならtrue
 */
export function hitTunnelPortal(portal: TunnelPortal, at: Cell, tolerance: number): boolean {
  if (Math.hypot(at.x - portal.center.x, at.y - portal.center.y) <= tolerance) {
    return true;
  }
  let previous = portal.start;
  for (let i = 1; i <= 24; i++) {
    const t = i / 24;
    const u = 1 - t;
    const next = {
      x: u * u * portal.start.x + 2 * u * t * portal.control.x + t * t * portal.end.x,
      y: u * u * portal.start.y + 2 * u * t * portal.control.y + t * t * portal.end.y,
    };
    const dx = next.x - previous.x;
    const dy = next.y - previous.y;
    const squared = dx * dx + dy * dy;
    const along = squared
      ? Math.max(0, Math.min(1, ((at.x - previous.x) * dx + (at.y - previous.y) * dy) / squared))
      : 0;
    if (
      Math.hypot(at.x - previous.x - dx * along, at.y - previous.y - dy * along) <=
      tolerance + portal.lineWidth / 2
    ) {
      return true;
    }
    previous = next;
  }
  return false;
}

/**
 * 坑口サイズを描画倍率に変換する。
 * @param size 保存されたサイズ
 * @returns 倍率
 */
function portalScale(size?: Tunnel['portalSize']): number {
  return size === '小' ? 0.75 : size === '大' ? 1.5 : 1;
}

/**
 * 坑口の白縁を含む選択枠の半幅・半高を画面画素で返す。
 * @param step 分割セルの画素数
 * @param size 坑口サイズ
 * @returns 坑口中心から枠までの距離
 */
export function portalFrame(step: number, size?: Tunnel['portalSize']): Cell {
  const radius = Math.max(step, 8) * portalScale(size);
  const margin = Math.max(0.09 * step, 4) / 2 + 6;
  return { x: radius * 0.45 + margin, y: radius + margin };
}

/**
 * 角の方向に合わせて円弧状の両矢印を回したカーソルを作る。
 * @param index 方向（45度刻み）
 * @returns CSSカーソル
 */
function rotationCursor(index: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><g transform="rotate(${index * 45} 16 16)" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M13 6 Q24 16 13 26 M13 6 L14 12 M13 6 L19 7 M13 26 L14 20 M13 26 L19 25" stroke="white" stroke-width="4"/><path d="M13 6 Q24 16 13 26 M13 6 L14 12 M13 6 L19 7 M13 26 L14 20 M13 26 L19 25" stroke="#222" stroke-width="2"/></g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 16 16, crosshair`;
}
const rotationCursors = Array.from(
  { length: 8 },
  /**
   * 一方向分を生成する。
   * @param _ 未使用
   * @param index 方向
   * @returns カーソル
   */
  (_, index) => rotationCursor(index),
);

/**
 * 中心からの向きに対応する回転カーソルを得る。
 * @param angle 向き（ラジアン）
 * @returns CSSカーソル
 */
export function portalRotationCursor(angle: number): string {
  return rotationCursors[(Math.round((angle * 4) / Math.PI) + 8) % 8];
}
