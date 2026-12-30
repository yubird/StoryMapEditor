import { position } from '../../utils/grid.ts';
import type { GridPoint } from '../../models/map.ts';
import type { TrackConnection, TrackSegment, TrackSurface } from './model.ts';
import { activeTrackConnection, trackSegmentValidator } from './geometry.ts';

/**
 * 線分と併用できない旧セル式線路を、空の辞書も含めて拒否する。
 * @param value 地域の基本情報・描画データ、間取りの各階、または編集用モデル
 * @returns なし
 */
export function rejectLegacyTracks(value: unknown): void {
  if (value && typeof value === 'object' && 'tracks' in value) {
    throw new Error('旧方式の線路データには対応していません。');
  }
}

/**
 * 線路のオブジェクト値を検証する。
 * @param value 入力
 * @returns オブジェクト
 */
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('線路データが不正です。');
  }
  return value as Record<string, unknown>;
}
/**
 * 線路IDを検証する。
 * @param value 入力
 * @returns ID
 */
function id(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 300) {
    throw new Error('線路IDが不正です。');
  }
  return value;
}
/**
 * セル中央を指定する端点座標を読む。
 * @param value 入力
 * @param surface 編集面
 * @returns 端点
 */
function endpoint(value: unknown, surface: TrackSurface): GridPoint {
  const p = object(value);
  if (Object.keys(p).length !== 4) {
    throw new Error('線路端点の項目が不正です。');
  }
  for (const k of ['X', 'Y', 'SX', 'SY']) {
    if (typeof p[k] !== 'number' || !Number.isInteger(p[k])) {
      throw new Error('線路端点は分割セル座標で指定してください。');
    }
  }
  const result = p as unknown as GridPoint;
  if (result.SX < 0 || result.SY < 0 || result.SX >= surface.division || result.SY >= surface.division) {
    throw new Error('線路端点の分割座標が不正です。');
  }
  const at = position(result, surface.division);
  if (at.x < 0 || at.y < 0 || at.x >= surface.cols * surface.division || at.y >= surface.rows * surface.division) {
    throw new Error('線路端点が描画範囲外です。');
  }
  return { X: result.X, Y: result.Y, SX: result.SX, SY: result.SY };
}
/**
 * 任意の端点接続を読む。
 * @param value 入力
 * @returns 接続情報
 */
function connection(value: unknown): TrackConnection | undefined {
  if (value === undefined) {
    return undefined;
  }
  const raw = object(value);
  if (Object.keys(raw).length === 1 && 'trackId' in raw) {
    return { trackId: id(raw.trackId) };
  }
  if (Object.keys(raw).length === 1 && 'stationId' in raw) {
    return { stationId: id(raw.stationId) };
  }
  if (Object.keys(raw).length === 1 && 'facilityId' in raw) {
    return { facilityId: id(raw.facilityId) };
  }
  throw new Error('線路の接続設定が不正です。');
}
/**
 * 保存された線分を構造検証する。配置物の復元後に接続検証を行う。
 * @param value 線路配列
 * @param surface 編集面
 * @returns 線路配列
 */
export function parseTrackLines(value: unknown, surface: TrackSurface): TrackSegment[] {
  if (!Array.isArray(value) || value.length > 100000) {
    throw new Error('線路線分の一覧が不正です。');
  }
  const result: TrackSegment[] = [];
  const ids = new Set<string>();
  for (const item of value) {
    const raw = object(item);
    if (
      Object.keys(raw).some(
        /**
         * 未定義の線路項目を拒否する。
         * @param key 項目
         * @returns 未定義か
         */
        key => !['id', 'start', 'end', 'startConnection', 'endConnection'].includes(key),
      )
    ) {
      throw new Error('線路の項目が不正です。');
    }
    const track: TrackSegment = {
      id: id(raw.id),
      start: endpoint(raw.start, surface),
      end: endpoint(raw.end, surface),
    };
    if (ids.has(track.id)) {
      throw new Error('線路IDが重複しています。');
    }
    ids.add(track.id);
    const start = connection(raw.startConnection);
    const end = connection(raw.endConnection);
    if (start) {
      track.startConnection = start;
    }
    if (end) {
      track.endConnection = end;
    }
    result.push(track);
  }
  return result;
}
/**
 * 線路の長さ・重なり・接続参照を検証する。
 * @param surface 復元済みの編集面
 * @returns なし
 */
export function validateTrackLines(surface: TrackSurface): void {
  if (!surface.trackLines?.length) {
    return;
  }
  const validateSegment = trackSegmentValidator(surface);
  for (const line of surface.trackLines ?? []) {
    for (const end of ['start', 'end'] as const) {
      if (line[end === 'start' ? 'startConnection' : 'endConnection'] && !activeTrackConnection(surface, line, end)) {
        throw new Error('線路の接続先が存在しないか、接続位置が不正です。');
      }
    }
    const issue = validateSegment(line);
    if (issue) {
      throw new Error(issue);
    }
  }
}
