import type { Cell, GridPoint } from '../../models/map.ts';

/** X,Y は所属セル。通常は中央、交点の場合はそのセルの左上を指す。 */
export type WorldPosition = GridPoint & { anchor?: 'center' | 'corner' };

/** 記号の描画・選択とルート接続に共通の基準セル座標を返す。@param position 地点の所属セルと位置指定 @returns 左上原点からの正確な座標 */
export function worldPoint(position: WorldPosition): Cell {
  const offset = position.anchor === 'corner' ? 0 : .5;
  return { x: position.X + offset, y: position.Y + offset };
}

/** 記号に接続できる頂点かを判定する。@param position 記号位置 @param at ルート頂点 @returns 両座標が一致するか */
export function matchesWorldPoint(position: WorldPosition, at: Cell): boolean {
  const p = worldPoint(position);
  return p.x === at.x && p.y === at.y;
}

/** ワールドの地点を保存形式に従って検証する。@param value 保存された位置 @param cols 列数 @param rows 行数 @param legacy v12.0の入力か @param subject エラーに表示する対象 @returns 編集用の位置 */
export function readWorldPosition(value: unknown, cols: number, rows: number, legacy: boolean, subject: string): WorldPosition {
  const error = subject + 'の座標が不正です。';
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(error);
  const { X, Y, SX, SY, anchor } = value as Record<string, unknown>;
  if (typeof X !== 'number' || !Number.isInteger(X) || X < 0 || X >= cols ||
      typeof Y !== 'number' || !Number.isInteger(Y) || Y < 0 || Y >= rows || SX !== 0 || SY !== 0 ||
      (legacy ? anchor !== undefined : anchor !== 'center' && anchor !== 'corner')) throw new Error(error);
  return anchor === 'corner' ? { X, Y, SX, SY, anchor } : { X, Y, SX, SY };
}
