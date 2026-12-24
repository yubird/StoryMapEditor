import { tileLayer } from '../../models/tile-layer.ts';
import { filteredOpacity } from '../selection-filter/model.ts';
import { drawingSurface, drawingContext, type CanvasSurface } from '../canvas/surface.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { retainImage, touchImage, forgetImage, releaseCanvasSurface } from '../canvas/image-budget.ts';
import { requestRaster } from '../canvas/raster.ts';
import type { Bounds, Cell, CellKey } from '../../models/map.ts';
import { bounds, cell, key, position } from '../../utils/grid.ts';
import { PAINTS } from '../../models/map.ts';
import { FLOOR_MATERIALS, type Floorplan, type PlanWall } from './model.ts';

interface Shape {
  area: Bounds;
  anchor: Cell;
  edges: number[][];
}
export interface WallGeometry {
  start: Cell;
  end: Cell;
  connectedStart: boolean;
  connectedEnd: boolean;
  junctionStart: boolean;
  junctionEnd: boolean;
}
interface Run {
  kind: string;
  x: number;
  y: number;
  width: number;
  color: string;
}
interface Tile {
  x: number;
  y: number;
  layers: Run[][];
}
interface Terrain {
  tiles: Map<CellKey, Tile>;
  division: number;
  site: Set<CellKey>;
  siteRef: CellKey[];
  paint: Floorplan['paint'];
  floors: Floorplan['floors'];
  dirty: Set<CellKey>;
}
interface Image {
  canvas: CanvasSurface | ImageBitmap;
  bytes: number;
  key: string;
  variants: Map<string, Image>;
}
const TILE_METERS = 16;
let shapes = new WeakMap<CellKey[], Shape>();
let wallsCache = new WeakMap<PlanWall[], { division: number; values: Map<PlanWall, WallGeometry> }>();
let terrains = new WeakMap<Floorplan, Terrain>();
let imageVariants = new WeakMap<Run[], Map<string, Image>>();
const images = new Set<Image>();
let pendingImages = new WeakMap<Run[], Map<string, object>>();

/**
 * 複雑な編集・履歴復元後に派生情報を無効化する。ブラシは通知済みの部分更新を使う。
 * @param brush ブラシ更新済みか
 * @returns なし
 */
export function invalidateFloorplanRendering(brush = false): void {
  if (brush) {
    return;
  }
  shapes = new WeakMap();
  wallsCache = new WeakMap();
  terrains = new WeakMap();
  imageVariants = new WeakMap();
  pendingImages = new WeakMap();
  for (const image of images) {
    forgetImage(image);
  }
  images.clear();
}

/**
 * ブラシ用の敷地所属を取得する。呼び出し元は直接変更しない。
 * @param plan 間取り
 * @returns 敷地のセル集合
 */
export function floorplanSite(plan: Floorplan): Set<CellKey> {
  const cached = terrains.get(plan);
  return cached?.division === plan.division && cached.siteRef === plan.site ? cached.site : terrain(plan).site;
}

/**
 * ブラシが実際に変えたセルのブロックだけ描画前に更新する。
 * @param plan 間取り
 * @param values 変更セル
 * @param site 編集後の敷地所属
 * @returns なし
 */
export function invalidateFloorplanBrush(plan: Floorplan, values: CellKey[], site: ReadonlySet<CellKey>): void {
  const cached = terrains.get(plan);
  if (!cached) {
    return;
  }
  const span = TILE_METERS * plan.division;
  for (const at of values) {
    const p = cell(at);
    cached.dirty.add(key(Math.floor(p.x / span), Math.floor(p.y / span)));
    if (site.has(at)) {
      cached.site.add(at);
    } else {
      cached.site.delete(at);
    }
  }
  cached.siteRef = plan.site;
}

/**
 * 下地ブロックの全倍率画像を解放する。
 * @param tile 変更されたブロック
 * @returns なし
 */
function discardTileImages(tile: Tile): void {
  for (const runs of tile.layers) {
    pendingImages.delete(runs);
    const variants = imageVariants.get(runs);
    if (!variants) {
      continue;
    }
    for (const image of variants.values()) {
      forgetImage(image);
    }
    variants.clear();
    imageVariants.delete(runs);
  }
}

/**
 * ブラシ変更ブロックだけを局所走査して横連続セルへまとめ直す。
 * @param plan 間取り
 * @param cached 索引
 * @param id ブロック座標
 * @returns なし
 */
function rebuildBrushTile(plan: Floorplan, cached: Terrain, id: CellKey): void {
  const p = cell(id);
  const span = TILE_METERS * plan.division;
  const previous = cached.tiles.get(id);
  if (previous) {
    discardTileImages(previous);
  }
  const tile: Tile = { x: p.x, y: p.y, layers: [[], [], []] };
  for (let layer = 0; layer < 3; layer++) {
    for (let y = p.y * span; y < Math.min((p.y + 1) * span, plan.rows * plan.division); y++) {
      let run: Run | undefined;
      for (let x = p.x * span; x < Math.min((p.x + 1) * span, plan.cols * plan.division); x++) {
        const at = key(x, y);
        const paint = plan.paint[at];
        const floor = plan.floors[at];
        const color =
          layer === 0
            ? undefined
            : layer === 1
              ? paint
                ? PAINTS[paint].color
                : undefined
              : floor
                ? floor === 'hole'
                  ? '#22252b'
                  : FLOOR_MATERIALS[floor].color
                : undefined;
        if (!color) {
          run = undefined;
          continue;
        }
        const kind = layer === 1 ? paint! : 'floor-' + floor;
        if (run && run.kind === kind) {
          run.width++;
        } else {
          run = { x, y, width: 1, color, kind };
          tile.layers[layer].push(run);
        }
      }
    }
  }
  if (tile.layers.some(hasRuns)) {
    cached.tiles.set(id, tile);
  } else {
    cached.tiles.delete(id);
  }
}
/**
 * ブロック層が空でないか調べる。
 * @param runs 横連続セル
 * @returns 内容があるか
 */
function hasRuns(runs: Run[]): boolean {
  return runs.length > 0;
}

/**
 * セル集合の輪郭・外接範囲・室名位置を一度だけ求める。
 * @param values セル集合
 * @returns 描画用形状
 */
export function planShape(values: CellKey[]): Shape {
  const cached = shapes.get(values);
  if (cached) {
    return cached;
  }
  const area = bounds(values);
  const points: Cell[] = [];
  const occupied = new Set(values);
  const edges: number[][] = [];
  let x = 0;
  let y = 0;
  for (const value of values) {
    const p = cell(value);
    points.push(p);
    x += p.x + 0.5;
    y += p.y + 0.5;
    if (!occupied.has(key(p.x - 1, p.y))) {
      edges.push([p.x, p.y, p.x, p.y + 1]);
    }
    if (!occupied.has(key(p.x + 1, p.y))) {
      edges.push([p.x + 1, p.y, p.x + 1, p.y + 1]);
    }
    if (!occupied.has(key(p.x, p.y - 1))) {
      edges.push([p.x, p.y, p.x + 1, p.y]);
    }
    if (!occupied.has(key(p.x, p.y + 1))) {
      edges.push([p.x, p.y + 1, p.x + 1, p.y + 1]);
    }
  }
  x /= values.length || 1;
  y /= values.length || 1;
  let anchor = points[0] ?? { x: 0, y: 0 };
  let distance = Infinity;
  for (const p of points) {
    const next = (p.x + 0.5 - x) ** 2 + (p.y + 0.5 - y) ** 2;
    if (next < distance) {
      anchor = p;
      distance = next;
    }
  }
  const result = { area, anchor, edges };
  shapes.set(values, result);
  return result;
}

/**
 * キャッシュした輪郭のうち画面に近い辺だけ描く。
 * @param ctx 描画先
 * @param values セル集合
 * @param step セル画素
 * @param ox 原点X
 * @param oy 原点Y
 * @param color 輪郭色
 * @returns なし
 */
export function drawPlanOutline(
  ctx: CanvasRenderingContext2D,
  values: CellKey[],
  step: number,
  ox: number,
  oy: number,
  color: string,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = CANVAS_METRICS.stroke.outlinePx;
  ctx.beginPath();
  const view = canvasView(ctx, step, ox, oy, 2);
  for (const [x, y, ex, ey] of planShape(values).edges) {
    if (intersects({ x, y, width: ex - x, height: ey - y }, view)) {
      ctx.moveTo(ox + x * step, oy + y * step);
      ctx.lineTo(ox + ex * step, oy + ey * step);
    }
  }
  ctx.stroke();
}

/**
 * Canvasの実変換から表示範囲を求める。PNGではdevicePixelRatioを仮定しない。
 * @param ctx 描画先
 * @param step セル画素
 * @param ox 原点X
 * @param oy 原点Y
 * @param pad 画素余白
 * @returns セル単位の範囲
 */
export function canvasView(ctx: CanvasRenderingContext2D, step: number, ox: number, oy: number, pad = 32): Bounds {
  const matrix = ctx.getTransform();
  const width = ctx.canvas.width / (Math.abs(matrix.a) || 1);
  const height = ctx.canvas.height / (Math.abs(matrix.d) || 1);
  return {
    x: (-ox - pad) / step,
    y: (-oy - pad) / step,
    width: (width + pad * 2) / step,
    height: (height + pad * 2) / step,
  };
}
/**
 * 二つの外接範囲が接するか調べる。
 * @param a 範囲
 * @param b 範囲
 * @returns 重なるか
 */
export function intersects(a: Bounds, b: Bounds): boolean {
  return a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
}

/**
 * 軸の同じ壁だけから端点の接続を求める。
 * @param walls 壁一覧
 * @param division 分割数
 * @returns 壁ごとの形状と端点情報
 */
export function planWallGeometry(walls: PlanWall[], division: number): Map<PlanWall, WallGeometry> {
  const cached = wallsCache.get(walls);
  if (cached?.division === division) {
    return cached.values;
  }
  const horizontal = new Map<number, PlanWall[]>();
  const vertical = new Map<number, PlanWall[]>();
  const values = new Map<PlanWall, WallGeometry>();
  for (const wall of walls) {
    const start = position(wall.start, division);
    const end = position(wall.end, division);
    const isHorizontal = start.y === end.y;
    const index = isHorizontal ? horizontal : vertical;
    const coordinate = isHorizontal ? start.y : start.x;
    const group = index.get(coordinate) ?? [];
    group.push(wall);
    index.set(coordinate, group);
    values.set(wall, {
      start,
      end,
      connectedStart: false,
      connectedEnd: false,
      junctionStart: false,
      junctionEnd: false,
    });
  }
  for (const wall of walls) {
    const geometry = values.get(wall)!;
    const isHorizontal = geometry.start.y === geometry.end.y;
    for (const [at, start] of [
      [geometry.start, true],
      [geometry.end, false],
    ] as const) {
      let connected = false;
      let junction = false;
      for (const other of [...(horizontal.get(at.y) ?? []), ...(vertical.get(at.x) ?? [])]) {
        if (other.id === wall.id) {
          continue;
        }
        const g = values.get(other)!;
        const h = g.start.y === g.end.y;
        if (g.start.x === g.end.x && g.start.y === g.end.y) {
          continue;
        }
        if (
          h
            ? at.x >= Math.min(g.start.x, g.end.x) && at.x <= Math.max(g.start.x, g.end.x)
            : at.y >= Math.min(g.start.y, g.end.y) && at.y <= Math.max(g.start.y, g.end.y)
        ) {
          connected = true;
          if (h !== isHorizontal) {
            junction = true;
          }
        }
      }
      if (start) {
        geometry.connectedStart = connected;
        geometry.junctionStart = junction;
      } else {
        geometry.connectedEnd = connected;
        geometry.junctionEnd = junction;
      }
    }
  }
  wallsCache.set(walls, { division, values });
  return values;
}

/**
 * 下地セルを16m四方へ所属させ、同色の横連続セルをまとめる。
 * @param plan 間取り
 * @returns 下地ブロック
 */
function terrain(plan: Floorplan): Terrain {
  const cached = terrains.get(plan);
  if (
    cached?.division === plan.division &&
    cached.siteRef === plan.site &&
    cached.paint === plan.paint &&
    cached.floors === plan.floors
  ) {
    for (const id of cached.dirty) {
      rebuildBrushTile(plan, cached, id);
    }
    cached.dirty.clear();
    return cached;
  }
  if (cached) {
    for (const tile of cached.tiles.values()) {
      discardTileImages(tile);
    }
  }
  const span = TILE_METERS * plan.division;
  const tiles = new Map<CellKey, Tile>();
  for (const layer of [1, 2]) {
    const rows = new Map<number, Array<{ x: number; color: string; kind: string }>>();
    const source = layer === 1 ? plan.paint : plan.floors;
    const numeric = tileLayer(source);
    /**
     * 行内でまとめられるように色と位置を登録する。
     * @param x 列
     * @param y 行
     * @param id 素材
     * @returns なし
     */
    function add(x: number, y: number, id: string): void {
      const row = rows.get(y) ?? [];
      const color =
        layer === 1
          ? PAINTS[id as keyof typeof PAINTS].color
          : id === 'hole'
            ? '#22252b'
            : FLOOR_MATERIALS[id as keyof typeof FLOOR_MATERIALS].color;
      row.push({ x, color, kind: layer === 1 ? id : 'floor-' + id });
      rows.set(y, row);
    }
    if (numeric) {
      numeric.visit(add);
    } else {
      for (const [key, id] of Object.entries(source)) {
        if (id) {
          const p = cell(key as CellKey);
          add(p.x, p.y, id);
        }
      }
    }
    for (const [y, row] of rows) {
      row.sort(compareX);
      let run: Run | undefined;
      for (const item of row) {
        const x = Math.floor(item.x / span);
        const ty = Math.floor(y / span);
        const id = key(x, ty);
        let tile = tiles.get(id);
        if (!tile) {
          tile = { x, y: ty, layers: [[], [], []] };
          tiles.set(id, tile);
        }
        const kind = item.kind;
        if (run && run.x + run.width === item.x && run.kind === kind && Math.floor(run.x / span) === x) {
          run.width++;
        } else {
          run = { x: item.x, y, width: 1, kind, color: item.color };
          tile.layers[layer].push(run);
        }
      }
    }
  }
  const result: Terrain = {
    tiles,
    division: plan.division,
    site: new Set(plan.site),
    siteRef: plan.site,
    paint: plan.paint,
    floors: plan.floors,
    dirty: new Set(),
  };
  terrains.set(plan, result);
  return result;
}
/**
 * セルを列順にする。
 * @param a セル
 * @param b セル
 * @returns 比較値
 */
function compareX(a: { x: number }, b: { x: number }): number {
  return a.x - b.x;
}

/**
 * 画面内の下地ブロックを描く。画像は共通の予算で再利用する。
 * @param ctx 描画先
 * @param plan 間取り
 * @param scale 1m画素
 * @param ox 原点X
 * @param oy 原点Y
 * @param filter 選択対象外の種類
 * @returns なし
 */
export function drawPlanTerrain(
  ctx: CanvasRenderingContext2D,
  plan: Floorplan,
  scale: number,
  ox: number,
  oy: number,
  filter?: ReadonlySet<string>,
): void {
  const masks = ['', '', ''];
  if (filter) {
    for (const id of [...filter].sort()) {
      if (id in PAINTS) {
        masks[1] += ',' + id;
      }
      if (id.startsWith('floor-')) {
        masks[2] += ',' + id;
      }
    }
  }
  const blocks = terrain(plan);
  const span = TILE_METERS * plan.division;
  const view = canvasView(ctx, scale / plan.division, ox, oy, 2);
  const ratio = Math.abs(ctx.getTransform().a) || 1;
  const left = Math.max(0, Math.floor(view.x / span));
  const top = Math.max(0, Math.floor(view.y / span));
  const right = Math.min(Math.ceil(plan.cols / TILE_METERS) - 1, Math.floor((view.x + view.width) / span));
  const bottom = Math.min(Math.ceil(plan.rows / TILE_METERS) - 1, Math.floor((view.y + view.height) / span));
  // レイヤー間の重なりをブロック境界でも保つため、各層を別々に描く。
  for (let layer = 0; layer < 3; layer++) {
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const tile = blocks.tiles.get(key(x, y));
        if (!tile?.layers[layer].length) {
          continue;
        }
        // 層ごとの画像を安定したキーで保持する。
        const source = tile.layers[layer];
        const imageKey = masks[layer] + `${scale.toPrecision(12)}:${ratio.toPrecision(12)}`;
        let variants = imageVariants.get(source);
        if (!variants) {
          variants = new Map();
          imageVariants.set(source, variants);
        }
        let image = variants.get(imageKey);
        const runs =
          !image && masks[layer]
            ? source.map(
                /**
                 * 元の連続セルを保持し、描画に使う色にだけアルファ値を付ける。
                 * @param run 横連続セル
                 * @returns 表示用のセル
                 */
                run =>
                  filter?.has(run.kind)
                    ? {
                        ...run,
                        color:
                          run.color +
                          Math.round(filteredOpacity * 255)
                            .toString(16)
                            .padStart(2, '0'),
                      }
                    : run,
              )
            : source;
        if (TILE_METERS * scale * ratio > 2048) {
          const step = scale / plan.division;
          for (const run of runs) {
            ctx.fillStyle = run.color;
            ctx.fillRect(
              ox + run.x * step,
              oy + run.y * step,
              run.width * step + CANVAS_METRICS.stroke.cellBleedPx,
              step + CANVAS_METRICS.stroke.cellBleedPx,
            );
          }
          continue;
        }
        if (!image) {
          const pixels = Math.ceil(TILE_METERS * scale * ratio + ratio);
          const step = scale / plan.division;
          let waiting = pendingImages.get(source);
          if (!waiting) {
            waiting = new Map();
            pendingImages.set(source, waiting);
          }
          if (!waiting.has(imageKey)) {
            const token = {};
            const target = variants;
            const pending = waiting;
            pending.set(imageKey, token);
            /**
             * 無効化前の画像は破棄し、現在のブロック画像だけを登録する。
             * @param bitmap 完成画像
             * @returns なし
             */
            function complete(bitmap?: ImageBitmap): void {
              if (pendingImages.get(source) !== pending || pending.get(imageKey) !== token) {
                bitmap?.close();
                return;
              }
              pending.delete(imageKey);
              if (!bitmap) {
                return;
              }
              if (imageVariants.get(source) !== target) {
                bitmap.close();
                return;
              }
              const generated: Image = { canvas: bitmap, bytes: pixels * pixels * 4, key: imageKey, variants: target };
              target.set(imageKey, generated);
              rememberImage(generated);
            }
            if (
              !requestRaster(
                ctx,
                token,
                { kind: 'runs', pixels, ratio, step, x: x * span, y: y * span, runs },
                complete,
              )
            ) {
              pending.delete(imageKey);
            }
          }
          if (waiting.has(imageKey)) {
            for (const run of runs) {
              ctx.fillStyle = run.color;
              ctx.fillRect(
                ox + run.x * step,
                oy + run.y * step,
                run.width * step + CANVAS_METRICS.stroke.cellBleedPx,
                step + CANVAS_METRICS.stroke.cellBleedPx,
              );
            }
            continue;
          }
          const canvas = drawingSurface();
          canvas.width = pixels;
          canvas.height = pixels;
          const tileContext = drawingContext(canvas);
          tileContext.setTransform(ratio, 0, 0, ratio, 0, 0);
          for (const run of runs) {
            tileContext.fillStyle = run.color;
            tileContext.fillRect(
              (run.x - x * span) * step,
              (run.y - y * span) * step,
              run.width * step + CANVAS_METRICS.stroke.cellBleedPx,
              step + CANVAS_METRICS.stroke.cellBleedPx,
            );
          }
          image = { canvas, bytes: pixels * pixels * 4, key: imageKey, variants };
          variants.set(imageKey, image);
          rememberImage(image);
        } else {
          touchImage(image);
        }
        ctx.drawImage(
          image.canvas,
          ox + x * TILE_METERS * scale,
          oy + y * TILE_METERS * scale,
          image.canvas.width / ratio,
          image.canvas.height / ratio,
        );
      }
    }
  }
}

/**
 * 間取りの画像も地域と共通の上限で保持する。
 * @param image 画像
 * @returns なし
 */
function rememberImage(image: Image): void {
  images.add(image);
  retainImage(image, image.bytes, dispose);
  /**
   * 所属と転送画像を解放する。
   * @param なし
   * @returns なし
   */
  function dispose(): void {
    images.delete(image);
    image.variants.delete(image.key);
    releaseCanvasSurface(image.canvas);
  }
}
