/**
 * @file 照会対象の図形と属性を抽出する。
 * @see [get_place](../../../docs/specs/L6/mcp/mcp.get-place.md)
 */
import { worldPoint } from '../world/position.ts';
import { addRailPlaces } from './rail-places.ts';
import { routeDetails, routePath } from './routes.ts';
import type { TravelMode } from '../routing/travel-mode.ts';
import type { MapDrawing } from '../../models/map.ts';
import { tunnelGeometry, type TunnelGeometry } from './tunnel-geometry.ts';
import { verticalLevels } from './vertical-context.ts';
import { buildingDetail, footprint, roomBuildings } from './floorplan-overview.ts';
import { floorNumber } from '../floorplan/floors.ts';
import { key } from '../../utils/grid.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { lightLocation } from './room-structure.ts';
import { FIXTURE_REFERENCE_NOTE, fixtureSummary, fixtureSpan } from './fixtures.ts';
import { runQuery } from './worker-query.ts';
import type { Bounds, Cell, CellKey, Edge, GridPoint, MapDocument } from '../../models/map.ts';
import type { Floorplan, PlanFixture, PlanWall } from '../floorplan/model.ts';
import type { WorldState } from '../world/editing.ts';
import type { ExportMode, CENTER_SIZES } from '../export/frame.ts';

type Named = { id: string; name: string };
export interface Diagram {
  workId: string;
  mode: ExportMode;
  regionId?: string;
  facilityId?: string;
  floorNumber?: number;
}
export interface PlaceArgs {
  diagram?: Diagram;
  viewport?: { diagram: Diagram; area: Bounds };
  area?: Bounds;
  id?: string;
  size?: keyof typeof CENTER_SIZES.world;
  query?: string;
  kind?: string;
  details?: boolean;
  offset?: number;
  limit?: number;
}
export interface Place extends Named {
  rectTrim?: { right: number; bottom: number };
  sourcePresetName?: string | null;
  path?: Cell[];
  tunnel?: TunnelGeometry;
  kind: string;
  subtitle?: string;
  cells?: CellKey[];
  origin?: GridPoint;
  point?: Cell;
  extent?: Bounds;
  properties?: Record<string, unknown>;
}
export interface PlaceData {
  levels?: ReturnType<typeof verticalLevels>;
  lights?: NonNullable<Floorplan['lights']>;
  places: Place[];
  division: number;
  cellMeters: number;
  north: Edge;
  walls: PlanWall[];
  fixtures: PlanFixture[];
}
export interface PlaceRequest {
  name: string;
  args: PlaceArgs;
  data: PlaceData;
}
type Shape = Named & { rectTrim?: Place['rectTrim']; subtitle?: string; cells: CellKey[]; origin?: GridPoint };

/**
 * 照会に必要な対象とセルだけを追加する。
 * @param places 転送する候補
 * @param items 編集中の登録項目
 * @param kind 既定種別
 * @param name 照会名
 * @param args 条件
 * @param roomBoundaries 隣室の境界判定が必要か
 * @returns なし
 */
function addShapes(
  places: Place[],
  items: (Shape & { kind?: string })[],
  kind: string,
  name: string,
  args: PlaceArgs,
  roomBoundaries = false,
): void {
  for (const item of items) {
    const itemKind = item.kind ?? kind;
    if (!roomBoundaries && item.id !== args.id && (name === 'get_place' || (args.kind && args.kind !== itemKind))) {
      continue;
    }
    places.push({
      id: item.id,
      name: item.name,
      subtitle: item.subtitle,
      kind: itemKind,
      ...(name !== 'find_places' && {
        cells: item.cells,
        origin: item.origin,
        ...(item.rectTrim && { rectTrim: item.rectTrim }),
      }),
    });
  }
}
/* ルートは固有名を持たないため、検索名には種類を表示する。 */
/**
 * 図面の確定ルートを照会対象に加える。
 * @param places 検索対象
 * @param doc 図面
 * @param modes 移動手段
 * @param name 照会名
 * @param args 照会条件
 * @param names 地域・目印名
 * @returns なし
 */
function addRoutes(
  places: Place[],
  doc: MapDrawing,
  modes: TravelMode[],
  name: string,
  args: PlaceArgs,
  names?: ReadonlyMap<string, string>,
): void {
  for (const line of doc.routes ?? []) {
    if (line.id !== args.id && (name === 'get_place' || (args.kind && args.kind !== 'route'))) {
      continue;
    }
    const place: Place = { id: line.id, kind: 'route', name: 'ルート' };
    if (name !== 'find_places') {
      place.path = routePath(line, doc.division);
    }
    if (name === 'get_place') {
      place.properties = routeDetails(line, doc, modes, names);
    }
    places.push(place);
  }
}
/**
 * 現在の地域または階から、問い合わせに必要なコレクションを読む。
 * @param doc 地域
 * @param plan 現在階
 * @param name 照会名
 * @param args 照会条件
 * @param root 間取りの1階
 * @param modes 作品の移動手段
 * @returns Workerに渡す対象
 */
export function diagramPlaces(
  doc: MapDocument,
  plan: Floorplan | null | undefined,
  name: string,
  args: PlaceArgs,
  root: Floorplan | undefined,
  modes: TravelMode[],
): PlaceData {
  const places: Place[] = [];
  addShapes(places, plan ? (plan.labels ?? []) : doc.labels, 'label', name, args);
  addShapes(places, plan ? plan.stations : doc.facilities, 'facility', name, args);
  const roomBoundaries =
    !!args.id &&
    !!plan?.rooms.some(
      /**
       * 部屋の構造が必要か調べる。
       * @param room 部屋
       * @returns 一致するか
       */
      room => room.id === args.id,
    );
  /**
   * 検索候補または照会の起点に必要か判定する。
   * @param id 対象ID
   * @param kind 種類
   * @returns 対象を転送するか
   */
  function needed(id: string, kind: string): boolean {
    return id === args.id || (name !== 'get_place' && (!args.kind || args.kind === kind));
  }
  if (plan) {
    addShapes(places, plan.rooms, 'room', name, args, roomBoundaries);
    if (root) {
      if (name !== 'find_places') {
        const owners = roomBuildings(root, floorNumber(plan));
        for (const room of places) {
          if (room.kind === 'room') {
            room.properties = { registeredBuilding: owners.get(room.id) ?? null };
          }
        }
      }
      for (const item of root.buildings ?? []) {
        if (!needed(item.id, 'building')) {
          continue;
        }
        const cells = name === 'find_places' ? undefined : footprint(root, plan, item);
        if (name === 'list_nearby' && !cells?.length && item.id !== args.id) {
          continue;
        }
        const properties =
          name === 'get_place' && args.diagram
            ? buildingDetail(root, item, args.diagram)
            : { needsReview: item.needsReview };
        places.push({ kind: 'building', id: item.id, name: item.name, subtitle: item.subtitle, cells, properties });
      }
    }
    addShapes(places, plan.objects, 'object', name, args);
    const walls = new Map(
      plan.walls.map(
        /**
         * 建具の親壁を索引化する。
         * @param wall 壁
         * @returns IDと壁
         */
        wall => [wall.id, wall],
      ),
    );
    for (const fixture of plan.fixtures) {
      if (!needed(fixture.id, fixture.kind)) {
        continue;
      }
      const wall = walls.get(fixture.parentId);
      if (!wall) {
        continue;
      }
      const identity = {
        kind: fixture.kind,
        id: fixture.id,
        name: fixture.kind === 'window' ? '窓' : '戸',
        sourcePresetName: fixture.sourcePresetName ?? null,
      };
      if (name === 'find_places') {
        places.push(identity);
        continue;
      }
      const { start, end } = fixtureSpan(fixture, wall, plan.division);
      const half = CANVAS_METRICS.wall.thicknessMeters / 2;
      const vertical = start.x === end.x;
      const extent = {
        x: Math.min(start.x, end.x) - (vertical ? half : 0),
        y: Math.min(start.y, end.y) - (vertical ? 0 : half),
        width: vertical ? half * 2 : Math.abs(start.x - end.x),
        height: vertical ? Math.abs(start.y - end.y) : half * 2,
      };
      const properties =
        name === 'get_place' && !args.details
          ? { start, end, widthMeters: Math.hypot(end.x - start.x, end.y - start.y) }
          : {
              ...fixtureSummary(fixture, start, end),
              ...(name === 'get_place' && { fixtureReferenceNote: FIXTURE_REFERENCE_NOTE }),
            };
      places.push({ ...identity, extent, properties });
    }
  }
  if (!plan) {
    addRoutes(places, doc, modes, name, args);
    addRailPlaces(places, doc, modes, name, args);
    for (const tunnel of doc.tunnels ?? []) {
      if (!needed(tunnel.id, 'tunnel')) {
        continue;
      }
      const place: Place = { kind: 'tunnel', id: tunnel.id, name: tunnel.name, subtitle: tunnel.subtitle };
      if (name !== 'find_places') {
        const shape = tunnelGeometry(tunnel, doc.division);
        place.tunnel = shape;
        if (name === 'get_place') {
          place.properties = {
            start: shape.start,
            end: shape.end,
            controls: shape.path?.slice(1, -1) ?? null,
            portalSize: tunnel.portalSize ?? '中',
          };
        }
      }
      places.push(place);
    }
  }
  const drawing = plan ?? doc;
  for (const light of drawing.lights ?? []) {
    if (!needed(light.id, 'light')) {
      continue;
    }
    places.push({
      kind: 'light',
      id: light.id,
      name: light.name,
      cells: [key(light.cell.x, light.cell.y)],
      properties: lightLocation(light, drawing.division, plan ?? undefined),
    });
  }
  const needsVertical =
    name === 'get_place' &&
    root &&
    places.some(
      /**
       * 部屋・光源の詳細照会だけに全階の床・壁を渡す。
       * @param item 候補
       * @returns 対象か
       */
      item => item.id === args.id && (item.kind === 'room' || item.kind === 'light'),
    );
  return {
    places,
    levels: needsVertical ? verticalLevels(root) : undefined,
    division: (plan ?? doc).division,
    cellMeters: (plan ?? doc).cellMeters,
    north: doc.north,
    lights: roomBoundaries && name === 'get_place' ? plan!.lights : undefined,
    walls: roomBoundaries ? plan!.walls : [],
    fixtures: roomBoundaries && name === 'get_place' ? plan!.fixtures : [],
  };
}
/**
 * ワールドのマーカーと名称範囲を取得する。
 * @param world 編集状態
 * @param names 地域の検証済み名前
 * @param name 照会名
 * @param args 照会条件
 * @returns 軽量な投影
 */
export function worldPlaces(
  world: WorldState,
  names: ReadonlyMap<string, { name: string } | null>,
  name: string,
  args: PlaceArgs,
): PlaceData {
  const places: Place[] = [];
  addShapes(places, world.drawing.labels, 'label', name, args);
  const objectNames = new Map<string, string>();
  if (name === 'get_place') {
    for (const item of [...world.regions, ...world.landmarks]) {
      const title = item.name || names.get(item.id)?.name;
      if (title) {
        objectNames.set(item.id, title);
      }
    }
  }
  addRoutes(places, world.drawing, world.travelModes, name, args, objectNames);
  for (const [kind, items] of [
    ['region', world.regions],
    ['landmark', world.landmarks],
  ] as const) {
    for (const item of items) {
      places.push({
        kind,
        id: item.id,
        name: item.name || names.get(item.id)?.name || '',
        subtitle: 'subtitle' in item ? String(item.subtitle) : undefined,
        point: worldPoint(item.position),
      });
    }
  }
  return {
    places,
    division: 1,
    cellMeters: world.info.cellKilometers * 1000,
    north: world.info.north,
    walls: [],
    fixtures: [],
  };
}
/**
 * 同一の編集セッション・図面・階であるか確認する。
 * @param a 参照
 * @param b 開いている図面
 * @returns 同一か
 */
export function sameDiagram(a: Diagram | undefined, b: Diagram): boolean {
  return (
    !!a &&
    a.workId === b.workId &&
    a.mode === b.mode &&
    a.regionId === b.regionId &&
    a.facilityId === b.facilityId &&
    a.floorNumber === b.floorNumber
  );
}
/**
 * 位置計算を要求単位のWorkerで行い期限内に解放する。
 * @param request 対象図面と引数
 * @param signal 要求の寿命
 * @returns 照会結果
 */
export async function readPlaces(request: PlaceRequest, signal: AbortSignal): Promise<Record<string, unknown>> {
  const worker = new Worker(new URL('./places.worker.ts', import.meta.url), { type: 'module' });
  return runQuery(worker, request, signal);
}
