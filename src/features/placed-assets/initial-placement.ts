/**
 * @file 図面上の初期配置形状を求め、仮配置の範囲と配置可否を描く。
 * @see [設置物](../../../docs/specs/L5/editor.placements.md)
 */
import { FillArea, blankFillBoundary, enclosedFill } from '../brush/fill.ts';
import { drawFillPreview, FILL_PREVIEW_INK } from '../brush/fill-preview.ts';
import { facilityCells } from '../map/document.ts';
import type { Floorplan } from '../floorplan/model.ts';
import { objectCells } from './objects.ts';
import type { Cell, CellKey, Division, Facility, MapDrawing, MapDocument } from '../../models/map.ts';
import type { InputDialog } from '../../components/dialog.ts';
import { MIN_FONT_SIZE } from '../labels/defaults.ts';
import { nameSettingsFields } from '../labels/settings-fields.ts';
import { selectedWriting } from '../labels/writing.ts';
import { position, rectangle } from '../../utils/grid.ts';
import { outline } from '../canvas/render.ts';
import { facilityFillPath } from '../canvas/shape-paths.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';

export interface PlacementGuide {
  origin: Cell;
  cells: CellKey[];
  issue?: string | null;
  enclosed?: boolean;
}

/**
 * ポインター位置を含む基準セルの分割セルを返す。
 * @param at 図面上の分割座標
 * @param division 分割数
 * @returns 名称範囲の初期形状
 */
export function initialNameCells(at: Cell, division: Division): CellKey[] {
  const x = Math.floor(at.x / division) * division;
  const y = Math.floor(at.y / division) * division;
  return rectangle({ x, y }, { x: x + division - 1, y: y + division - 1 });
}

/**
 * 図面上の初期配置範囲を求める。
 * @param view 配置する図面
 * @param at ポインター座標
 * @param enclosed 閉塞範囲を選ぶか
 * @returns 絶対セル、閉塞しなければ空配列
 */
export function placementCells(view: MapDrawing | Floorplan, at: Cell, enclosed: boolean): CellKey[] {
  if (!enclosed) {
    return initialNameCells(at, view.division);
  }
  const occupied = new Set<CellKey>();
  for (const label of view.labels ?? []) {
    for (const value of label.cells) {
      occupied.add(value);
    }
  }
  const facilities = 'stations' in view ? view.stations : view.facilities;
  for (const item of facilities) {
    for (const value of facilityCells(item, view.division)) {
      occupied.add(value);
    }
  }
  if ('objects' in view) {
    for (const item of view.objects) {
      for (const value of objectCells(item, view.division)) {
        occupied.add(value);
      }
    }
  }
  const boundary = blankFillBoundary(view, occupied);
  /**
   * 地形・床と配置済みの形状を境界にする。
   * @param value 分割セル
   * @returns 境界か
   */
  function blocked(value: CellKey): boolean {
    return boundary(value) || ('floors' in view && view.floors[value] !== undefined);
  }
  return (
    enclosedFill(
      { x: Math.floor(at.x), y: Math.floor(at.y) },
      view.cols * view.division,
      view.rows * view.division,
      blocked,
    ) ?? []
  );
}

/**
 * 施設・駅の仮配置に表示する名称と文字設定を受け取る。
 * @param dialog 入力画面
 * @param item 仮配置の施設・駅
 * @param floorplan 間取りに置くか
 * @returns 確定したか
 */
export async function nameFacilityPlacement(dialog: InputDialog, item: Facility, floorplan = false): Promise<boolean> {
  const kind = item.kind === 'station' ? '駅' : '施設';
  const fields = nameSettingsFields(item.name, {
    subtitle: item.subtitle ?? '',
    writing: item.writing,
    section: kind,
    size: { minimum: floorplan ? MIN_FONT_SIZE.floorplan : MIN_FONT_SIZE.map, value: item.fontSize },
  });
  const values = await dialog.open(`${kind}を置く`, fields);
  if (!values) {
    return false;
  }
  const name = values.name.trim();
  if (!name) {
    throw new Error('名称を入力してください。');
  }
  Object.assign(item, {
    name,
    subtitle: values.subtitle.trim(),
    writing: selectedWriting(values.writing),
    fontSize: Number(values.size),
  });
  return true;
}

/** 地域のShift配置は横区間から外周を作り、同じ範囲内で再利用する。 */
const edges = new WeakMap<FillArea, Path2D>();

/**
 * 地域の空白の外周だけに線を引く。上下の隣接行に続く部分は省く。
 * @param area 配置する空白
 * @returns 分割セル座標の外周
 */
function placementEdge(area: FillArea): Path2D {
  const cached = edges.get(area);
  if (cached) {
    return cached;
  }
  const edge = new Path2D();
  area.eachRun(
    /**
     * 横区間の左右の端と上下の露出した辺を描く。
     * @param left 左端
     * @param right 右端
     * @param y 行
     * @returns なし
     */
    (left, right, y) => {
      edge.moveTo(left, y);
      edge.lineTo(left, y + 1);
      edge.moveTo(right + 1, y);
      edge.lineTo(right + 1, y + 1);
      for (const side of [0, 1]) {
        const neighbor = y + side * 2 - 1;
        let start = left;
        for (let x = left; x <= right; x++) {
          if (area.has(x, neighbor)) {
            if (start < x) {
              edge.moveTo(start, y + side);
              edge.lineTo(x, y + side);
            }
            start = x + 1;
          }
        }
        if (start <= right) {
          edge.moveTo(start, y + side);
          edge.lineTo(right + 1, y + side);
        }
      }
    },
  );
  edges.set(area, edge);
  return edge;
}

/**
 * 仮配置と同じセル位置を図面の表示範囲に描く。
 * @param ctx 描画先
 * @param guide 仮配置
 * @param step 分割セルの幅
 * @param ox 図面の横原点
 * @param oy 図面の縦原点
 * @param width 表示幅
 * @param height 表示高
 * @returns なし
 */
export function drawInitialPlacement(
  ctx: CanvasRenderingContext2D,
  guide: PlacementGuide | FillArea,
  step: number,
  ox: number,
  oy: number,
  width: number,
  height: number,
): void {
  const placement = guide instanceof FillArea ? undefined : guide;
  const x = ox + (placement?.origin.x ?? 0) * step;
  const y = oy + (placement?.origin.y ?? 0) * step;
  ctx.save();
  ctx.beginPath();
  ctx.rect(
    CANVAS_METRICS.rulerPx,
    CANVAS_METRICS.rulerPx,
    width - CANVAS_METRICS.rulerPx,
    height - CANVAS_METRICS.rulerPx,
  );
  ctx.clip();
  if (guide instanceof FillArea) {
    drawFillPreview(ctx, guide, step, x, y);
    outline(ctx, [], step, x, y, FILL_PREVIEW_INK, placementEdge(guide));
  } else if (guide.enclosed && !guide.issue) {
    drawFillPreview(ctx, guide.cells, step, x, y);
    outline(ctx, guide.cells, step, x, y, FILL_PREVIEW_INK);
  } else {
    const color = guide.issue ? '#d34c57' : '#25c485';
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(step, step);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = color;
    ctx.fill(facilityFillPath(guide.cells, step));
    ctx.restore();
    outline(ctx, guide.cells, step, x, y, color);
  }
  ctx.restore();
}

/**
 * グリッド上の物体をプレビューの位置と占有形状に変換する。
 * @param item 仮配置
 * @param view 編集面
 * @param issue 配置違反
 * @returns 描画情報
 */
export function placedGuide(
  item: Pick<Facility, 'origin' | 'cells'>,
  view: Pick<MapDocument, 'division'>,
  issue?: string | null,
): PlacementGuide {
  return { cells: item.cells, origin: position(item.origin, view.division), issue };
}
