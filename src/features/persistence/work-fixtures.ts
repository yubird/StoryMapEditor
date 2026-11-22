import { PackageZip } from './package-zip.ts';
import { parsePresets } from '../fixture-presets/persistence.ts';
import { parseFloorFixtures } from '../fixture-presets/floorplan.ts';
import type { PresetCollection } from '../fixture-presets/model.ts';
import type { PlanWall } from '../floorplan/model.ts';
import type { GridPoint } from '../../models/map.ts';
import { unpackFloor } from './package-schema.ts';
import { parseFloorplan } from '../floorplan/persistence.ts';
import { preparePalette } from '../palette/palette.ts';
import { requireWorkSubset } from './work-package.ts';
import { LEGACY_WINDOW_TOP_LIMIT_CM } from '../fixture-presets/model.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const decoder = new TextDecoder('utf-8', { fatal: true });

/** 作品内のJSONオブジェクトを取得する。@param value JSON値 @returns オブジェクト */
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('作品の建具データが不正です。');
  return value as Record<string, unknown>;
}

/** 作品内のJSONを読み込む。@param zip 保存元 @param path ファイル名 @returns JSON値 */
async function readJson(zip: PackageZip, path: string): Promise<unknown> {
  try { return JSON.parse(decoder.decode(await zip.read(path))); }
  catch (error) { throw new Error(`${path} を読み込めません: ${error instanceof Error ? error.message : '形式が不正です。'}`); }
}

/** 親壁の端点を検証する。@param value 座標 @param cols 列数 @param rows 行数 @returns 境界座標 */
function wallPoint(value: unknown, cols: number, rows: number): GridPoint {
  const point = object(value), { X, Y, SX, SY } = point;
  if (![X, Y, SX, SY].every(Number.isInteger) || (X as number) < 0 || (X as number) > cols || (Y as number) < 0 || (Y as number) > rows || (SX as number) < 0 || (SX as number) > 3 || (SY as number) < 0 || (SY as number) > 3 || (X as number) * 4 + (SX as number) > cols * 4 || (Y as number) * 4 + (SY as number) > rows * 4) throw new Error('壁の座標が不正です。');
  return { X: X as number, Y: Y as number, SX: SX as number, SY: SY as number };
}

/** 一階分の壁と建具を検証する。@param value 階の保存値 @param windowTopLimit 保存形式に応じた窓上端の上限 @returns なし */
function validateFloor(value: unknown, windowTopLimit?: number): void {
  const floor = object(value), { cols, rows, division } = floor;
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || (cols as number) < 4 || (cols as number) > 256 || (rows as number) < 4 || (rows as number) > 256 || division !== 4 || !Array.isArray(floor.walls) || floor.walls.length > 100000) throw new Error('間取りの寸法または壁が不正です。');
  const walls: PlanWall[] = [], ids = new Set<string>();
  for (const value of floor.walls) {
    const raw = object(value);
    if (typeof raw.id !== 'string' || !raw.id || raw.id.length > 300 || ids.has(raw.id) || (raw.kind !== 'wall' && raw.kind !== 'fence')) throw new Error('壁の種類またはIDが不正です。');
    const start = wallPoint(raw.start, cols as number, rows as number), end = wallPoint(raw.end, cols as number, rows as number);
    const ax = start.X * 4 + start.SX, ay = start.Y * 4 + start.SY, bx = end.X * 4 + end.SX, by = end.Y * 4 + end.SY;
    if ((ax !== bx && ay !== by) || (ax === bx && ay === by)) throw new Error('壁の方向または長さが不正です。');
    walls.push({ id: raw.id, kind: raw.kind, start, end }); ids.add(raw.id);
  }
  parseFloorFixtures(floor.fixtures, { cols: cols as number, rows: rows as number, division: 4, walls }, windowTopLimit);
}

/** 保存された間取りの全階で建具を検証する。@param value 間取りJSON @param windowTopLimit 保存形式に応じた窓上端の上限 @returns なし */
export function validateWorkFloorFixtures(value: unknown, windowTopLimit?: number): void {
  const floor = object(object(value).floorplan); validateFloor(floor, windowTopLimit);
  if (floor.basement !== undefined) validateFloor(floor.basement, windowTopLimit);
  if (floor.upperFloors !== undefined) { if (!Array.isArray(floor.upperFloors)) throw new Error('上層階が不正です。'); for (const upper of floor.upperFloors) validateFloor(upper, windowTopLimit); }
}

/** 建具を別途検証した後、既存の間取り全体検証に用いる一時データを作る。元データは変更しない。@param value 保存された全階 @returns 検証用データ */
function validationFloor(value: unknown): Record<string, unknown> {
  const floor = object(structuredClone(value));
  /** 各階の建具を、既存の位置・階層検証用の仮値に置き換える。@param current 階 @returns なし */
  function replaceFixtures(current: Record<string, unknown>): void {
    if (!Array.isArray(current.fixtures)) throw new Error('建具一覧が不正です。');
    current.fixtures = current.fixtures.map(/** 建具の位置と種類を検証用に残す。@param value 建具 @returns 既存検証用の建具 */ value => {
      const fixture = object(value), settings = fixture.kind;
      if (settings !== 'door' && settings !== 'window') throw new Error('建具の種類が不正です。');
      const geometry = { id: fixture.id, parentId: fixture.parentId, kind: settings, start: fixture.start, end: fixture.end };
      return settings === 'door'
        ? { ...geometry, materialId: 'wood-door', material: '木戸', transparency: 0 }
        : { ...geometry, materialId: 'lattice-window', material: '格子', transparency: .5, sillHeightCm: 80, openingHeightCm: 60, shutters: fixture.shutters };
    });
    if (current.basement !== undefined) replaceFixtures(object(current.basement));
    if (current.upperFloors !== undefined) { if (!Array.isArray(current.upperFloors)) throw new Error('上層階が不正です。'); for (const upper of current.upperFloors) replaceFixtures(object(upper)); }
  }
  replaceFixtures(floor); return unpackFloor(floor);
}

/** 作品のプリセットと全階の建具を検証する。作品全体の検証は別途必要。@param file 作品パッケージ @returns 共有プリセット */
export async function validateWorkFixtures(file: Blob): Promise<PresetCollection> {
  const zip = await PackageZip.open(file), manifest = object(await readJson(zip, 'manifest.json')), subset = requireWorkSubset(object(manifest.fileInfo).format);
  const windowTopLimit = subset === 0 ? LEGACY_WINDOW_TOP_LIMIT_CM : undefined;
  const presets = parsePresets(await readJson(zip, 'fixture-presets.json'), windowTopLimit);
  const palettes = object(await readJson(zip, 'palettes.json'));
  if (!Array.isArray(manifest.regions)) throw new Error('地域目録が不正です。');
  const regions = new Set<string>(), plans = new Set<string>();
  for (const item of manifest.regions) {
    const region = object(item), id = region.regionId;
    if (typeof id !== 'string' || !UUID.test(id) || regions.has(id) || !Array.isArray(region.floorplans)) throw new Error('地域目録が不正です。');
    regions.add(id);
    for (const planId of region.floorplans) {
      if (typeof planId !== 'string' || !UUID.test(planId) || plans.has(planId)) throw new Error('間取り目録が不正です。');
      plans.add(planId);
      const saved = object(await readJson(zip, `regions/${id}/floorplans/${planId}.json`));
      if (saved.id !== planId) throw new Error('間取りIDが一致しません。');
      const floor = object(saved.floorplan); validateWorkFloorFixtures(saved, windowTopLimit);
      const raw = validationFloor(floor);
      preparePalette({ palettes: { map: palettes.map, floorplan: palettes.floorplan }, facilities: [{ floorplan: raw }] }, 40);
      parseFloorplan(raw);
    }
  }
  return presets;
}
