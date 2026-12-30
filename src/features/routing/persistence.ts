/**
 * @file 移動手段と通常ルートの保存項目を検証する。
 * @see [関連仕様](../../../docs/specs/L1/io.package-file.md)
 */
import { supportsRailRoutes, TILED_WORK_FORMAT, type PackageFormat } from '../persistence/package-format.ts';
import { matchesWorldPoint } from '../world/position.ts';
import { validateUserPresetCount } from '../../models/presets.ts';
import type { MapDrawing } from '../../models/map.ts';
import type { WorldState } from '../world/editing.ts';
import { syncRouteEntrances } from './station-entrances.ts';
import { routeIssue } from './geometry.ts';
import { isSpeedRatio, type LineRoute, type RoutePoint } from './network.ts';
import { isPresetSpeed, walking, type TravelMode } from './travel-mode.ts';
import { uuid } from '../persistence/map-values.ts';

/**
 * 配列やnullを除外し保存オブジェクトを得る。
 * @param value 保存項目
 * @returns オブジェクト
 */
export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('移動手段またはルートの保存項目が不正です。');
  }
  return value as Record<string, unknown>;
}

/**
 * 旧形式の地域を未展開のまま変換・再保存する前に新しい参照の混入を拒否する。
 * @param drawing 地域の描画データ
 * @returns なし
 */
export function checkLegacyRoutes(drawing: Record<string, unknown>): void {
  if ('railRoutes' in drawing) {
    throw new Error('この保存形式では軌道ルートを使用できません。');
  }
  if (Array.isArray(drawing.facilities)) {
    for (const facility of drawing.facilities) {
      for (const entrance of facility.entrances ?? []) {
        if (entrance.id !== undefined) {
          throw new Error('この保存形式では駅の出入り口IDを使用できません。');
        }
      }
    }
  }
  if (Array.isArray(drawing.routes)) {
    for (const route of drawing.routes) {
      for (const point of route.points ?? []) {
        if (point.stationEntrance !== undefined) {
          throw new Error('この保存形式ではルートに駅の出入り口を指定できません。');
        }
      }
    }
  }
}

/**
 * 作品の追加手段を検証しアプリの標準に続ける。
 * @param value 作品のプリセットファイル
 * @param format 元の作品形式
 * @returns 表示順の一覧
 */
export function readTravelPresets(value: unknown, format: PackageFormat = TILED_WORK_FORMAT): TravelMode[] {
  const { presets } = record(value);
  const ids = new Set<string>();
  if (!Array.isArray(presets)) {
    throw new Error('移動手段一覧が不正です。');
  }
  validateUserPresetCount(presets.length, '移動手段');
  const modes = [structuredClone(walking)];
  for (const raw of presets) {
    const { id, name, instant, speeds, railEligible } = record(raw);
    if (railEligible !== undefined && (!supportsRailRoutes(format) || typeof railEligible !== 'boolean')) {
      throw new Error('移動手段の軌道用設定が不正です。');
    }
    if (typeof id !== 'string' || !uuid.test(id) || ids.has(id)) {
      throw new Error('移動手段のIDが不正または重複しています。');
    }
    if (typeof name !== 'string' || !name || name.trim() !== name || name.length > 300 || /[\r\n]/.test(name)) {
      throw new Error('移動手段の名称が不正です。');
    }
    if (typeof instant !== 'boolean') {
      throw new Error('移動手段の移動時間の設定が不正です。');
    }
    if (!Array.isArray(speeds) || speeds.length !== 3) {
      throw new Error('移動手段の速度は3段階必要です。');
    }
    let previous = 0;
    for (const speed of speeds) {
      if (!isPresetSpeed(speed) || speed <= previous) {
        throw new Error('移動手段の速度または順序が不正です。');
      }
      previous = speed;
    }
    ids.add(id);
    modes.push({ id, name, instant, ...(railEligible === undefined ? {} : { railEligible }), speeds: [...speeds] });
  }
  return modes;
}

/**
 * アプリ内の標準を除いた移動手段だけを書き出す。
 * @param modes 表示順の手段
 * @returns 作品のプリセットファイル
 */
export function saveTravelPresets(modes: TravelMode[]) {
  if (modes[0]?.id !== walking.id) {
    throw new Error('標準の移動手段がありません。');
  }
  const saved = { presets: modes.slice(1) };
  readTravelPresets(saved);
  return saved;
}

/**
 * 確定ルートの形状と割り当て・共有頂点の参照を復元する。
 * @param value 保存配列
 * @param doc 対象図面
 * @param modes 作品の移動手段
 * @param world ワールドの場合の接続先
 * @param allowStations 地域で駅の横断と出入り口への接続を受理するか
 * @returns 検証済みルート
 */
export function readRoutes(
  value: unknown,
  doc: MapDrawing,
  modes: readonly TravelMode[],
  world?: Pick<WorldState, 'regions' | 'landmarks'>,
  allowStations = false,
): LineRoute[] {
  if (!Array.isArray(value)) {
    throw new Error('ルート一覧が不正です。');
  }
  const ids = new Set<string>();
  const available = new Map<string, TravelMode>();
  const routes: LineRoute[] = [];
  for (const mode of modes) {
    available.set(mode.id, mode);
  }
  for (const raw of value) {
    const { id, points, travelModeId, speedPercent } = record(raw);
    if (typeof id !== 'string' || !uuid.test(id) || ids.has(id)) {
      throw new Error('ルートのIDが不正または重複しています。');
    }
    const mode = typeof travelModeId === 'string' ? available.get(travelModeId) : undefined;
    if (!mode) {
      throw new Error('ルートの移動手段が見つかりません。');
    }
    if (mode.railEligible) {
      throw new Error('通常ルートに軌道用の移動手段は設定できません。');
    }
    if (!isSpeedRatio(speedPercent)) {
      throw new Error('ルートの速度比率が不正です。');
    }
    if (!Array.isArray(points) || points.length < 2) {
      throw new Error('ルートには始点と終点が必要です。');
    }
    ids.add(id);
    const vertices: RoutePoint[] = [];
    for (const item of points) {
      const { x, y, regionId, landmarkId, stationEntrance } = record(item);
      if (
        typeof x !== 'number' ||
        !Number.isFinite(x) ||
        x < 0 ||
        x >= doc.cols * doc.division ||
        typeof y !== 'number' ||
        !Number.isFinite(y) ||
        y < 0 ||
        y >= doc.rows * doc.division
      ) {
        throw new Error('ルートの頂点が図面の範囲外です。');
      }
      const point: RoutePoint = { x, y };
      if (stationEntrance !== undefined) {
        const { stationId, entranceId } = record(stationEntrance);
        if (
          world ||
          !allowStations ||
          typeof stationId !== 'string' ||
          !stationId ||
          typeof entranceId !== 'string' ||
          !uuid.test(entranceId)
        ) {
          throw new Error('ルートの駅の出入り口指定が不正です。');
        }
        point.stationEntrance = { stationId, entranceId };
      }
      if (regionId !== undefined || landmarkId !== undefined) {
        if (!world || (regionId !== undefined && landmarkId !== undefined)) {
          throw new Error('ルートの接続先が不正です。');
        }
        const target =
          regionId !== undefined
            ? world.regions.find(
                /**
                 * 地域の参照先を探す。
                 * @param r 地域
                 * @returns 一致するか
                 */
                r => r.id === regionId,
              )
            : world.landmarks.find(
                /**
                 * 目印の参照先を探す。
                 * @param l 目印
                 * @returns 一致するか
                 */
                l => l.id === landmarkId,
              );
        if (!target || !matchesWorldPoint(target.position, point)) {
          throw new Error('ルートの接続先と位置が一致しません。');
        }
        if (regionId !== undefined) {
          point.regionId = target.id;
        } else {
          point.landmarkId = target.id;
        }
      }
      vertices.push(point);
    }
    routes.push({ id, points: vertices, travelModeId: mode.id, speedPercent });
  }
  if (allowStations) {
    syncRouteEntrances(doc, routes, true);
  }
  const error = routeIssue(routes, doc, allowStations);
  if (error) {
    throw new Error(error);
  }
  return routes;
}
