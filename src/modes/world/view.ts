import type { ExtensionPanels } from '../../app/extension-panels.ts';
import type { WorldDocument } from '../../features/world/model.ts';
import { WorldEditor } from './editor.ts';
import type { WorldState } from '../../features/world/editing.ts';
import type { WorkPackage } from '../../features/persistence/work-package.ts';
import type { OpenWorkRegion } from '../../features/persistence/prepared-work.ts';
import type { EditorCommand } from '../../models/commands.ts';
import type { PaletteEditor } from '../../features/palette/editor.ts';

/** ワールド編集画面を開く。@param world 作成設定または復元済み状態 @param onClose 閉じた後の処理 @param withSaveProgress 共通の保存中表示 @param source 作品の保存元 @param onRegion 地域編集へ移る処理 @param onGlobal ファイル操作 @param paletteEditor 共通パレット画面 @param readOnly 閲覧専用か @param hasProjectFile 再読込可能なファイルパスがあるか @param panels 共通の拡張パネル @returns 編集画面 */
export function showWorld(world: WorldDocument | WorldState, onClose: () => void, withSaveProgress: (save: () => Promise<boolean>) => Promise<boolean>, source?: WorkPackage, onRegion?: OpenWorkRegion, onGlobal?: (action: EditorCommand) => void, paletteEditor?: PaletteEditor, readOnly = false, hasProjectFile = false, panels?: ExtensionPanels): WorldEditor { return new WorldEditor(world, onClose, withSaveProgress, source, onRegion, onGlobal, paletteEditor, readOnly, hasProjectFile, panels); }
