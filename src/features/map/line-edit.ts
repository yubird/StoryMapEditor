import { cloneDrawing } from '../../models/tile-layer.ts';
import { editDrawingGrid } from '../canvas/drawing-grid.ts';
import { shiftComments } from '../comments/grid.ts';
import { pruneUnusedScenarioItems } from '../comments/model.ts';
import { shiftRoutes, routeInRange } from '../routing/geometry.ts';
import { removeTunnelsInRange, shiftTunnels, tunnelIntersectsRange } from '../tunnel/grid.ts';
import { trackOccupiesAxis, trackPath, cleanTrackConnections } from '../track/geometry.ts';
import type { CellKey, MapDocument, GridPoint } from '../../models/map.ts';
import { bounds, cell, key, point, position } from '../../utils/grid.ts';
import { facilityCells } from './document.ts';
import { MAP_MIN_SIZE } from './limits.ts';

/**
 * 行列範囲に塗り・配置物・名称・行き先が存在するかを調べる。
 * @param doc 文書
 * @param axis 軸
 * @param start 開始基準番号
 * @param end 終了基準番号
 * @returns 内容があるか。
 */
export function mapLinesOccupied(doc: MapDocument, axis: 'x' | 'y', start: number, end: number): boolean {
  const n = doc.division;
  const pointAxis = axis === 'x' ? 'X' : 'Y';
  if (
    doc.workComments?.data.comments.some(
      /**
       * 範囲のコメントを調べる。
       * @param item コメント
       * @returns 範囲内か
       */
      item =>
        item.commentTarget === 'region' &&
        item.regionId === doc.workComments!.regionId &&
        item.position[pointAxis] >= start &&
        item.position[pointAxis] <= end,
    )
  ) {
    return true;
  }
  for (const line of doc.routes ?? []) {
    if (routeInRange(line, axis, start * n, (end + 1) * n)) {
      return true;
    }
  }
  if (
    doc.tunnels?.some(
      /**
       * トンネルが範囲にかかるか調べる。
       * @param tunnel トンネル
       * @returns かかるか
       */
      tunnel => tunnelIntersectsRange(tunnel, axis, start * n, (end + 1) * n),
    )
  ) {
    return true;
  }
  for (let index = start; index <= end; index++) {
    if (trackOccupiesAxis(doc, axis, index)) {
      return true;
    }
  }
  /**
   * 選択範囲内のセルかを調べる。
   * @param value セル
   * @returns 範囲内か。
   */
  function inside(value: CellKey): boolean {
    const index = Math.floor(cell(value)[axis] / n);
    return index >= start && index <= end;
  }
  for (const field of ['paint', 'tracks', 'stairs'] as const) {
    for (const value of Object.keys(doc[field]) as CellKey[]) {
      if (inside(value)) {
        return true;
      }
    }
  }
  for (const light of doc.lights ?? []) {
    if (inside(key(light.cell.x, light.cell.y))) {
      return true;
    }
  }
  for (const facility of doc.facilities) {
    if (facilityCells(facility, n).some(inside)) {
      return true;
    }
  }
  for (const label of doc.labels) {
    if (label.cells.some(inside)) {
      return true;
    }
  }
  for (const marker of doc.directions) {
    const index = Math.floor(position(marker.position, n)[axis] / n);
    if (index >= start && index <= end) {
      return true;
    }
  }
  return false;
}

/**
 * 複数行列を一括で詰める。外周だけは指定時に内容も削除し、途中で失敗した場合は文書を変更しない。
 * @param doc 文書
 * @param axis 軸
 * @param start 開始基準番号
 * @param end 終了基準番号
 * @param removeContents 外周の内容を削除するか
 * @returns なし。
 */
export function deleteMapLines(
  doc: MapDocument,
  axis: 'x' | 'y',
  start: number,
  end: number,
  removeContents = false,
): void {
  const field = axis === 'x' ? 'cols' : 'rows';
  const count = end - start + 1;
  const n = doc.division;
  const low = start * n;
  const high = (end + 1) * n;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end >= doc[field]) {
    throw new Error('削除対象がありません。');
  }
  if (doc[field] - count < MAP_MIN_SIZE) {
    throw new Error(`列数・行数は${MAP_MIN_SIZE}未満にできません。`);
  }
  const occupied = mapLinesOccupied(doc, axis, start, end);
  if (occupied && !removeContents) {
    throw new Error('アセット・塗り・名称範囲があるため削除できません。対象を削除してから、もう一度試してください。');
  }
  if (occupied && start !== 0 && end !== doc[field] - 1) {
    throw new Error('内容を含む行・列の削除は、マップの端まで選択してください。');
  }
  const next = cloneDrawing(doc);
  if (removeContents && next.workComments) {
    const { data, regionId } = next.workComments;
    const pointAxis = axis === 'x' ? 'X' : 'Y';
    const comments = data.comments.filter(
      /**
       * 確認済みの削除範囲以外を残す。
       * @param item コメント
       * @returns 残すか
       */
      item =>
        item.commentTarget !== 'region' ||
        item.regionId !== regionId ||
        item.position[pointAxis] < start ||
        item.position[pointAxis] > end,
    );
    if (comments.length < data.comments.length) {
      data.comments = comments;
      pruneUnusedScenarioItems(data);
    }
  }
  if (next.lights) {
    next.lights = next.lights.filter(
      /**
       * 削除範囲外の光源を残す。
       * @param light 光源
       * @returns 残すか
       */
      light => light.cell[axis] < low || light.cell[axis] >= high,
    );
    for (const light of next.lights) {
      if (light.cell[axis] >= high) {
        light.cell[axis] -= count * n;
      }
    }
  }
  shiftComments(next, undefined, axis, start, -count);
  /**
   * 削除範囲の外のセルを移す。
   * @param value 元セル
   * @returns 移動後、範囲内ならnull。
   */
  function moveCell(value: CellKey): CellKey | null {
    const p = cell(value);
    if (p[axis] >= low && p[axis] < high) {
      return null;
    }
    if (p[axis] >= high) {
      p[axis] -= count * n;
    }
    return key(p.x, p.y);
  }
  /**
   * 点を詰め、必要なら残る領域へ収める。
   * @param value 点
   * @returns 移動後の点。
   */
  function movePoint(value: GridPoint): GridPoint {
    const p = position(value, n);
    if (p[axis] >= high) {
      p[axis] -= count * n;
    } else if (p[axis] >= low) {
      p[axis] = Math.min(low, (doc[field] - count) * n - 0.5);
    }
    return point(p.x, p.y, n);
  }
  for (const kind of ['paint', 'stairs', 'tracks'] as const) {
    const values: Record<string, unknown> = {};
    for (const [value, state] of Object.entries(doc[kind])) {
      const target = moveCell(value as CellKey);
      if (target) {
        values[target] = state;
      }
    }
    Object.assign(next, { [kind]: values });
  }
  if (next.routes) {
    next.routes = next.routes.filter(
      /**
       * 削除範囲を通らないルートを残す。
       * @param line ルート
       * @returns 残すか
       */
      line => !routeInRange(line, axis, low, high),
    );
  }
  shiftRoutes(next, axis, high, -count * n);
  next.trackLines = [];
  for (const line of doc.trackLines ?? []) {
    const coordinates = trackPath(doc, line).map(
      /**
       * 経路の対象軸を取り出す。
       * @param p 経路上の点
       * @returns 軸の座標
       */
      p => p[axis],
    );
    const min = Math.min(...coordinates);
    const max = Math.max(...coordinates);
    if (max >= low && min < high) {
      if (min < low || max >= high) {
        throw new Error('線路が削除範囲をまたいでいます。線路全体を範囲に含めてください。');
      }
      continue;
    }
    next.trackLines.push({ ...structuredClone(line), start: movePoint(line.start), end: movePoint(line.end) });
  }
  next.facilities = [];
  for (const facility of doc.facilities) {
    const original = facilityCells(facility, n);
    const kept: CellKey[] = [];
    for (const value of original) {
      const target = moveCell(value);
      if (target) {
        kept.push(target);
      }
    }
    if (!kept.length) {
      continue;
    }
    if (kept.length !== original.length) {
      throw new Error(
        `施設「${facility.name}」が削除範囲をまたいでいます。施設を移動するか、施設全体を範囲に含めてください。`,
      );
    }
    const moved = cloneDrawing(facility);
    moved.origin = movePoint(moved.origin);
    moved.label = movePoint(moved.label);
    const origin = position(moved.origin, n);
    moved.cells = [];
    for (const value of kept) {
      const p = cell(value);
      moved.cells.push(key(p.x - origin.x, p.y - origin.y));
    }
    next.facilities.push(moved);
  }
  next.labels = [];
  for (const label of doc.labels) {
    const cells: CellKey[] = [];
    for (const value of label.cells) {
      const target = moveCell(value);
      if (target) {
        cells.push(target);
      }
    }
    if (!cells.length) {
      continue;
    }
    const from = bounds(label.cells);
    const to = bounds(cells);
    const at = position(label.label, n);
    at[axis] += to[axis] - from[axis];
    const limit = (doc[field] - count) * n;
    if (at[axis] >= limit) {
      at[axis] = limit - 0.5;
    }
    at[axis] = Math.max(0, at[axis]);
    next.labels.push({ ...cloneDrawing(label), cells, label: point(at.x, at.y, n) });
  }
  next.directions = [];
  for (const marker of doc.directions) {
    const p = position(marker.position, n)[axis];
    if (p >= low && p < high) {
      continue;
    }
    next.directions.push({ ...structuredClone(marker), position: movePoint(marker.position) });
  }
  editDrawingGrid(next, axis, start, count);
  next[field] -= count;
  cleanTrackConnections(next);
  removeTunnelsInRange(next, axis, low, high);
  shiftTunnels(next, axis, high, -count * n);
  Object.assign(doc, next);
}
