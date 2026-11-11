import type { Cell, GridPoint } from '../../models/map.ts';
/** 地域への遷移や間取りを持たないワールド上の目印。 */
export interface WorldLandmark { id: string; name: string; subtitle: string; paletteId: string; position: GridPoint }
/** 指定セルに置かれた目印を探す。@param landmarks 目印 @param at 基準セル座標 @param ignored 除外するID @returns 目印、なければundefined */
export function landmarkAt(landmarks: readonly WorldLandmark[], at: Cell, ignored?: string): WorldLandmark | undefined {
  return landmarks.find(/** 同じ基準セルの目印を探す。@param item 目印 @returns 一致するか */ item => item.id !== ignored && item.position.X === Math.floor(at.x) && item.position.Y === Math.floor(at.y));
}
