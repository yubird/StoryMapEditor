/**
 * @file 地域の選択状態に応じて設定欄を表示する。
 * @see [地域モード](../../../docs/specs/L5/editor.region.md)
 */
import { inspectorSelection } from '../../components/inspector-details.ts';
import { formatShapeMeasurements } from '../../features/canvas/area.ts';
import { lineSelectionText } from '../../features/canvas/row-column-selection.ts';
import { PAINTS } from '../../models/map.ts';
import { columnName, position } from '../../utils/grid.ts';

import type { RegionHost } from './editor.ts';

/**
 * 右側の選択情報・操作パネルを地域マップ用に更新する。
 * @param host 地域マップの状態と操作
 * @param info 情報欄
 * @param actions 操作欄
 * @returns なし
 */
export function renderRegionInspector(host: RegionHost, info: HTMLElement, actions: HTMLElement): void {
  const doc = host.doc();
  const object = host.selected();
  const selection = host.selection();
  const tool = host.tool();
  const route = host.route();
  actions.replaceChildren();
  if (tool === 'route') {
    info.replaceChildren(route.description(doc));
    actions.append(route.priorityControl(doc, host.update));
    route.appendPreferences(doc, actions, host.update);
    info.style.whiteSpace = 'pre-line';
    if (route.walk) {
      host.actionButton(actions, 'route-edit', '地点を再編集');
    } else {
      host.actionButton(actions, 'route-confirm', '確定', !route.canConfirm);
    }
    host.actionButton(actions, 'route-clear', 'ルート探索を解除');
    return;
  }
  if (selection?.kind === 'terrain') {
    inspectorSelection(
      info,
      PAINTS[selection.paint].name,
      undefined,
      undefined,
      formatShapeMeasurements(selection.cells, doc.division, doc.cellMeters),
    );
    host.actionButton(actions, 'terrain-to-name', '名称範囲に変換');
    host.actionButton(actions, 'delete', '地形を削除');
  } else if (selection?.kind === 'multiple') {
    info.textContent = `${selection.ids.length}件を選択`;
    host.actionButton(actions, 'bulk-font', '文字サイズを統一');
    host.actionButton(actions, 'delete', '選択した対象を削除');
  } else if (selection?.kind === 'all') {
    info.textContent = '編集領域内をすべて選択';
    host.actionButton(actions, 'delete', '選択した対象を削除');
  } else if (selection?.kind === 'line') {
    info.textContent = lineSelectionText(selection);
    host.actionButton(actions, 'delete', '選択行・列を削除');
  } else if (selection?.kind === 'direction') {
    directionInspector(host, info, actions);
  } else if (object) {
    inspectorSelection(
      info,
      'origin' in object ? (object.kind === 'station' ? '駅' : '施設') : '名称範囲',
      object.name,
      object.subtitle,
      formatShapeMeasurements(object.cells, doc.division, doc.cellMeters, 'origin' in object),
    );
    if ('origin' in object) {
      host.planAction(actions, object);
      host.actionButton(actions, 'object-name', '表示を設定');
      host.actionButton(actions, 'center-name', '名称を中央に戻す');
      if (object.kind !== 'station') {
        host.actionButton(actions, 'palette-select', '色を選択');
      }
      host.actionButton(actions, 'shape', '形状を変更');
      host.actionButton(actions, 'entrance-settings', '出入り口の設定');
      host.actionButton(actions, 'delete', object.kind === 'station' ? '駅を削除' : '施設を削除');
    } else {
      host.actionButton(actions, 'edit-range', '形状を変更');
      host.actionButton(actions, 'object-name', '表示を設定');
      host.actionButton(actions, 'center-name', '名称を中央に戻す');
      host.actionButton(actions, 'palette-select', '色を選択');
      host.actionButton(actions, 'delete', '名称範囲を削除');
    }
  } else {
    const count = host.nameCells().size;
    info.textContent = count ? `${count}サブガイドセルを名称範囲に選択` : '選択されていません';
  }
  info.style.whiteSpace = 'pre-line';
}

/**
 * 行き先の座標・名称と表示設定を右ペインへ構成する。
 * @param host 地域マップの状態と操作
 * @param info 情報欄
 * @param actions 操作欄
 * @returns なし
 */
function directionInspector(host: RegionHost, info: HTMLElement, actions: HTMLElement): void {
  const doc = host.doc();
  const marker = host.selectedDirection();
  if (!marker) {
    info.textContent = '選択されていません';
    return;
  }
  const at = position(marker.position, doc.division);
  const p = marker.position;
  inspectorSelection(
    info,
    '行き先',
    marker.name,
    undefined,
    `列${columnName(p.X)} · 行${p.Y + 1}\nX=${p.X} SX=${p.SX} / Y=${p.Y} SY=${p.SY}\n分割セル座標 (${at.x}, ${at.y})`,
  );
  host.actionButton(actions, 'direction-name', '表示を設定');
  host.actionButton(actions, 'delete', '行き先を削除');
}
