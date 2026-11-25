import { selectionLabel } from '../../components/selection-label.ts';
import { formatShapeMeasurements } from '../../features/canvas/area.ts';
import { lineSelectionText } from '../../features/canvas/line-selection.ts';
import { DEFAULT_FONT_SIZE } from '../../features/labels/defaults.ts';
import { PAINTS } from '../../models/map.ts';
import { columnName, position } from '../../utils/grid.ts';

import type { RegionHost } from './editor.ts';

/** 右側の選択情報・操作パネルを地域マップ用に更新する。@param host 地域マップの状態と操作 @param info 情報欄 @param actions 操作欄 @returns なし */
export function renderRegionInspector(host: RegionHost, info: HTMLElement, actions: HTMLElement): void {
  const doc = host.doc(), object = host.selected(), selection = host.selection(), tool = host.tool(), route = host.route();
  actions.replaceChildren();
  if (tool === 'route') {
    info.textContent = route.description(doc); info.style.whiteSpace = 'pre-line';
    if (route.path.length) host.actionButton(actions, 'route-waypoint', route.addingWaypoint ? '経由地を選択中' : '経由地を追加', route.busy || route.addingWaypoint || route.stops.length >= 12);
    host.actionButton(actions, 'route-clear', 'ルート探索を解除'); return;
  }
  if (host.editingFacility()) { info.textContent = '施設の形状をブラシ編集中\nShiftで形状を削る'; host.actionButton(actions, 'finish-shape', '形状編集を終了'); }
  else if (host.editingLabel() && (tool === 'name' || tool === 'name-brush')) { info.textContent = '名称範囲を編集中\n追加・Shift消去は操作ごとに反映されます'; host.actionButton(actions, 'finish-range', '範囲編集を終了'); }
  else if (selection?.kind === 'terrain') { info.textContent = `${PAINTS[selection.paint].name} · 連続範囲\n${formatShapeMeasurements(selection.cells, doc.division, doc.cellMeters)}`; host.actionButton(actions, 'terrain-to-name', '名称範囲に変換'); }
  else if (selection?.kind === 'multiple') { info.textContent = `${selection.ids.length}件を選択`; host.actionButton(actions, 'bulk-font', '文字サイズを統一'); host.actionButton(actions, 'delete', '選択した対象を削除'); }
  else if (selection?.kind === 'all') { info.textContent = '編集領域内をすべて選択'; host.actionButton(actions, 'delete', '選択した対象を削除'); }
  else if (selection?.kind === 'line') { info.textContent = lineSelectionText(selection); host.actionButton(actions, 'delete', '選択行・列を削除'); }
  else if (selection?.kind === 'direction') directionInspector(host, info, actions);
  else if (object) {
    info.textContent = `${selectionLabel('origin' in object ? object.kind === 'station' ? '駅' : '施設' : '名称範囲', object.name, object.subtitle)}\n${formatShapeMeasurements(object.cells, doc.division, doc.cellMeters, 'origin' in object)}`;
    host.actionButton(actions, 'object-name', '名称を設定'); host.actionButton(actions, 'font', `文字サイズ · ${object.fontSize}`);
    if ('origin' in object) {
      host.planAction(actions, object);
      host.actionButton(actions, 'shape', 'ブラシで形状を変更');
      if (object.kind !== 'station') host.actionButton(actions, 'color', object.appeared ? '未登場にする' : '登場済みにする');
      host.actionButton(actions, 'add-entrance', object.entrances.length ? '追加の出入り口を追加' : 'メインの出入り口を追加', object.entrances.length >= 4);
      for (let index = 0; index < object.entrances.length; index++) host.actionButton(actions, `remove-entrance:${index}`, index === 0 ? 'メインの出入り口を削除' : `出入り口${index + 1}を削除`);
      const hint = document.createElement('p'); hint.className = 'hint'; hint.textContent = `出入り口：${object.entrances.length}/4。先頭がメインです。削除すると残った順に番号を振り直します。三角をドラッグして位置と向きを変更できます。`; actions.append(hint);
    } else {
      host.actionButton(actions, 'edit-range', '名称範囲を編集'); host.actionButton(actions, 'name-to-facility', '施設に変換');
    }
    host.actionButton(actions, 'delete', '選択した対象を削除');
  } else {
    const count = host.nameCells().size;
    info.textContent = count ? `${count}サブガイドセルを名称範囲に選択` : '選択なし';
  }
  info.style.whiteSpace = 'pre-line';
}

/** 行き先の座標・名称と表示設定を右ペインへ構成する。@param host 地域マップの状態と操作 @param info 情報欄 @param actions 操作欄 @returns なし */
function directionInspector(host: RegionHost, info: HTMLElement, actions: HTMLElement): void {
  const doc = host.doc(), marker = host.selectedDirection();
  if (!marker) { info.textContent = '選択なし'; return; }
  const at = position(marker.position, doc.division), p = marker.position;
  info.textContent = `${selectionLabel('行き先', marker.name)}\n列${columnName(p.X)} · 行${p.Y + 1}\nX=${p.X} SX=${p.SX} / Y=${p.Y} SY=${p.SY}\n分割セル座標 (${at.x}, ${at.y})`;
  host.actionButton(actions, 'direction-name', '文字を変更');
  const label = document.createElement('label'), checkbox = document.createElement('input');
  checkbox.type = 'checkbox'; checkbox.checked = marker.showLabel ?? false; checkbox.dataset.directionSetting = 'showLabel';
  label.append(checkbox, '行き先を常に表示する'); actions.append(label);
  if (marker.showLabel) {
    host.actionButton(actions, 'direction-font', `文字サイズ · ${marker.fontSize ?? DEFAULT_FONT_SIZE.map}`);
    const placement = document.createElement('label'), select = document.createElement('select');
    placement.append('表示位置', select); select.dataset.directionSetting = 'labelSide'; select.setAttribute('aria-label', '表示位置');
    for (const [value, name] of [['top', '上'], ['bottom', '下'], ['left', '左'], ['right', '右']]) select.add(new Option(name, value));
    select.value = marker.labelSide ?? 'right'; actions.append(placement);
    const writingLabel = document.createElement('label'), writingSelect = document.createElement('select');
    writingLabel.append('文字方向', writingSelect); writingSelect.dataset.directionSetting = 'writing'; writingSelect.setAttribute('aria-label', '文字方向');
    writingSelect.add(new Option('横書き', 'horizontal')); writingSelect.add(new Option('縦書き', 'vertical'));
    writingSelect.value = marker.writing ?? 'horizontal'; actions.append(writingLabel);
  }
  host.actionButton(actions, 'delete', '選択した対象を削除');
}
