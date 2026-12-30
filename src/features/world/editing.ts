/**
 * @file ワールドの編集状態と行列の拡張や地点の接続を扱う。
 * @see [ワールドと地域の操作](../../../docs/specs/L5/editor.world.md)
 */
import { matchesWorldPoint, worldPoint, type WorldPosition } from './position.ts';
import { shiftRoutes } from '../routing/geometry.ts';
import { type LineRoute, type RoutePoint } from '../routing/network.ts';
import { walking, type TravelMode } from '../routing/travel-mode.ts';
import type { Preset } from '../lights/model.ts';
import { extendDrawingGrid } from '../canvas/drawing-grid.ts';
import type { CommentData, ScenarioLayer } from '../comments/model.ts';
import type { CellKey, Edge, MapDrawing, MapViewport, Paint } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';
import { landmarkAt, type WorldLandmark } from './landmarks.ts';
import { regionAt, type WorldRegion } from './regions.ts';
import { defaultWorldPalette } from './palette.ts';
import type { PaletteColor } from '../palette/palette.ts';
import { WORLD_MAX, WORLD_STANDARD_MAX, type WorldDocument } from './model.ts';

export interface WorldState {
  draftImages?: import('../draft-images/model.ts').DraftImages;
  travelModes: TravelMode[];
  lightPresets?: Preset[];
  info: WorldDocument;
  drawing: MapDrawing;
  landmarks: WorldLandmark[];
  regions: WorldRegion[];
  palette: PaletteColor[];
  scenarioLayers: ScenarioLayer[];
  commentData: CommentData;
  viewport?: MapViewport;
}

/**
 * 新規配置またはドラッグの確定時に、他のワールド上の地点との間隔を調べる。
 * @param world 判定対象のワールド
 * @param candidate 新規配置の候補、または移動中の地点の実体
 * @returns 他の地点が1基準セル以内にあるか
 */
export function hasNearbyWorldPoint(world: WorldState, candidate: { position: WorldPosition }): boolean {
  const at = worldPoint(candidate.position);
  /**
   * 自分自身を除いて実座標を比較する。
   * @param other 比較する地点
   * @returns 近すぎるか
   */
  function nearby(other: { position: WorldPosition }): boolean {
    if (other === candidate) {
      return false;
    }
    const p = worldPoint(other.position);
    return Math.hypot(p.x - at.x, p.y - at.y) <= 1;
  }
  return (
    world.regions.some(nearby) ||
    world.landmarks.some(nearby) ||
    world.commentData.comments.some(
      /**
       * ワールドコメントだけを調べる。
       * @param item コメント
       * @returns 近すぎるか
       */
      item => item.commentTarget === 'world' && nearby(item),
    )
  );
}

/**
 * 設定から空のワールド編集モデルを作る。
 * @param info 作成設定
 * @returns 編集モデル
 */
export function worldState(info: WorldDocument): WorldState {
  return {
    travelModes: [structuredClone(walking)],
    info: { ...info },
    scenarioLayers: [],
    commentData: { scenarioItems: [], comments: [] },
    landmarks: [],
    regions: [],
    palette: defaultWorldPalette(),
    drawing: {
      name: info.name,
      cols: info.cols,
      rows: info.rows,
      north: info.north,
      cellMeters: info.cellKilometers * 1000,
      division: 1,
      paint: {},
      stairs: {},
      tracks: {},
      trackLines: [],
      routes: [],
      facilities: [],
      labels: [],
      directions: [],
    },
  };
}

/**
 * 操作対象のセル中央または交点で未接続の頂点を地域・目印に結ぶ。共有する全ルートを同時に更新し、編集前の点列を保持する。
 * @param world 接続先のあるワールド
 * @param routes 確定候補のルート一覧
 * @param targets 操作した頂点または移動する記号の位置
 * @returns なし
 */
export function connectWorldMarkers(world: WorldState, routes: LineRoute[], targets: readonly RoutePoint[]): void {
  const anchors = new Map<CellKey, Pick<RoutePoint, 'regionId' | 'landmarkId'>>();
  for (const p of targets) {
    if (
      !(Number.isInteger(p.x) && Number.isInteger(p.y)) &&
      !(Number.isInteger(p.x - 0.5) && Number.isInteger(p.y - 0.5))
    ) {
      continue;
    }
    const at = key(p.x, p.y);
    if (p.regionId || p.landmarkId) {
      anchors.set(at, p.regionId ? { regionId: p.regionId } : { landmarkId: p.landmarkId });
      continue;
    }
    const r = regionAt(world.regions, p);
    const l = landmarkAt(world.landmarks, p);
    const region = r && matchesWorldPoint(r.position, p) ? r : undefined;
    const landmark = l && matchesWorldPoint(l.position, p) ? l : undefined;
    if (region && !landmark) {
      anchors.set(at, { regionId: region.id });
    }
    if (landmark && !region) {
      anchors.set(at, { landmarkId: landmark.id });
    }
  }
  if (!anchors.size) {
    return;
  }
  for (const [index, line] of routes.entries()) {
    let points = line.points;
    for (const [i, p] of line.points.entries()) {
      if (p.regionId || p.landmarkId) {
        continue;
      }
      const anchor = anchors.get(key(p.x, p.y));
      if (!anchor) {
        continue;
      }
      if (points === line.points) {
        points = points.slice();
      }
      points[i] = { ...p, ...anchor };
    }
    if (points !== line.points) {
      routes[index] = { ...line, points };
    }
  }
}

/**
 * 拡張の上限と広域承認の要否を調べる。
 * @param state ワールド
 * @param edge 拡張辺
 * @param count 追加数
 * @returns 広域承認が必要ならtrue
 * @throws 追加数が不正な場合
 */
export function needsWideApproval(state: WorldState, edge: Edge, count: number): boolean {
  const size = state.info[edge === 'left' || edge === 'right' ? 'cols' : 'rows'] + count;
  if (!Number.isInteger(count) || count < 1 || size > WORLD_MAX) {
    throw new Error(`追加後の縦横は各${WORLD_MAX}セル以内にしてください。`);
  }
  return size > WORLD_STANDARD_MAX && !state.info.wideWorldApproved;
}

/**
 * 端に空白セルを追加し、既存の地形・名称を追従させる。
 * @param state ワールド
 * @param edge 追加辺
 * @param count 追加数
 * @param approved 今回の広域承認
 * @returns なし
 */
export function extendWorld(state: WorldState, edge: Edge, count: number, approved = false): void {
  if (needsWideApproval(state, edge, count) && !approved) {
    throw new Error('広域ワールドの承認が必要です。');
  }
  const horizontal = edge === 'left' || edge === 'right';
  const field = horizontal ? 'cols' : 'rows';
  const axis = horizontal ? 'x' : 'y';
  const pointAxis = horizontal ? 'X' : 'Y';
  if (edge === 'left' || edge === 'top') {
    const paint: Partial<Record<CellKey, Paint>> = {};
    for (const [at, material] of Object.entries(state.drawing.paint)) {
      const p = cell(at as CellKey);
      p[axis] += count;
      paint[key(p.x, p.y)] = material;
    }
    state.drawing.paint = paint;
    shiftRoutes(state.drawing, axis, 0, count);
    for (const comment of state.commentData.comments) {
      if (comment.commentTarget === 'world') {
        comment.position[pointAxis] += count;
      }
    }
    for (const landmark of state.landmarks) {
      landmark.position[pointAxis] += count;
    }
    for (const region of state.regions) {
      region.position[pointAxis] += count;
    }
    for (const label of state.drawing.labels) {
      label.cells = label.cells.map(
        /**
         * セルを追加した分だけ移す。
         * @param at セルキー
         * @returns 移動後
         */
        at => {
          const p = cell(at);
          p[axis] += count;
          return key(p.x, p.y);
        },
      );
      label.label[pointAxis] += count;
    }
  }
  extendDrawingGrid(state.drawing, edge, count);
  state.info[field] += count;
  state.drawing[field] = state.info[field];
  state.info.wideWorldApproved ||= approved;
}

/** 連続ブラシの通過セルは地域・間取りと同じ計算を使う。 */
export { brushLine as worldStroke } from '../brush/line.ts';
