import type { WorldDocument } from './model.ts';
import { WorldEditor } from './editor.ts';
import type { WorldState } from './editing.ts';
import type { WorkPackage } from '../persistence/work-package.ts';
import type { EditorCommand } from '../../models/commands.ts';
import type { PaletteEditor } from '../palette/editor.ts';

/** ワールド編集画面を開く。@param world 作成設定または復元済み状態 @param onClose 閉じた後の処理 @param source 作品の保存元 @param onRegion 地域編集へ移る処理 @param onGlobal ファイル操作 @param paletteEditor 共通パレット画面 @returns 編集画面 */
export function showWorld(world: WorldDocument | WorldState, onClose: () => void, source?: WorkPackage, onRegion?: (id: string, source: WorkPackage, name: string, verified: readonly string[]) => Promise<void>, onGlobal?: (action: EditorCommand) => void, paletteEditor?: PaletteEditor): WorldEditor { return new WorldEditor(world, onClose, source, onRegion, onGlobal, paletteEditor); }
