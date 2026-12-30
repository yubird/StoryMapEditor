/**
 * @file 地域モデルと分割保存した各ファイルを相互に変換する。
 * @see [関連仕様](../../../docs/specs/L1/io.package-file.md)
 */
import { readLights, saveLight } from '../lights/persistence.ts';
import type { Light } from '../lights/model.ts';
import { PACKAGE_FORMAT, requirePackageFormat } from './package-format.ts';

/** パッケージ内の JSON ファイル群。間取りファイル名には生成した UUID を使用する。 */
export type PackageDocuments = Record<string, unknown>;

/**
 * 全階の保存用データから重複のない家具名一覧を作る。
 * @param value 全階を含む間取り
 * @returns 家具名
 */
export function savedFurnitureNames(value: unknown): string[] {
  const names = new Set<string>();
  visit(requirePackageObject(value));
  return [...names];
  /**
   * 一つの階とその子階を走査する。
   * @param floor 階のデータ
   * @returns なし
   */
  function visit(floor: Record<string, unknown>): void {
    if (!Array.isArray(floor.objects)) {
      throw new Error('間取りの設置物が不正です。');
    }
    for (const value of floor.objects) {
      const item = requirePackageObject(value);
      if (item.kind === 'furniture') {
        if (typeof item.name !== 'string' || !item.name.trim() || item.name.length > 300) {
          throw new Error('家具名が不正です。');
        }
        names.add(item.name);
      }
    }
    if (floor.basement) {
      visit(requirePackageObject(floor.basement));
    }
    if (Array.isArray(floor.upperFloors)) {
      for (const upper of floor.upperFloors) {
        visit(requirePackageObject(upper));
      }
    }
  }
}

/**
 * 値が JSON オブジェクトであることを確認する。
 * @param value 確認する値
 * @returns オブジェクト
 */
export function requirePackageObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('パッケージ内の JSON 形式が不正です。');
  }
  return value as Record<string, unknown>;
}

/**
 * 設置物の色参照を外観に移す。
 * @param plan 間取りの階
 * @returns 変換済みの階
 */
function packFloor(plan: Record<string, unknown>): Record<string, unknown> {
  const { tracks: _tracks, ...data } = plan;
  const result: Record<string, unknown> = { ...data, trackLines: plan.trackLines ?? [], floorId: floorId(plan.level) };
  if (!Array.isArray(plan.objects)) {
    throw new Error('間取りの設置物が不正です。');
  }
  result.objects = plan.objects.map(packObject);
  if (Array.isArray(plan.lights)) {
    result.lights = (plan.lights as Light[]).map(
      /**
       * 配置光源を保存する。
       * @param light 光源
       * @returns 保存値
       */
      light => saveLight(light, Number(plan.division)),
    );
  }
  if (plan.basement !== undefined) {
    result.basement = packFloor(requirePackageObject(plan.basement));
  }
  if (plan.upperFloors !== undefined) {
    if (!Array.isArray(plan.upperFloors)) {
      throw new Error('上層階が不正です。');
    }
    result.upperFloors = plan.upperFloors.map(packFloorValue);
  }
  return result;
}
/**
 * 階名を階番号へ変換する。
 * @param value 階名
 * @returns 地下1階は0、地上階は階番号
 */
function floorId(value: unknown): number {
  if (value === '地下1階') {
    return 0;
  }
  if (typeof value !== 'string' || !/^[1-9]\d*階$/.test(value)) {
    throw new Error('間取りの階名が不正です。');
  }
  const number = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(number)) {
    throw new Error('間取りの階番号が不正です。');
  }
  return number;
}
/**
 * 配列内の階を変換する。
 * @param value 階
 * @returns 保存用の階
 */
function packFloorValue(value: unknown): Record<string, unknown> {
  return packFloor(requirePackageObject(value));
}
/**
 * 設置物を外観付きの形式に変換する。
 * @param value 設置物
 * @returns 保存用設置物
 */
function packObject(value: unknown): Record<string, unknown> {
  const item = requirePackageObject(value);
  const { paletteId, ...rest } = item;
  if (typeof paletteId !== 'string') {
    throw new Error('設置物のパレット参照がありません。');
  }
  return { ...rest, appearance: { type: 'cellShape', paletteId } };
}

/**
 * 編集モデルの保存用 JSON を地域・パレット・間取りのファイルへ分割する。
 * @param raw 正規化済み文書
 * @param savedTimestamp 保存日時
 * @param existingIds 施設 ID ごとの既存間取り ID
 * @returns パッケージ内ファイル
 */
export function splitPackage(
  raw: Record<string, unknown>,
  savedTimestamp: string,
  existingIds: ReadonlyMap<string, string> = new Map(),
): PackageDocuments {
  const {
    palettes,
    name,
    cols,
    rows,
    cellMeters,
    division,
    north,
    viewport,
    paint,
    stairs,
    tracks,
    trackLines,
    routes,
    railRoutes,
    facilities,
    labels,
    directions,
    objectNames,
    tunnels,
    lights,
    ...extra
  } = raw;
  if (Object.keys(extra).length || !Array.isArray(facilities)) {
    throw new Error('保存用の文書形式が不正です。');
  }
  const files: PackageDocuments = {};
  const entries: string[] = [];
  const regionFacilities: Record<string, unknown>[] = [];
  const furnitureNames: Record<string, string[]> = {};
  for (const value of facilities) {
    const facility = requirePackageObject(value);
    const { floorplan, floorplanId, floorplanFurnitureNames, ...rest } = facility;
    if (floorplan === undefined && floorplanId === undefined) {
      regionFacilities.push(rest);
      continue;
    }
    if (typeof facility.id !== 'string' || !facility.id) {
      throw new Error('施設 ID が不正です。');
    }
    const id = floorplanId ?? existingIds.get(facility.id) ?? crypto.randomUUID();
    if (typeof id !== 'string') {
      throw new Error('間取り ID が不正です。');
    }
    const path = `floorplans/${id}.json`;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id) || entries.includes(id)) {
      throw new Error('間取り ID が不正または重複しています。');
    }
    entries.push(id);
    regionFacilities.push({ ...rest, floorplanId: id });
    furnitureNames[id] =
      floorplan !== undefined
        ? savedFurnitureNames(floorplan)
        : Array.isArray(floorplanFurnitureNames)
          ? floorplanFurnitureNames
          : [];
    if (floorplan !== undefined) {
      files[path] = { id, facilityId: facility.id, floorplan: packFloor(requirePackageObject(floorplan)) };
    }
  }
  files['manifest.json'] = {
    fileInfo: { format: { ...PACKAGE_FORMAT }, savedTimestamp },
    region: 'region.json',
    palettes: 'palettes.json',
    floorplans: entries,
    furnitureNames,
  };
  files['region.json'] = {
    mapInfo: { name, cols, rows, cellMeters, division, north },
    ...(viewport === undefined ? {} : { viewport }),
    objectNames,
    drawingData: {
      ...(Array.isArray(lights) && lights.length
        ? {
            lights: (lights as Light[]).map(
              /**
               * 配置光源を保存する。
               * @param light 光源
               * @returns 保存値
               */
              light => saveLight(light, Number(division)),
            ),
          }
        : {}),
      paint,
      stairs,
      ...(routes === undefined ? {} : { routes }),
      ...(railRoutes === undefined ? {} : { railRoutes }),
      trackLines: trackLines ?? [],
      facilities: regionFacilities,
      labels,
      directions,
      ...(tunnels === undefined ? {} : { tunnels }),
    },
  };
  files['palettes.json'] = palettes;
  return files;
}

/**
 * 外観を既存の設置物形式へ戻す。
 * @param value 保存用設置物
 * @returns 内部モデル用の設置物
 */
function unpackObject(value: unknown): Record<string, unknown> {
  const item = requirePackageObject(value);
  const { appearance, ...rest } = item;
  const visual = requirePackageObject(appearance);
  if (visual.type !== 'cellShape' || typeof visual.paletteId !== 'string' || Object.keys(visual).length !== 2) {
    throw new Error('未対応の設置物の外観です。');
  }
  return { ...rest, paletteId: visual.paletteId };
}
/**
 * 間取りの外観を内部モデル形式に戻す。
 * @param value 保存用の階
 * @returns 内部モデル用の階
 */
export function unpackFloor(value: unknown): Record<string, unknown> {
  const plan = requirePackageObject(value);
  const { floorId: savedFloorId, ...result } = plan;
  if ('tracks' in plan) {
    throw new Error('旧方式の線路データには対応していません。');
  }
  result.tracks = {};
  if (plan.lights !== undefined) {
    result.lights = readLights(plan.lights, plan);
  }
  if (savedFloorId !== floorId(plan.level)) {
    throw new Error('間取りの階 ID が一致しません。');
  }
  if (!Array.isArray(plan.objects)) {
    throw new Error('間取りの設置物が不正です。');
  }
  result.objects = plan.objects.map(unpackObject);
  if (plan.basement !== undefined) {
    result.basement = unpackFloor(plan.basement);
  }
  if (plan.upperFloors !== undefined) {
    if (!Array.isArray(plan.upperFloors)) {
      throw new Error('上層階が不正です。');
    }
    result.upperFloors = plan.upperFloors.map(unpackFloor);
  }
  return result;
}

/**
 * パッケージの全 JSON を検証して編集用モデルへ戻す。
 * @param files パッケージ内ファイル
 * @returns 検証前の内部文書
 */
export function joinPackage(files: PackageDocuments): Record<string, unknown> {
  const manifest = requirePackageObject(files['manifest.json']);
  const info = requirePackageObject(manifest.fileInfo);
  const format = requirePackageObject(info.format);
  requirePackageFormat(format);
  requirePackageObject(manifest.furnitureNames);
  if (
    manifest.region !== 'region.json' ||
    manifest.palettes !== 'palettes.json' ||
    !Array.isArray(manifest.floorplans)
  ) {
    throw new Error('対応していないパッケージ形式です。');
  }
  const region = requirePackageObject(files['region.json']);
  const map = requirePackageObject(region.mapInfo);
  const drawing = requirePackageObject(region.drawingData);
  if ('tracks' in drawing) {
    throw new Error('旧方式の線路データには対応していません。');
  }
  if (!Array.isArray(drawing.facilities)) {
    throw new Error('施設一覧が不正です。');
  }
  const plans = new Map<string, { facilityId: string; floorplan: Record<string, unknown> }>();
  const paths = new Set<string>();
  for (const value of manifest.floorplans) {
    if (
      typeof value !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value) ||
      plans.has(value)
    ) {
      throw new Error('間取りの参照が不正です。');
    }
    const path = `floorplans/${value}.json`;
    const saved = requirePackageObject(files[path]);
    if (saved.id !== value || typeof saved.facilityId !== 'string' || !saved.facilityId) {
      throw new Error('間取り ID が一致しません。');
    }
    plans.set(value, { facilityId: saved.facilityId, floorplan: unpackFloor(saved.floorplan) });
    paths.add(path);
  }
  const facilities: Record<string, unknown>[] = [];
  for (const value of drawing.facilities) {
    const facility = requirePackageObject(value);
    const { floorplanId, ...rest } = facility;
    if (floorplanId !== undefined) {
      if (
        typeof floorplanId !== 'string' ||
        !plans.has(floorplanId) ||
        plans.get(floorplanId)!.facilityId !== facility.id
      ) {
        throw new Error('施設の間取り参照が不正です。');
      }
      rest.floorplan = plans.get(floorplanId)!.floorplan;
      plans.delete(floorplanId);
    }
    facilities.push(rest);
  }
  if (plans.size || Object.keys(files).some(unknownPath)) {
    throw new Error('参照されないファイルがあります。');
  }
  /**
   * 定義外のパスを拒否する。
   * @param path パッケージ内パス
   * @returns 未知のパスか
   */
  function unknownPath(path: string): boolean {
    return !['manifest.json', 'region.json', 'palettes.json'].includes(path) && !paths.has(path);
  }
  return {
    ...map,
    ...(region.viewport === undefined ? {} : { viewport: region.viewport }),
    palettes: files['palettes.json'],
    objectNames: region.objectNames,
    ...drawing,
    ...(drawing.lights === undefined ? {} : { lights: readLights(drawing.lights, map) }),
    tracks: {},
    facilities,
  };
}
