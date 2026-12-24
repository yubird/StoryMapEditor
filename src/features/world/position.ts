import type { Cell, GridPoint } from '../../models/map.ts';

/** X,Y は所属セル。通常は中央、交点の場合はそのセルの左上を指す。 */
export type WorldPosition = GridPoint & { anchor?: 'center' | 'corner' };

/**
 * 記号の描画・選択とルート接続に共通の基準セル座標を返す。
 * @param position 地点の所属セルと位置指定
 * @returns 左上原点からの正確な座標
 */
export function worldPoint(position: WorldPosition): Cell {
  const offset = position.anchor === 'corner' ? 0 : 0.5;
  return { x: position.X + offset, y: position.Y + offset };
}

/**
 * 記号に接続できる頂点かを判定する。
 * @param position 記号位置
 * @param at ルート頂点
 * @returns 両座標が一致するか
 */
export function matchesWorldPoint(position: WorldPosition, at: Cell): boolean {
  const p = worldPoint(position);
  return p.x === at.x && p.y === at.y;
}

/**
 * ドラッグした地点を最寄りのセル中央または格子交点に揃える。同距離なら中央を優先する。
 * 右端・下端の外周には交点を所属させるセルがないため、候補から外す。
 * @param at つかんだ位置のずれを補正した基準セル座標
 * @param cols ワールドの列数
 * @param rows ワールドの行数
 * @returns スナップ後の位置。範囲外ならnull
 */
export function snapWorldPosition(at: Cell, cols: number, rows: number): WorldPosition | null {
  if (at.x < 0 || at.y < 0 || at.x >= cols || at.y >= rows) {
    return null;
  }
  const X = Math.floor(at.x);
  const Y = Math.floor(at.y);
  const x = Math.round(at.x);
  const y = Math.round(at.y);
  if (x < cols && y < rows && Math.hypot(at.x - x, at.y - y) < Math.hypot(at.x - X - 0.5, at.y - Y - 0.5)) {
    return { X: x, Y: y, SX: 0, SY: 0, anchor: 'corner' };
  }
  return { X, Y, SX: 0, SY: 0 };
}

/**
 * ワールドの地点を保存形式に従って検証する。
 * @param value 保存された位置
 * @param cols 列数
 * @param rows 行数
 * @param subject エラーに表示する対象
 * @returns 編集用の位置
 */
export function readWorldPosition(value: unknown, cols: number, rows: number, subject: string): WorldPosition {
  const error = subject + 'の座標が不正です。';
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(error);
  }
  const { X, Y, SX, SY, anchor } = value as Record<string, unknown>;
  if (
    typeof X !== 'number' ||
    !Number.isInteger(X) ||
    X < 0 ||
    X >= cols ||
    typeof Y !== 'number' ||
    !Number.isInteger(Y) ||
    Y < 0 ||
    Y >= rows ||
    SX !== 0 ||
    SY !== 0 ||
    (anchor !== 'center' && anchor !== 'corner')
  ) {
    throw new Error(error);
  }
  return anchor === 'corner' ? { X, Y, SX, SY, anchor } : { X, Y, SX, SY };
}
