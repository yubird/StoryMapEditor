/**
 * @file 地域の検証中・検証失敗のマークと、敷地への引き出し線を重ねる。
 * @see [地域と間取りの入場制限](../../../docs/specs/L4/ui.region-entry.md)
 */
import { validationLayout } from './floorplan-status-layout.ts';
import type { Facility, MapDocument } from '../../models/map.ts';
import type { ValidationState } from '../persistence/package-validation.ts';

/**
 * 未検証・検証失敗の施設に状態を重ねる。PNGや保存データには含めない。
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
  layer: HTMLElement,
  doc: MapDocument,
  state: (facility: Facility) => ValidationState | null,
  scale: number,
  ox: number,
  oy: number,
  width: number,
  height: number,
): void {
  const targets = new Map<Facility, Exclude<ValidationState, { status: 'ready' }>>();
  for (const facility of doc.facilities) {
    const status = state(facility);
    if (status && status.status !== 'ready') {
      targets.set(facility, status);
    }
  }
  if (!targets.size) {
    return;
  }
  const layout = validationLayout(doc, targets.keys(), scale, ox, oy, width, height);
  for (const [facility, status] of targets) {
    const placement = layout.get(facility);
    if (!placement) {
      continue;
    }
    const { x, y, size, anchor } = placement;
    if (anchor) {
      const line = document.createElement('span');
      line.className = 'plan-validation-leader';
      line.setAttribute('aria-hidden', 'true');
      line.style.left = `${anchor.x}px`;
      line.style.top = `${anchor.y}px`;
      line.style.width = `${Math.hypot(y - anchor.y, x - anchor.x)}px`;
      line.style.transform = `rotate(${Math.atan2(y - anchor.y, x - anchor.x)}rad)`;
      layer.append(line);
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
    marker.style.left = `${x - size / 2}px`;
    marker.style.top = `${y - size / 2}px`;
    marker.style.setProperty('--marker-size', `${size}px`);
    const icon = document.createElement('span');
    icon.className = status.status === 'checking' ? 'plan-validation-spinner' : '';
    icon.textContent = status.status === 'error' ? '⚠' : '';
    icon.setAttribute('aria-hidden', 'true');
    marker.append(icon);
    const tooltip = document.createElement('span');
    tooltip.className = 'site-warning-message';
    tooltip.setAttribute('role', 'tooltip');
    tooltip.textContent = message;
    marker.append(tooltip);
    layer.append(marker);
  }
}
