import { excluded } from '../selection-filter/model.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { exportView, type ExportMode } from '../export/frame.ts';

export interface ViewLayers {
  includeBuildings: boolean;
  includeLights: boolean;
  includeAdjacentWalls: boolean;
}
type Diagram = { workId: string; mode: ExportMode; regionId?: string; facilityId?: string; floorNumber?: number };

/**
 * PNGと同じ可視範囲と、実在するセルに重なる両端込みの範囲を返す。
 * @param stage スクロール領域
 * @param scale 基準セルの画素数
 * @param diagram 作品と図面を特定する識別情報
 * @param doc 図面寸法
 * @param layers 取得時の補助表示
 * @returns 表示範囲と縮尺
 */
export function editorViewport(
  stage: HTMLElement,
  scale: number,
  diagram: Diagram,
  doc: { cols: number; rows: number },
  layers: ViewLayers = { includeBuildings: false, includeLights: false, includeAdjacentWalls: false },
) {
  const { area } = exportView(stage, scale);
  const startColumn = Math.max(1, Math.floor(area.x) + 1);
  const startRow = Math.max(1, Math.floor(area.y) + 1);
  const endColumn = Math.min(doc.cols, Math.ceil(area.x + area.width));
  const endRow = Math.min(doc.rows, Math.ceil(area.y + area.height));
  return {
    diagram,
    area,
    layers,
    excludedObjects: [...excluded],
    coordinateUnit: 'baseCell',
    origin: 'topLeftZeroBased',
    pixelsPerCell: scale,
    zoomPercent: (100 * scale) / (diagram.mode === 'world' ? 16 : CANVAS_METRICS.baseCellPx),
    pixelWidth: Math.round(area.width * scale),
    pixelHeight: Math.round(area.height * scale),
    cellsOneBasedInclusive:
      startColumn <= endColumn && startRow <= endRow ? { startColumn, startRow, endColumn, endRow } : null,
  };
}
