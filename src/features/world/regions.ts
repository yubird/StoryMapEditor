import { readWorldPosition, worldPoint, type WorldPosition } from './position.ts';
import type { Cell } from '../../models/map.ts';
import { readDirectionAppearance, type DirectionAppearance } from '../directions/appearance.ts';

/** ワールド上の地域への参照と配置位置。 */
export interface WorldRegion extends DirectionAppearance {
  id: string;
  position: WorldPosition;
  name?: string;
}

/**
 * 指定した基準セルにある地域を探す。
 * @param regions 地域ポイント
 * @param at 基準セル
 * @param ignored 除外する地域ID
 * @returns 地域、なければundefined
 */
export function regionAt(regions: readonly WorldRegion[], at: Cell, ignored?: string): WorldRegion | undefined {
  return regions.find(
    /**
     * 同一セルの地域を判定する。
     * @param region 地域ポイント
     * @returns 一致するか
     */
    region => region.id !== ignored && region.position.X === Math.floor(at.x) && region.position.Y === Math.floor(at.y),
  );
}

/**
 * 描画された地域ポイントの円に当たる項目を前面から探す。
 * @param regions 地域ポイント
 * @param at 基準セル単位のポインタ位置
 * @param scale 基準セルの画素数
 * @returns 地域、なければundefined
 */
export function hitRegionPoint(regions: readonly WorldRegion[], at: Cell, scale: number): WorldRegion | undefined {
  for (let i = regions.length - 1; i >= 0; i--) {
    const region = regions[i];
    const p = worldPoint(region.position);
    if (Math.hypot((at.x - p.x) * scale, (at.y - p.y) * scale) <= 8) {
      return region;
    }
  }
  return undefined;
}

/**
 * 保存データの地域ポイントを検証する。
 * @param value 読み込んだ地域ポイント
 * @param cols ワールドの列数
 * @param rows ワールドの行数
 * @returns 検証済みの地域ポイント
 */
export function parseWorldRegions(value: unknown, cols: number, rows: number): WorldRegion[] {
  if (!Array.isArray(value)) {
    throw new Error('地域ポイントの一覧が不正です。');
  }
  const ids = new Set<string>();
  const cells = new Set<string>();
  const result: WorldRegion[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('地域ポイントが不正です。');
    }
    const entry = raw as Record<string, unknown>;
    if (
      typeof entry.regionId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(entry.regionId) ||
      ids.has(entry.regionId.toLowerCase())
    ) {
      throw new Error('地域IDが不正または重複しています。');
    }
    const p = readWorldPosition(entry.position, cols, rows, '地域ポイント');
    const cell = `${p.X},${p.Y}`;
    if (cells.has(cell)) {
      throw new Error('同じセルに複数の地域があります。');
    }
    ids.add(entry.regionId.toLowerCase());
    cells.add(cell);
    result.push({ id: entry.regionId, position: p, ...readDirectionAppearance(entry) });
  }
  return result;
}
