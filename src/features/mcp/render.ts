/**
 * @file 地図の画像照会に必要な範囲と描画内容を準備する。
 * @see [render_map](../../../docs/specs/L6/mcp/mcp.render-map.md)
 */
import { MAP_BLOCK_SIZE } from '../canvas/map-blocks.ts';
import { pixelView, tileLayer, type PixelTile } from '../../models/tile-layer.ts';
import { activeFilter, imageFilter, type ImageFilter } from './object-visibility.ts';
import { runQuery } from './worker-query.ts';
import { effectiveZoomPercent, imageView, type ImageSize, type PixelRect } from './image-frame.ts';
import type { ImageRecord, LegendArgs } from './render-cache.ts';
import type { TravelMode } from '../routing/travel-mode.ts';
import { floorNumber } from '../floorplan/floors.ts';
import { visibleGridDivision } from '../canvas/metrics.ts';
import type { DrawingContent } from '../export/content.ts';
import type { WorkComment } from '../comments/model.ts';
import type { ViewLayers } from './context.ts';
import { worldCommentMarker } from '../world/comment-marker.ts';
import { position } from '../../utils/grid.ts';
import type { verticalLevels } from './vertical-context.ts';
import type { floorRegistration } from './floorplan-overview.ts';
import type { Bounds, Cell, CellKey, MapDrawing, MapDocument, Facility } from '../../models/map.ts';
import type { Floorplan, LevelConnection } from '../floorplan/model.ts';
import type { WorldState } from '../world/editing.ts';
import type { PaletteColor } from '../palette/palette.ts';
import type { ExportFrame } from '../export/frame.ts';
import type { Diagram, PlaceArgs } from './places.ts';
import { key } from '../../utils/grid.ts';
import type { RenderCache } from './render-cache.ts';

export type RenderData =
  | {
      mode: 'world';
      drawing: MapDrawing;
      regions: WorldState['regions'];
      landmarks: WorldState['landmarks'];
      palette: PaletteColor[];
      names: Map<string, { name: string } | null>;
    }
  | { mode: 'region'; drawing: MapDrawing & Pick<MapDocument, 'lights'>; palette: PaletteColor[] }
  | {
      mode: 'floorplan';
      plan: Floorplan;
      levels: ReturnType<typeof verticalLevels>;
      registration: ReturnType<typeof floorRegistration>;
      connections: LevelConnection[];
      palette: PaletteColor[];
    };
export interface RenderLayers extends DrawingContent, ViewLayers {
  includeComments: boolean;
}
export interface RenderArgs extends PlaceArgs, Partial<RenderLayers> {
  useEditorVisibility?: boolean;
  resetOverrides?: boolean;
  includeSiteShape?: boolean;
  kind?: string;
  commentId?: string;
  zoom?: number;
  imageSize?: ImageSize;
  renderId?: string;
  point?: Cell;
  rect?: PixelRect;
  viewport?: {
    diagram: Diagram;
    area: Bounds;
    pixelsPerCell?: number;
    layers?: Partial<ViewLayers>;
    excludedObjects?: string[];
  };
}
export interface RenderJob {
  selectionFilter?: ImageFilter;
  modes: TravelMode[];
  data: RenderData;
  frame: ExportFrame;
  layers: RenderLayers;
  comments: { id: string; at: Cell }[];
}

/**
 * 対象階に対応する参考壁を取り出す。
 * @param data 描画時点の情報
 * @returns 隣接階の壁と分割数
 */
export function adjacentLevel(data: RenderData) {
  if (data.mode !== 'floorplan') {
    return;
  }
  const current = floorNumber(data.plan);
  if (current === 1) {
    return;
  }
  return data.levels.find(
    /**
     * 地下は1階、上階は直下を探す。
     * @param level 階
     * @returns 参照先か
     */
    level => level.number === (current === 0 ? 1 : current - 1),
  );
}

/**
 * 各要求で表示条件を解決する。画面の設定は取得済みのものだけ参照する。
 * @param args 要求
 * @param data 描画対象
 * @returns 対象図面で有効な表示条件
 */
export function renderLayers(args: RenderArgs, data: RenderData): RenderLayers {
  const view = args.viewport;
  const captured = view?.layers;
  const world = data.mode === 'world';
  const region = data.mode === 'region';
  const plan = data.mode === 'floorplan';
  const rail = region || (plan && floorNumber(data.plan) === 1);
  return {
    includeGrid: args.includeGrid ?? !!view,
    includeComments: args.includeComments ?? !!view,
    includeBuildings: plan && (args.includeBuildings ?? captured?.includeBuildings ?? false),
    includeLights: !world && (args.includeLights ?? captured?.includeLights ?? false),
    includeAdjacentWalls:
      !!adjacentLevel(data) && (args.includeAdjacentWalls ?? captured?.includeAdjacentWalls ?? false),
    includeRegionNames: world && (args.includeRegionNames ?? true),
    includeLandmarkNames: world && (args.includeLandmarkNames ?? true),
    includeDirectionNames: region && (args.includeDirectionNames ?? true),
    includeLabelNames: args.includeLabelNames ?? true,
    includeFacilityNames: rail && (args.includeFacilityNames ?? true),
    includeTunnelNames: region && (args.includeTunnelNames ?? true),
    includeRoomNames: plan && (args.includeRoomNames ?? true),
    includeObjectNames: plan && (args.includeObjectNames ?? true),
    includeTracks: rail && (args.includeTracks ?? true),
    includeRoutes: !plan && (args.includeRoutes ?? true),
  };
}
/**
 * 附属間取りの転送を避けて施設の描画情報を取り出す。
 * @param facility 元の施設
 * @returns 地図上に描く施設
 */
function drawnFacility(facility: Facility): Facility {
  const { floorplan, floorplanFurnitureNames, ...shape } = facility;
  return shape;
}
/**
 * 小さな範囲の画像へ大型図面の全塗り辞書を送らずに済むよう切り出す。
 * @param source 元のセル層
 * @param area 基準セル範囲
 * @param doc 図面寸法
 * @returns 転送する層
 */
function croppedLayer<T>(
  source: Partial<Record<CellKey, T>>,
  area: Bounds,
  doc: { division: number; cols: number; rows: number },
) {
  const n = doc.division;
  const left = Math.max(0, Math.floor(area.x * n) - 1);
  const top = Math.max(0, Math.floor(area.y * n) - 1);
  const right = Math.min(doc.cols * n, Math.ceil((area.x + area.width) * n) + 1);
  const bottom = Math.min(doc.rows * n, Math.ceil((area.y + area.height) * n) + 1);
  if (left === 0 && top === 0 && right === doc.cols * n && bottom === doc.rows * n) {
    return source;
  }
  const numeric = tileLayer(source);
  if (numeric) {
    const area = { x: left, y: top, width: right - left, height: bottom - top };
    if (area.width * area.height > 65536) {
      return numeric.crop(area) as Partial<Record<CellKey, T>>;
    }
    // 旧来の小範囲抽出は全体描画と異なり、編集順によらず行・列順で重ねる。
    const palette = numeric.data.palette!;
    const tiles: PixelTile[] = [];
    const span = MAP_BLOCK_SIZE * n;
    for (let y = top; y < bottom; y += span - (y % span)) {
      for (let x = left; x < right; x += span - (x % span)) {
        const width = Math.min(right - x, span - (x % span));
        const height = Math.min(bottom - y, span - (y % span));
        const pixels = new Uint8Array(width * height);
        for (let j = 0; j < height; j++) {
          for (let i = 0; i < width; i++) {
            const id = numeric.get(x + i, y + j);
            if (id) {
              pixels[j * width + i] = palette.indexOf(id);
            }
          }
        }
        if (pixels.some(Boolean)) {
          tiles.push({ x, y, width, height, pixels });
        }
      }
    }
    return pixelView({ tiles, palette: palette.slice() }) as Partial<Record<CellKey, T>>;
  }
  if ((right - left) * (bottom - top) > 65536) {
    return source;
  }
  const layer: Partial<Record<CellKey, T>> = {};
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const k = key(x, y);
      if (source[k] !== undefined) {
        layer[k] = source[k];
      }
    }
  }
  return layer;
}
/**
 * 対象階・描画範囲だけをWorkerに渡す。
 * @param data 図面
 * @param area 描画範囲
 * @returns 一回の描画と凡例の読み取り元
 */
function snapshot(data: RenderData, area: Bounds): RenderData {
  const doc = data.mode === 'floorplan' ? data.plan : data.drawing;
  const paint = croppedLayer(doc.paint, area, doc);
  const tracks = croppedLayer(doc.tracks, area, doc);
  const stairs = croppedLayer(doc.stairs ?? {}, area, doc);
  if (data.mode === 'floorplan') {
    const levels = data.levels.map(
      /**
       * 同じ画像範囲に各階の床材を切り出す。壁と部屋の閉塞は図面全体で照合する。
       * @param level 階
       * @returns 凡例用の階
       */
      level => ({ ...level, floors: croppedLayer(level.floors, area, doc) }),
    );
    return {
      ...data,
      levels,
      plan: { ...data.plan, paint, tracks, stairs, floors: croppedLayer(data.plan.floors, area, doc) },
    };
  }
  const { name, cols, rows, cellMeters, division, north, trackLines, directions, labels, tunnels, routes, facilities } =
    data.drawing;
  return {
    ...data,
    drawing: {
      name,
      cols,
      rows,
      cellMeters,
      division,
      north,
      trackLines,
      directions,
      labels,
      tunnels,
      routes,
      paint,
      stairs,
      tracks,
      ...(data.mode === 'region' && { lights: data.drawing.lights }),
      facilities: facilities.map(drawnFacility),
    },
  };
}
/**
 * 最新の図面から描画と凡例の共通入力を作る。
 * @param data 図面
 * @param frame 表示枠
 * @param layers 表示条件
 * @param markers コメント
 * @param modes 移動手段
 * @param selectionFilter 画像固有の選択フィルター
 * @returns Workerへの入力
 */
function makeJob(
  data: RenderData,
  frame: ExportFrame,
  layers: RenderLayers,
  markers: WorkComment[],
  modes: TravelMode[],
  selectionFilter?: ImageFilter,
): RenderJob {
  const drawing = data.mode === 'floorplan' ? data.plan : data.drawing;
  const comments = markers.map(
    /**
     * 表示オフの通知にも使う記号位置。
     * @param item コメント
     * @returns IDと位置
     */
    item => ({
      id: item.commentId,
      at:
        data.mode === 'world'
          ? worldCommentMarker({ ...data, info: drawing }, frame.scale, item)
          : position(item.position, drawing.division),
    }),
  );
  return { data: snapshot(data, frame.area), frame, layers, comments, modes, selectionFilter };
}

/**
 * 元画像以降の作品編集を検出する。
 * @param revision 今回の通番
 * @param source 元画像
 * @returns 応答に添える時点情報
 */
function timing(revision: number, source?: ImageRecord) {
  return {
    queriedAt: new Date().toISOString(),
    revision,
    ...(source && { sourceRenderedAt: source.queriedAt, changedSinceRender: source.revision !== revision }),
  };
}

export interface ImageContext {
  diagram: Diagram;
  revision: number;
  modes: TravelMode[];
  markers: WorkComment[];
  source?: ImageRecord;
}

/**
 * 元画像の表示条件で現在の図面を照会する。
 * @param data 最新図面
 * @param args 照会条件
 * @param signal 取消
 * @param context 参照情報
 * @returns 時刻付き凡例
 */
export async function readLegend(data: RenderData, args: LegendArgs, signal: AbortSignal, context: ImageContext) {
  const { source, modes, markers, revision } = context;
  if (!source) {
    throw new Error('renderIdを指定してください。');
  }
  const stamp = timing(revision, source);
  const job = makeJob(data, source.frame, source.layers, markers, modes, activeFilter(source.filterState));
  const worker = new Worker(new URL('./legend.worker.ts', import.meta.url), { type: 'module' });
  return {
    ...(await runQuery(worker, { job, args }, signal)),
    ...stamp,
    diagram: source.diagram,
    renderId: args.renderId,
  };
}

/**
 * 範囲を解決して現在の図面を描く。
 * @param cache 作品の履歴
 * @param data 図面
 * @param args 指定条件
 * @param signal 取消
 * @param center 場所中心
 * @param targetBounds 対象矩形
 * @param context 照会元
 * @returns 画像と条件
 */
export async function renderMap(
  cache: RenderCache,
  data: RenderData,
  args: RenderArgs,
  signal: AbortSignal,
  center: Cell | undefined,
  targetBounds: Bounds | null,
  context: ImageContext,
) {
  const drawing = data.mode === 'floorplan' ? data.plan : data.drawing;
  const { source } = context;
  if (args.resetOverrides && !source) {
    throw new Error('resetOverrides:trueはrenderIdを指定した再描画でのみ使用できます。');
  }
  const view = imageView(data.mode, drawing, args, center, source);
  const { frame, imageSize } = view;
  const { area } = frame;
  const targetClipped =
    targetBounds !== null &&
    (targetBounds.x < area.x ||
      targetBounds.y < area.y ||
      targetBounds.x + targetBounds.width > area.x + area.width ||
      targetBounds.y + targetBounds.height > area.y + area.height);
  const filterState = imageFilter(args, data.mode, source?.filterState);
  const selectionFilter = activeFilter(filterState);
  // 初回の明示指定も解除できるよう、取得時の補助表示を含む既定値を全世代に引き継ぐ。
  const baseLayers = source?.baseLayers ?? renderLayers({ viewport: args.viewport }, data);
  const inherited = args.resetOverrides ? baseLayers : source?.layers;
  const layers = renderLayers({ ...inherited, ...args }, data);
  const stamp = timing(context.revision, source);
  const job = makeJob(data, frame, layers, context.markers, context.modes, selectionFilter);
  const record: ImageRecord = {
    frame,
    imageSize,
    center: view.center,
    cropSize: view.cropSize,
    baseLayers,
    layers,
    filterState,
    diagram: context.diagram,
    revision: stamp.revision,
    queriedAt: stamp.queriedAt,
  };
  const image = await cache.render(job, record, signal);
  return {
    ...image,
    ...stamp,
    imageSize,
    layers,
    ...(selectionFilter && { selectionFilter }),
    gridDivision: layers.includeGrid ? visibleGridDivision(frame.scale, drawing.division) : 0,
    area,
    zoomPercent: effectiveZoomPercent(data.mode, frame.scale),
    pixelsPerCell: frame.scale,
    metersPerPixel: drawing.cellMeters / frame.scale,
    width: frame.width,
    height: frame.height,
    center: view.center,
    ...(center && { targetClipped, id: args.id, commentId: args.commentId }),
  };
}
