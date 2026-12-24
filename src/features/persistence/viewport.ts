import type { MapViewport } from '../../models/map.ts';

/**
 * 保存された地域の表示状態を検証する。未保存・不正な値は従来の初期表示へ戻す。
 * @param value 保存された表示状態
 * @returns 有効な表示状態、省略・不正ならundefined
 */
export function readMapViewport(value: unknown): MapViewport | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const { zoom, left, top } = value as Record<string, unknown>;
  if (typeof zoom !== 'number' || !Number.isFinite(zoom) || zoom < 0.002 || zoom > 3) {
    return undefined;
  }
  if (typeof left !== 'number' || !Number.isFinite(left) || left < 0 || left > Number.MAX_SAFE_INTEGER) {
    return undefined;
  }
  if (typeof top !== 'number' || !Number.isFinite(top) || top < 0 || top > Number.MAX_SAFE_INTEGER) {
    return undefined;
  }
  return { zoom, left, top };
}
