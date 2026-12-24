import { MountainTunnelDraft } from './mountain-draft.ts';
import type { Cell } from '../../models/map.ts';
import { createEndpointTunnel } from './endpoints.ts';
import { hitTunnelPortal, portalFrame, tunnelPortal } from './portal.ts';
import type { Tunnel, TunnelSurface } from './model.ts';

/** 二点指定と坑口選択の一時状態を保持する。 */
export class TunnelEditor {
  readonly mountain = new MountainTunnelDraft();
  selected: string | null = null;
  end: 0 | 1 | null = null;
  pickedPart: 'start' | 'end' | 'whole' = 'whole';
  private start: Cell | null = null;
  private context = '';
  /**
   * 図面変更時に選択を消す。
   * @param context 図面ID
   * @returns なし
   */
  view(context: string): void {
    if (this.context !== context) {
      this.reset();
      this.context = context;
    }
  }
  /**
   * 候補と選択を破棄する。
   * @param なし
   * @returns なし
   */
  reset(): void {
    this.cancel();
    this.selected = null;
    this.end = null;
  }
  /**
   * 始点の指定を解除する。
   * @param なし
   * @returns 取り消したか
   */
  cancel(): boolean {
    const pending = this.mountain.clear() || !!this.start;
    this.start = null;
    return pending;
  }
  /**
   * 選択対象を検索する。
   * @param surface 図面
   * @returns 選択中のトンネル
   */
  selection(surface: TunnelSurface): Tunnel | undefined {
    return surface.tunnels?.find(
      /**
       * 選択IDを照合する。
       * @param tunnel トンネル
       * @returns 一致するか
       */
      tunnel => tunnel.id === this.selected,
    );
  }
  /**
   * 前面の坑口を選ぶ。
   * @param surface 図面
   * @param at 位置
   * @param tolerance 選択余白
   * @param step セル画素
   * @returns 選択できたか
   */
  select(surface: TunnelSurface, at: Cell, tolerance: number, step: number): boolean {
    const tunnels = surface.tunnels ?? [];
    for (let i = tunnels.length - 1; i >= 0; i--) {
      for (const end of [0, 1] as const) {
        if (hitTunnelPortal(tunnelPortal(tunnels[i], end, step), at, tolerance)) {
          this.pickedPart = end ? 'end' : 'start';
          this.selected = tunnels[i].id;
          this.end = tunnels[i].controls ? null : end;
          return true;
        }
      }
    }
    this.selected = null;
    return false;
  }
  /**
   * トンネル全体を選択して両坑口を強調する。
   * @param id トンネルID
   * @returns なし
   */
  selectTunnel(id: string): void {
    this.cancel();
    this.selected = id;
    this.end = null;
    this.pickedPart = 'whole';
  }
  /**
   * 二回のクリックで両端を配置する。
   * @param surface 図面
   * @param at 位置
   * @returns 確定したトンネル
   */
  down(surface: TunnelSurface, at: Cell): Tunnel | undefined {
    if (!this.start) {
      this.start = at;
      this.selected = null;
      return;
    }
    const result = createEndpointTunnel(this.start, at, surface.cellMeters === 8 ? 12 : 10);
    this.selectTunnel(result.id);
    return result;
  }
  /**
   * 選択枠の四隅にポインタがあれば中心からの角度を返す。
   * @param surface 図面
   * @param at 分割セル座標
   * @param step 分割セルの画素数
   * @returns 角度（ラジアン）またはnull
   */
  handleAngle(surface: TunnelSurface, at: Cell, step: number): number | null {
    if (this.end === null || !this.selected) {
      return null;
    }
    const endpoint = this.selection(surface)?.[this.end ? 'end' : 'start'];
    if (!endpoint) {
      return null;
    }
    const dx = (at.x - endpoint.x) * step;
    const dy = (at.y - endpoint.y) * step;
    const radians = (endpoint.angleDeg * Math.PI) / 180;
    const c = Math.cos(radians);
    const s = Math.sin(radians);
    const frame = portalFrame(step);
    const x = Math.abs(dx * c + dy * s);
    const y = Math.abs(dy * c - dx * s);
    return Math.max(Math.abs(x - frame.x), Math.abs(y - frame.y)) <= 5 ? Math.atan2(dy, dx) : null;
  }
  /**
   * 設置待ちの始点、両坑口の選択枠、単独坑口の回転枠を描く。
   * @param ctx 描画先
   * @param surface 図面
   * @param scale 基準セル画素
   * @param ox 横原点
   * @param oy 縦原点
   * @returns なし
   */
  draw(ctx: CanvasRenderingContext2D, surface: TunnelSurface, scale: number, ox: number, oy: number): void {
    const step = scale / surface.division;
    this.mountain.draw(ctx, step, ox, oy);
    if (this.start) {
      ctx.save();
      ctx.strokeStyle = '#26734c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ox + this.start.x * step, oy + this.start.y * step, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }
    const tunnel = this.selection(surface);
    if (!tunnel || tunnel.controls !== undefined) {
      return;
    }
    const frame = portalFrame(step);
    for (const end of [0, 1] as const) {
      if (this.end !== null && this.end !== end) {
        continue;
      }
      const endpoint = end ? tunnel.end : tunnel.start;
      ctx.save();
      ctx.translate(ox + endpoint.x * step, oy + endpoint.y * step);
      ctx.rotate((endpoint.angleDeg * Math.PI) / 180);
      ctx.fillStyle = 'rgba(38,115,76,.12)';
      ctx.strokeStyle = '#26734c';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-frame.x, -frame.y, frame.x * 2, frame.y * 2);
      ctx.strokeRect(-frame.x, -frame.y, frame.x * 2, frame.y * 2);
      if (this.end !== null) {
        ctx.fillStyle = '#fff';
        for (const x of [-frame.x, frame.x]) {
          for (const y of [-frame.y, frame.y]) {
            ctx.fillRect(x - 3, y - 3, 6, 6);
            ctx.strokeRect(x - 3, y - 3, 6, 6);
          }
        }
      }
      ctx.restore();
    }
  }
}
