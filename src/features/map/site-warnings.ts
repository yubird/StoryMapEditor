import { shapeBounds } from '../placed-assets/shape-bounds.ts';
import type { MapDocument } from '../../models/map.ts';
import { position } from '../../utils/grid.ts';
import { exceedsSiteLimit, SITE_LIMIT_MESSAGE } from '../floorplan/site-limits.ts';

/**
 * 表示中の超過施設へ警告と説明を配置する。保存・PNGには含めない。
 * @param layer 表示レイヤー
 * @param doc 地域
 * @param scale 基準セルの画素数
 * @param ox 横原点
 * @param oy 縦原点
 * @param width 表示幅
 * @param height 表示高さ
 * @returns なし
 */
export function renderSiteWarnings(
  layer: HTMLElement,
  doc: MapDocument,
  scale: number,
  ox: number,
  oy: number,
  width: number,
  height: number,
): void {
  layer.replaceChildren();
  for (const facility of doc.facilities) {
    if (!exceedsSiteLimit(doc, facility)) {
      continue;
    }
    const area = shapeBounds(facility.cells);
    const origin = position(facility.origin, doc.division);
    const step = scale / doc.division;
    const x = ox + (origin.x + area.x) * step;
    const y = oy + (origin.y + area.y) * step;
    if (x + area.width * step < 32 || y + area.height * step < 32 || x > width - 24 || y > height - 24) {
      continue;
    }
    const marker = document.createElement('span');
    marker.className = 'site-warning';
    marker.dataset.facilityId = facility.id;
    marker.tabIndex = 0;
    marker.setAttribute('role', 'img');
    marker.setAttribute('aria-label', `${facility.name}: ${SITE_LIMIT_MESSAGE}`);
    marker.style.left = `${Math.max(34, Math.min(width - 34, x + 4))}px`;
    marker.style.top = `${Math.max(34, Math.min(height - 34, y + 4))}px`;
    marker.textContent = '⚠';
    const text = document.createElement('span');
    text.className = 'site-warning-message';
    text.setAttribute('role', 'tooltip');
    text.textContent = SITE_LIMIT_MESSAGE;
    marker.append(text);
    layer.append(marker);
  }
}
