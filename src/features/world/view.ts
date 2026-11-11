import type { WorldDocument } from './model.ts';
import { WorldEditor } from './editor.ts';

/** ワールド編集画面を開く。@param world 作成設定 @param onClose 閉じた後の処理 @returns 編集画面 */
export function showWorld(world: WorldDocument, onClose: () => void): WorldEditor { return new WorldEditor(world, onClose); }
