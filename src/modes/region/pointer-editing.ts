/**
 * @file 地域上のポインター操作を編集内容に反映する。
 * @see [地域モード](../../../docs/specs/L5/editor.region.md)
 */
import { cloneDrawing } from '../../models/tile-layer.ts';
import { excluded } from '../../features/selection-filter/model.ts';
import { refreshEntrances } from '../../features/placed-assets/entrances.ts';
import { PlacementClipboard } from '../../app/placement-clipboard.ts';
import { element } from '../../utils/element.ts';
import { CANVAS_METRICS, handleHit } from '../../features/canvas/metrics.ts';
import { selectLine, lineContainsCell } from '../../features/canvas/row-column-selection.ts';
import { isBrushReplay } from '../../features/brush/replay.ts';
import { RegionRoute } from '../../features/routing/search-session.ts';
import { stationLabelOverlaps } from '../../features/placed-assets/station-label.ts';
import { editSnapshot, regionFacilitySnapshot } from '../../features/history/edit-snapshot.ts';
import { paletteColor } from '../../features/palette/palette.ts';
import { transformNameRange, updateNameRangeCells } from '../../features/labels/editor.ts';
import { rectangularName } from '../../features/labels/resize.ts';
import { directionAt, directionCell, moveDirection } from '../../features/directions/markers.ts';
import { invalidateMapCell } from '../../features/canvas/map-blocks.ts';
import { type EraseTarget } from '../../components/eraser-controls.ts';
import { eraseEnvironment, isEnvironmentTool, paintEnvironment } from '../../features/brush/environment.ts';
import { RegionEditor } from '../../modes/region/editor.ts';
import {
  PAINTS,
  type Paint,
  type Cell,
  type CellKey,
  type DirectionMarker,
  type Facility,
  type MapDocument,
  type NameRange,
  type Tool,
} from '../../models/map.ts';
import { bounds, columnName, key, point, position, rectangle } from '../../utils/grid.ts';
import { connectedPaint, facilityCells } from '../../features/map/document.ts';
import { nearestEntrance } from '../../features/placed-assets/entrances.ts';
import { paintStairs, paintTerrainAt } from '../../features/brush/terrain-brush.ts';
import { eraseTrackPoint } from '../../features/brush/tracks.ts';
import {
  stationsError,
  createPlacementCheck,
  type PlacementCheck,
} from '../../features/placed-assets/facility-placement.ts';

import type { RegionSelection } from './editor.ts';

type Gesture = {
  placement?: PlacementCheck;
  mode:
    | 'paint'
    | 'range'
    | 'stairs-range'
    | 'move'
    | 'resize'
    | 'label'
    | 'name-move'
    | 'name-resize'
    | 'entrance'
    | 'direction';
  start: Cell;
  last: Cell;
  before: MapDocument;
  target?: string;
  entranceIndex?: number;
  initial?: Facility | NameRange;
  invalid?: string;
  fine: boolean;
  erase: boolean;
};

interface RegionPointerHost {
  terrainStairIssue(view: MapDocument, cells: CellKey[]): string;
  doc: MapDocument;
  selection: RegionSelection;
  tool: Tool;
  nameCells: Set<CellKey>;
  readonly eraseTargets: ReadonlySet<EraseTarget>;
  readonly brushSize: number;
  readonly canvas: HTMLCanvasElement;
  readonly route: RegionRoute;
  readonly region: RegionEditor;
  readonly clipboard: PlacementClipboard;
  selected(): Facility | NameRange | undefined;
  paletteTarget(): import('../../features/palette/palette.ts').ColoredItem | undefined;
  selectedDirection(): DirectionMarker | undefined;
  scale(): number;
  pointerPosition(event: MouseEvent): Cell;
  at(event: MouseEvent): Cell;
  inside(p: Cell): boolean;
  clamp(p: Cell): Cell;
  selectMultiple(ids: string[]): void;
  update(): void;
  render(): void;
  commit(before: MapDocument): void;
  message(message: string, error?: boolean): void;
  saveError(error: Error): void;
  inspector(): void;
  actionButton(parent: HTMLElement, action: string, text: string, disabled?: boolean): void;
  planAction(parent: HTMLElement, facility: Facility): void;
}

/** 地域上の選択・塗り・配置のポインタ操作を管理する。 */
export class RegionPointerEditing {
  gesture: Gesture | null = null;

  /**
   * 地域編集とキャンバスの操作を受け取る。
   * @param host 地域の状態と画面操作
   * @returns なし
   */
  constructor(private readonly host: RegionPointerHost) {}

  /**
   * 編集途中のジェスチャーを破棄する。
   * @param なし
   * @returns なし
   */
  cancel(): void {
    if (this.gesture) {
      this.host.doc = this.gesture.before;
    }
    this.gesture = null;
  }

  /**
   * 行き先のホバー表示を閉じる。
   * @param なし
   * @returns なし
   */
  hideDirectionTooltip(): void {
    element('#direction-tooltip').hidden = true;
  }
  /**
   * 行き先名と警告理由をテキストとして表示する。
   * @param event ポインタ
   * @returns なし
   */
  private showDirectionTooltip(event: PointerEvent): void {
    const rect = this.host.canvas.getBoundingClientRect();
    const tooltip = element('#direction-tooltip');
    const marker =
      event.clientX - rect.left >= CANVAS_METRICS.rulerPx && event.clientY - rect.top >= CANVAS_METRICS.rulerPx
        ? excluded.has('direction')
          ? undefined
          : directionAt(this.host.doc, this.host.pointerPosition(event), this.host.scale())
        : undefined;
    if (!marker || this.gesture) {
      tooltip.hidden = true;
      return;
    }
    tooltip.textContent =
      marker.name +
      (marker.warning
        ? ' — ⚠️ 行き先の設置箇所の塗りが変更されたか、施設が重なっています。選択・編集で有効な場所へ移動すると解除します。'
        : '');
    tooltip.style.left = `${Math.max(8, Math.min(event.clientX + 12, window.innerWidth - 300))}px`;
    tooltip.style.top = `${Math.min(event.clientY + 16, window.innerHeight - 100)}px`;
    tooltip.hidden = false;
  }
  /**
   * ホバー対象の名称範囲を照合する。
   * @param id 対象ID
   * @param label 名称範囲
   * @returns 一致するか
   */
  private hoverLabel(id: string, label: NameRange): boolean {
    return label.id === id;
  }
  /**
   * ドラッグ対象のIDを判定する。
   * @param item 対象
   * @returns 一致可否
   */
  private matchesGesture(item: { id: string }): boolean {
    return item.id === this.gesture?.target;
  }
  /**
   * ブラシの一地点を適用する。
   * @param p セル位置
   * @returns なし
   */
  private applyStroke(p: Cell): void {
    const g = this.gesture;
    if (!g) {
      return;
    }
    if (g.mode !== 'paint') {
      return;
    }
    const size = g.fine
      ? 1
      : this.host.tool === 'stairs' || this.host.tool === 'stairs-erase'
        ? this.host.doc.division
        : this.host.brushSize;
    const stairs = this.host.tool === 'stairs' || this.host.tool === 'stairs-erase';
    const start = stairs
      ? { x: Math.floor(p.x / size) * size, y: Math.floor(p.y / size) * size }
      : { x: p.x - Math.floor((size - 1) / 2), y: p.y - Math.floor((size - 1) / 2) };
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        if (!this.host.inside({ x: start.x + dx, y: start.y + dy })) {
          continue;
        }
        if (Object.hasOwn(PAINTS, this.host.tool)) {
          paintTerrainAt(this.host.doc, start.x + dx, start.y + dy, this.host.tool as Paint);
          continue;
        }
        const value = key(start.x + dx, start.y + dy);
        if (this.host.tool === 'name-brush') {
          updateNameRangeCells(this.host.nameCells, [value], g.erase);
        } else if (this.host.tool === 'erase') {
          eraseEnvironment(this.host.doc, value, this.host.eraseTargets);
          if (this.host.eraseTargets.has('track-points')) {
            eraseTrackPoint(this.host.doc, value);
          }
          if (this.host.eraseTargets.has('directions')) {
            const remaining = [];
            for (const marker of this.host.doc.directions) {
              if (directionCell(marker, this.host.doc.division) !== value) {
                remaining.push(marker);
              }
            }
            this.host.doc.directions = remaining;
          }
          if (this.host.eraseTargets.has('stairs')) {
            delete this.host.doc.stairs[value];
          }
        } else if (isEnvironmentTool(this.host.tool)) {
          paintEnvironment(this.host.doc, value, this.host.tool);
        }
        if (this.host.tool === 'stairs') {
          paintStairs(
            this.host.doc,
            value,
            element<HTMLSelectElement>('#stairs-direction').value === 'vertical' ? 'vertical' : 'horizontal',
          );
        } else if (this.host.tool === 'stairs-erase') {
          delete this.host.doc.stairs[value];
        }
        if (this.host.tool === 'erase' || this.host.tool === 'stairs-erase') {
          invalidateMapCell(this.host.doc, value);
        }
      }
    }
  }
  /**
   * 地域のポインタ操作を開始する。
   * @param event ポインタ
   * @returns なし
   */
  down(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    element('#context').hidden = true;
    this.host.canvas.focus();
    const p = this.host.at(event);
    const rect = this.host.canvas.getBoundingClientRect();
    const localX = event.clientX - rect.left;
    const localY = event.clientY - rect.top;
    this.hideDirectionTooltip();
    if (this.host.tool === 'route') {
      if (localX >= CANVAS_METRICS.rulerPx && localY >= CANVAS_METRICS.rulerPx && this.host.inside(p)) {
        this.host.route.click(
          this.host.doc,
          key(p.x, p.y),
          this.host.update,
          this.host.pointerPosition(event),
          Math.min(0.8, (6 * this.host.doc.division) / this.host.scale()),
        );
      }
      return;
    }
    if (
      this.host.tool === 'select' &&
      event.shiftKey &&
      !event.metaKey &&
      !event.ctrlKey &&
      localX >= CANVAS_METRICS.rulerPx &&
      localY >= CANVAS_METRICS.rulerPx &&
      this.host.inside(p)
    ) {
      const facility = this.host.region.facilityAt(p);
      const hit =
        this.host.region.labelAt(this.host.pointerPosition(event)) ??
        (facility ? { kind: 'facility' as const, id: facility.id } : this.host.region.nameRangeAt(p));
      if (hit && 'id' in hit) {
        const ids = new Set(
          this.host.selection?.kind === 'multiple'
            ? this.host.selection.ids
            : this.host.selection && 'id' in this.host.selection && this.host.selection.kind !== 'direction'
              ? [this.host.selection.id]
              : [],
        );
        if (ids.has(hit.id)) {
          ids.delete(hit.id);
        } else {
          ids.add(hit.id);
        }
        this.host.selectMultiple([...ids]);
        this.host.update();
        return;
      }
    }
    const marker =
      localX >= CANVAS_METRICS.rulerPx && localY >= CANVAS_METRICS.rulerPx
        ? excluded.has('direction')
          ? undefined
          : directionAt(this.host.doc, this.host.pointerPosition(event), this.host.scale())
        : undefined;
    if (
      localX >= CANVAS_METRICS.rulerPx &&
      localY >= CANVAS_METRICS.rulerPx &&
      this.host.inside(p) &&
      this.host.tool === 'direction'
    ) {
      void this.host.region.editDirection(this.host.pointerPosition(event), marker?.id).catch(this.host.saveError);
      return;
    }
    if (marker && this.host.tool === 'select') {
      this.host.selection = { kind: 'direction', id: marker.id };
      this.gesture = {
        mode: 'direction',
        start: p,
        last: p,
        before: editSnapshot(this.host.doc),
        target: marker.id,
        fine: true,
        erase: false,
      };
      this.host.canvas.setPointerCapture(event.pointerId);
      this.host.update();
      return;
    }
    const erasingMarker = marker && this.host.tool === 'erase' && this.host.eraseTargets.has('directions');
    const entrance =
      !erasingMarker && this.host.tool !== 'track-point' && !event.metaKey && !event.ctrlKey
        ? this.host.region.entranceAt(event)
        : undefined;
    if (entrance) {
      this.host.selection = { kind: 'facility', id: entrance.facility.id };
      this.host.tool = 'select';
      this.gesture = {
        mode: 'entrance',
        start: p,
        last: p,
        before: editSnapshot(this.host.doc),
        target: entrance.facility.id,
        entranceIndex: entrance.index,
        fine: true,
        erase: false,
      };
      this.host.canvas.setPointerCapture(event.pointerId);
      this.host.update();
      return;
    }
    if (
      !isBrushReplay(event) &&
      localY < CANVAS_METRICS.rulerPx &&
      localX > CANVAS_METRICS.rulerPx &&
      p.x >= 0 &&
      p.x < this.host.doc.cols * this.host.doc.division
    ) {
      this.host.selection = selectLine(
        this.host.selection?.kind === 'line' ? this.host.selection : null,
        'x',
        Math.floor(p.x / this.host.doc.division),
        event.shiftKey,
      );
      this.host.update();
      return;
    }
    if (
      !isBrushReplay(event) &&
      localX < CANVAS_METRICS.rulerPx &&
      localY > CANVAS_METRICS.rulerPx &&
      p.y >= 0 &&
      p.y < this.host.doc.rows * this.host.doc.division
    ) {
      this.host.selection = selectLine(
        this.host.selection?.kind === 'line' ? this.host.selection : null,
        'y',
        Math.floor(p.y / this.host.doc.division),
        event.shiftKey,
      );
      this.host.update();
      return;
    }
    if (!this.host.inside(p)) {
      return;
    }
    if (this.host.selection?.kind === 'all') {
      this.host.selection = null;
    }
    const before = this.host.tool === 'select' ? this.host.doc : editSnapshot(this.host.doc);
    const n = this.host.doc.division;
    if (this.host.tool === 'stairs') {
      this.gesture = { mode: 'stairs-range', start: p, last: p, before, fine: true, erase: false };
    } else if (this.host.tool === 'name' || this.host.tool === 'name-brush') {
      if (event.altKey) {
        updateNameRangeCells(this.host.nameCells, connectedPaint(this.host.doc, key(p.x, p.y)), false);
        this.host.update();
        return;
      }
      this.gesture = {
        mode: this.host.tool === 'name' ? 'range' : 'paint',
        start: p,
        last: p,
        before,
        fine: false,
        erase: event.shiftKey,
      };
    } else if (this.host.tool !== 'select') {
      this.gesture = { mode: 'paint', start: p, last: p, before, fine: false, erase: false };
    } else {
      const selected = this.host.selected();
      if (selected && !('origin' in selected) && rectangularName(selected.cells) && !event.metaKey && !event.ctrlKey) {
        const b = bounds(selected.cells);
        const at = this.host.pointerPosition(event);
        const step = this.host.scale() / n;
        if (handleHit((at.x - b.x - b.width) * step, (at.y - b.y - b.height) * step)) {
          this.gesture = {
            mode: 'name-resize',
            start: p,
            last: p,
            before,
            initial: cloneDrawing(selected),
            fine: true,
            erase: false,
          };
        }
      }
      if (selected && 'origin' in selected && rectangularName(selected.cells) && !event.metaKey && !event.ctrlKey) {
        const b = bounds(facilityCells(selected, n));
        const at = this.host.pointerPosition(event);
        const step = this.host.scale() / n;
        if (handleHit((at.x - b.x - b.width) * step, (at.y - b.y - b.height) * step)) {
          this.gesture = {
            mode: 'resize',
            start: p,
            last: p,
            before,
            target: selected.id,
            initial: regionFacilitySnapshot(selected),
            fine: event.shiftKey,
            erase: false,
          };
        }
      }
      if (!this.gesture) {
        const facility = this.host.region.facilityAt(p);
        const textLabel = this.host.region.labelAt(this.host.pointerPosition(event));
        const label = textLabel ?? this.host.region.nameRangeAt(p);
        const modifying = event.metaKey || event.ctrlKey;
        const prefersRange =
          label?.kind === 'label' &&
          (textLabel?.kind === 'label' ||
            (this.host.selection?.kind === 'label' && this.host.selection.id === label.id));
        if (facility && !modifying && !prefersRange) {
          this.host.selection = { kind: 'facility', id: facility.id };
          this.gesture = {
            mode: 'move',
            start: p,
            last: p,
            before,
            target: facility.id,
            initial: regionFacilitySnapshot(facility),
            fine: event.shiftKey,
            erase: false,
          };
        } else if (modifying && !prefersRange && (facility || label?.kind === 'facility')) {
          const target = label?.kind === 'facility' ? label.id : facility!.id;
          this.host.selection = { kind: 'facility', id: target };
          this.gesture = {
            mode: 'label',
            start: p,
            last: p,
            before,
            target,
            initial:
              this.host.selected() && 'origin' in this.host.selected()!
                ? regionFacilitySnapshot(this.host.selected() as Facility)
                : cloneDrawing(this.host.selected()),
            fine: true,
            erase: false,
          };
        } else if (label?.kind === 'facility') {
          this.host.selection = label;
        } else if (label) {
          this.host.selection = label;
          this.gesture = {
            mode: modifying ? 'label' : 'name-move',
            start: p,
            last: p,
            before,
            target: 'id' in label ? label.id : undefined,
            initial:
              this.host.selected() && 'origin' in this.host.selected()!
                ? regionFacilitySnapshot(this.host.selected() as Facility)
                : cloneDrawing(this.host.selected()),
            fine: modifying || event.shiftKey,
            erase: false,
          };
        } else {
          const facility = this.host.region.facilityAt(p);
          this.host.selection = facility ? { kind: 'facility', id: facility.id } : this.host.region.terrainAt(p);
        }
      }
    }
    if (this.gesture) {
      if (this.gesture.mode === 'label') {
        this.gesture.start = this.host.pointerPosition(event);
      }
      if (before === this.host.doc) {
        this.gesture.before = editSnapshot(
          this.host.doc,
          undefined,
          this.gesture.target ??
            (this.host.selection && 'id' in this.host.selection ? this.host.selection.id : undefined),
        );
      }
      if (this.gesture.target && ['resize', 'move'].includes(this.gesture.mode)) {
        const target = this.host.doc.facilities.find(this.matchesGesture.bind(this));
        if (target) {
          this.gesture.placement = createPlacementCheck(this.host.doc, target);
        }
      }
      this.host.canvas.setPointerCapture(event.pointerId);
      this.applyStroke(p);
    }
    this.host.update();
  }
  /**
   * 地域のポインタ操作を反映する。
   * @param event ポインタ
   * @returns なし
   */
  move(event: PointerEvent): void {
    this.showDirectionTooltip(event);
    const hoverCell = this.host.at(event);
    const hoverFacility = this.host.region.facilityAt(hoverCell);
    const hoverRange = this.host.region.nameRangeAt(hoverCell);
    const hoverItem =
      hoverFacility ??
      (hoverRange && 'id' in hoverRange
        ? this.host.doc.labels.find(this.hoverLabel.bind(this, hoverRange.id))
        : undefined);
    this.host.canvas.title =
      hoverFacility?.kind !== 'station' && hoverItem?.paletteId
        ? paletteColor(this.host.doc, 'map', hoverItem.paletteId).name
        : '';
    this.host.canvas.style.cursor = event.altKey
      ? 'grab'
      : this.gesture?.mode === 'entrance'
        ? 'grabbing'
        : this.host.region.entranceAt(event)
          ? 'grab'
          : '';
    const raw = this.host.at(event);
    if (this.host.inside(raw)) {
      const p = point(raw.x, raw.y, this.host.doc.division);
      element('#coordinates').textContent =
        `列${columnName(p.X)} · 行${p.Y + 1} / X=${p.X} SX=${p.SX} Y=${p.Y} SY=${p.SY}`;
    }
    if (!this.gesture) {
      return;
    }
    const g = this.gesture;
    const p = this.host.clamp(g.mode === 'label' ? this.host.pointerPosition(event) : raw);
    if (g.mode === 'direction') {
      this.hideDirectionTooltip();
      const marker = this.host.doc.directions.find(this.matchesGesture.bind(this));
      if (marker) {
        if (!this.host.inside(raw) || !moveDirection(this.host.doc, marker, this.host.pointerPosition(event))) {
          g.invalid = '行き先の丸が、施設・水域を除く塗りのある場所に重なる位置へ移動してください。';
        } else {
          g.invalid = undefined;
        }
      }
      this.host.inspector();
    } else if (g.mode === 'entrance') {
      const facility = this.host.doc.facilities.find(this.matchesGesture.bind(this));
      if (facility && g.entranceIndex !== undefined) {
        const at = this.host.pointerPosition(event);
        const origin = position(facility.origin, this.host.doc.division);
        const previous = facility.entrances[g.entranceIndex];
        Object.assign(
          previous,
          nearestEntrance(
            facility,
            this.host.doc.division,
            { x: (at.x - origin.x) / this.host.doc.division, y: (at.y - origin.y) / this.host.doc.division },
            previous.side,
          ),
        );
      }
    } else if (g.mode === 'paint') {
      const dx = p.x - g.last.x;
      const dy = p.y - g.last.y;
      const count = Math.max(Math.abs(dx), Math.abs(dy));
      for (let i = 1; i <= count; i++) {
        this.applyStroke({ x: Math.round(g.last.x + (dx * i) / count), y: Math.round(g.last.y + (dy * i) / count) });
      }
    } else if (g.mode === 'move' && g.initial && 'origin' in g.initial) {
      const facility = this.host.doc.facilities.find(this.matchesGesture.bind(this));
      if (facility) {
        const origin = position(g.initial.origin, this.host.doc.division);
        const b = bounds(g.initial.cells);
        const step = 1;
        const x = Math.round((origin.x + p.x - g.start.x) / step) * step;
        const y = Math.round((origin.y + p.y - g.start.y) / step) * step;
        g.invalid = undefined;
        if (
          x + b.x >= 0 &&
          y + b.y >= 0 &&
          x + b.x + b.width <= this.host.doc.cols * this.host.doc.division &&
          y + b.y + b.height <= this.host.doc.rows * this.host.doc.division
        ) {
          const candidate = { ...facility, origin: point(x, y, this.host.doc.division) };
          g.invalid = g.placement!(candidate);
          if (!g.invalid) {
            facility.origin = candidate.origin;
            const label = position(g.initial.label, this.host.doc.division);
            const target = this.host.clamp({ x: label.x + x - origin.x, y: label.y + y - origin.y });
            facility.label = point(target.x, target.y, this.host.doc.division);
          }
        } else {
          g.invalid = 'マップの範囲外に出るため、移動を取り消しました。';
        }
      }
    } else if (g.mode === 'resize' && g.initial && 'origin' in g.initial) {
      const facility = this.host.doc.facilities.find(this.matchesGesture.bind(this));
      if (facility) {
        const origin = position(facility.origin, this.host.doc.division);
        const b = bounds(g.initial.cells);
        const cells = rectangle(
          { x: b.x, y: b.y },
          { x: Math.max(b.x, p.x - origin.x), y: Math.max(b.y, p.y - origin.y) },
        );
        g.invalid = g.placement!({ ...facility, cells });
        if (!g.invalid) {
          facility.cells = cells;
          refreshEntrances(facility, this.host.doc.division);
        }
      }
    } else if (g.mode === 'name-resize' && g.initial && !('origin' in g.initial)) {
      const target = this.host.selected();
      if (target && !('origin' in target)) {
        Object.assign(target, transformNameRange(g.initial, 'resize', p, g.start, this.host.doc, 'map'));
      }
    } else if (g.mode === 'name-move' && g.initial && !('origin' in g.initial)) {
      const target = this.host.selected();
      if (target && !('origin' in target)) {
        try {
          Object.assign(target, transformNameRange(g.initial, 'move', p, g.start, this.host.doc, 'map'));
          g.invalid = undefined;
        } catch (error) {
          g.invalid = (error as Error).message;
        }
      }
    } else if (g.mode === 'label' && g.initial) {
      const object = this.host.selected();
      if (object) {
        if (!('origin' in object) && !('origin' in g.initial)) {
          Object.assign(object, transformNameRange(g.initial, 'label', p, g.start, this.host.doc, 'map'));
        } else {
          const at = position(g.initial.label, this.host.doc.division);
          const target = this.host.clamp({ x: at.x + p.x - g.start.x, y: at.y + p.y - g.start.y });
          if (
            !('kind' in object) ||
            object.kind !== 'station' ||
            stationLabelOverlaps(object, this.host.doc.division, target, this.host.scale())
          ) {
            object.label = point(target.x, target.y, this.host.doc.division);
          }
        }
      }
    }
    g.last = p;
    this.host.render();
  }
  /**
   * 地域の操作を確定する。
   * @param event ポインタ
   * @returns なし
   */
  up(event: PointerEvent): void {
    if (!this.gesture) {
      return;
    }
    const g = this.gesture;
    if (g.mode === 'stairs-range') {
      const cells = rectangle(g.start, this.host.clamp(this.host.at(event)));
      g.invalid = this.host.terrainStairIssue(this.host.doc, cells) || undefined;
      if (!g.invalid) {
        for (const value of cells) {
          paintStairs(
            this.host.doc,
            value,
            element<HTMLSelectElement>('#stairs-direction').value === 'vertical' ? 'vertical' : 'horizontal',
          );
        }
      }
    }
    if (g.mode === 'range') {
      updateNameRangeCells(this.host.nameCells, rectangle(g.start, this.host.clamp(this.host.at(event))), g.erase);
    }
    this.gesture = null;
    if (this.host.canvas.hasPointerCapture(event.pointerId)) {
      this.host.canvas.releasePointerCapture(event.pointerId);
    }
    // 通常の塗りは施設や線路の配置に触れない。線路を消した場合は残った線分も検証する。
    const needsPlacementCheck =
      g.mode !== 'paint' || (this.host.doc.trackLines?.length ?? 0) !== (g.before.trackLines?.length ?? 0);
    const invalid = g.invalid ?? (needsPlacementCheck ? stationsError(this.host.doc) : undefined);
    if (invalid) {
      this.host.doc = g.before;
      this.host.update();
      this.host.message(invalid, true);
      return;
    }
    this.host.commit(g.before);
  }
  /**
   * 地域編集のドラッグが続いているか調べる。
   * @param なし
   * @returns ドラッグ中か
   */
  dragging(): boolean {
    return this.gesture !== null;
  }

  /**
   * 地域の右クリックメニューを表示する。
   * @param event ポインタ
   * @returns なし
   */
  contextMenu(event: MouseEvent): void {
    event.preventDefault();
    const rect = this.host.canvas.getBoundingClientRect();
    const p = this.host.at(event);
    const menu = element('#context');
    if (event.clientY - rect.top < CANVAS_METRICS.rulerPx) {
      this.host.selection = selectLine(
        this.host.selection?.kind === 'line' ? this.host.selection : null,
        'x',
        Math.floor(p.x / this.host.doc.division),
        event.shiftKey,
        true,
      );
    } else if (event.clientX - rect.left < CANVAS_METRICS.rulerPx) {
      this.host.selection = selectLine(
        this.host.selection?.kind === 'line' ? this.host.selection : null,
        'y',
        Math.floor(p.y / this.host.doc.division),
        event.shiftKey,
        true,
      );
    } else if (
      this.host.selection?.kind !== 'multiple' &&
      !(this.host.selection?.kind === 'line' && lineContainsCell(this.host.selection, p, this.host.doc.division))
    ) {
      const marker = excluded.has('direction')
        ? undefined
        : directionAt(this.host.doc, this.host.pointerPosition(event), this.host.scale());
      const facility = this.host.region.entranceAt(event)?.facility ?? this.host.region.facilityAt(p);
      if (marker) {
        this.host.selection = { kind: 'direction', id: marker.id };
      } else if (facility) {
        this.host.selection = { kind: 'facility', id: facility.id };
      } else {
        this.host.selection =
          this.host.region.labelAt(this.host.pointerPosition(event)) ??
          this.host.region.nameRangeAt(p) ??
          this.host.region.terrainAt(p);
      }
    }
    this.host.update();
    menu.replaceChildren();
    if (this.host.selection?.kind === 'line') {
      this.host.actionButton(menu, 'delete', this.host.selection.axis === 'x' ? '列を削除' : '行を削除');
    } else if (this.host.selection?.kind === 'multiple') {
      this.host.actionButton(menu, 'bulk-font', '文字サイズを統一');
      if (this.host.paletteTarget()) {
        this.host.actionButton(menu, 'palette-select', '色を選択');
      }
      this.host.actionButton(menu, 'delete', '選択した対象を削除');
    } else if (this.host.selection?.kind === 'direction') {
      this.host.actionButton(menu, 'direction-name', '表示を設定');
      this.host.actionButton(menu, 'delete', '削除');
    } else if (this.host.selection?.kind === 'terrain') {
      this.host.actionButton(menu, 'terrain-to-name', '名称範囲に変換');
    } else if (this.host.selection) {
      this.host.actionButton(menu, 'object-name', '表示を設定');
      this.host.actionButton(menu, 'font', 'フォントサイズ');
      if (this.host.selection.kind === 'facility') {
        const target = this.host.selected();
        if (target && 'origin' in target) {
          this.host.planAction(menu, target);
        }
        this.host.actionButton(menu, 'shape', '形状を変更');
        const object = this.host.selected();
        if (object && 'origin' in object && (object.floorplan || object.floorplanId)) {
          this.host.actionButton(menu, 'floorplan-delete', '間取りデータを削除');
        }
        if (object && 'origin' in object && object.kind !== 'station') {
          this.host.actionButton(menu, 'toggle-appearance', '登場／未登場を切替');
        }
        this.host.actionButton(menu, 'entrance-settings', '出入り口の設定');
      } else if (this.host.selection.kind === 'label') {
        this.host.actionButton(menu, 'edit-range', '形状を変更');
        this.host.actionButton(menu, 'name-to-facility', '施設に変換');
      }
      this.host.actionButton(menu, 'delete', '削除');
    }
    this.host.actionButton(menu, 'copy', 'コピー', !this.host.clipboard.copyTarget());
    this.host.actionButton(menu, 'paste', 'ペースト', !this.host.clipboard.canPaste());
    if (!menu.children.length) {
      return;
    }
    menu.hidden = false;
    menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`;
    menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`;
  }
}
