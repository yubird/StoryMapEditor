import type { PlanObject } from './objects.ts';
import { normalizeObject } from './objects.ts';
import { point, position } from '../../utils/grid.ts';

/** 未リリース旧形式の絶対ラベルを相対ラベルへ移す。一時互換処理はこのファイルと読み込み側の呼び出しを削除すれば撤去できる。@param item 検証済みの旧設置物 @param division 分割数 @returns 新形式の設置物 */
export function migrateLegacyObject(item: PlanObject, division: number): PlanObject {
  const origin = position(item.origin, division), label = position(item.label, division);
  item.label = point(label.x - origin.x, label.y - origin.y, division); item.labelSpace = 'local'; normalizeObject(item, division); return item;
}
