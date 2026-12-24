import { labelLayout } from '../canvas/render.ts';
import type { Facility, MapDocument } from '../../models/map.ts';
import type { ValidationState } from '../persistence/package-validation.ts';
import { position } from '../../utils/grid.ts';
import { shapeBounds } from '../placed-assets/shape-bounds.ts';

/**
 * 未検証・検証失敗の施設に状態を重ねる。PNGや保存データには含めない。
 * @param ctx 名称の計測先
 * @param layer 表示レイヤー
 * @param doc 地域
 * @param state 施設の状態取得
 * @param scale 基準セル画素数
 * @param ox 横原点
 * @param oy 縦原点
 * @param width 表示幅
 * @param height 表示高さ
 * @returns なし
 */
export function renderPlanValidation(
  ctx: CanvasRenderingContext2D,
  layer: HTMLElement,
  doc: MapDocument,
  state: (facility: Facility) => ValidationState | null,
  scale: number,
  ox: number,
  oy: number,
  width: number,
  height: number,
): void {
  for (const facility of doc.facilities) {
    const status = state(facility);
    if (!status || status.status === 'ready') {
      continue;
    }
    const bounds = shapeBounds(facility.cells);
    const step = scale / doc.division;
    const layout = labelLayout(
      ctx,
      facility.name,
      facility.label,
      facility.fontSize,
      bounds,
      doc,
      scale,
      ox,
      oy,
      facility.writing,
      facility.kind,
    );
    const anchor = position(facility.label, doc.division);
    const x = layout ? layout.x + layout.width / 2 + 6 : ox + anchor.x * step + 6;
    const y = (layout ? layout.y : oy + anchor.y * step) - 10;
    if (x < 32 || y < 32 || x > width || y > height) {
      continue;
    }
    const marker = document.createElement('span');
    marker.className = 'site-warning plan-validation';
    marker.dataset.facilityId = facility.id;
    marker.dataset.state = status.status;
    marker.tabIndex = 0;
    marker.setAttribute('role', 'img');
    const message =
      status.status === 'checking' ? '間取りを検証中です。完了後に開けます。' : `間取りを開けません: ${status.error}`;
    marker.setAttribute('aria-label', `${facility.name}: ${message}`);
    marker.style.left = `${Math.min(width - 34, x)}px`;
    marker.style.top = `${Math.max(34, y)}px`;
    const icon = document.createElement('span');
    icon.className = status.status === 'checking' ? 'plan-validation-spinner' : '';
    icon.textContent = status.status === 'error' ? '⚠' : '';
    icon.setAttribute('aria-hidden', 'true');
    marker.append(icon);
    const tooltip = document.createElement('span');
    tooltip.className = 'site-warning-message';
    tooltip.textContent = message;
    marker.append(tooltip);
    layer.append(marker);
  }
}
