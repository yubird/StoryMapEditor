import { readWorldPosition, worldPoint, type WorldPosition } from './position.ts';
import type { Cell } from '../../models/map.ts';
import { readDirectionAppearance, type DirectionAppearance } from '../directions/appearance.ts';

/** ワールド上の地域への参照と配置位置。 */
export interface WorldRegion extends DirectionAppearance { id: string; position: WorldPosition; name?: string }

/** 指定した基準セルにある地域を探す。@param regions 地域ポイント @param at 基準セル @param ignored 除外する地域ID @returns 地域、なければundefined */
export function regionAt(regions: readonly WorldRegion[], at: Cell, ignored?: string): WorldRegion | undefined {
  return regions.find(/** 同一セルの地域を判定する。@param region 地域ポイント @returns 一致するか */ region => region.id !== ignored && region.position.X === Math.floor(at.x) && region.position.Y === Math.floor(at.y));
}

/** 描画された地域ポイントの円に当たる項目を前面から探す。@param regions 地域ポイント @param at 基準セル単位のポインタ位置 @param scale 基準セルの画素数 @returns 地域、なければundefined */
export function hitRegionPoint(regions: readonly WorldRegion[], at: Cell, scale: number): WorldRegion | undefined {
  for (let i = regions.length - 1; i >= 0; i--) {
    const region = regions[i], p = worldPoint(region.position);
    if (Math.hypot((at.x - p.x) * scale, (at.y - p.y) * scale) <= 8) return region;
  }
  return undefined;
}

/** 地域ポイントを空いている基準セルへ移動する。@param regions 地域ポイント @param id 移動する地域ID @param at 移動先 @param cols ワールド列数 @param rows ワールド行数 @returns 移動できたか */
export function moveRegion(regions: WorldRegion[], id: string, at: Cell, cols: number, rows: number): boolean {
  if (!Number.isInteger(at.x) || !Number.isInteger(at.y) || at.x < 0 || at.y < 0 || at.x >= cols || at.y >= rows || regionAt(regions, at, id)) return false;
  const region = regions.find(/** 移動対象を探す。@param item 地域 @returns 一致するか */ item => item.id === id);
  if (!region) return false;
  region.position = { ...region.position, X: at.x, Y: at.y }; return true;
}

/** 保存データの地域ポイントを検証する。@param value 読み込んだ地域ポイント @param cols ワールドの列数 @param rows ワールドの行数 @param legacy v12.0の入力か @returns 検証済みの地域ポイント */
export function parseWorldRegions(value: unknown, cols: number, rows: number, legacy = false): WorldRegion[] {
  if (!Array.isArray(value)) throw new Error('地域ポイントの一覧が不正です。');
  const ids = new Set<string>(), cells = new Set<string>(), result: WorldRegion[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('地域ポイントが不正です。');
    const entry = raw as Record<string, unknown>;
    if (typeof entry.regionId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(entry.regionId) || ids.has(entry.regionId.toLowerCase())) throw new Error('地域IDが不正または重複しています。');
    const p = readWorldPosition(entry.position, cols, rows, legacy, '地域ポイント');
    const cell = `${p.X},${p.Y}`;
    if (cells.has(cell)) throw new Error('同じセルに複数の地域があります。');
    ids.add(entry.regionId.toLowerCase()); cells.add(cell);
    result.push({ id: entry.regionId, position: p, ...readDirectionAppearance(entry) });
  }
  return result;
}
