/**
 * @file ワールド画面を作成し、地域への入場と全体操作の呼び出し先を接続する。
 * @see [ワールド](../../../docs/specs/L5/editor.world.md)
 */
import type { SaveProgress } from './work-storage.ts';
import type { ExtensionPanels } from '../../app/extension-panels.ts';
import type { WorldDocument } from '../../features/world/model.ts';
import { WorldEditor } from './editor.ts';
import type { WorldState } from '../../features/world/editing.ts';
import type { WorkPackage } from '../../features/persistence/work-package.ts';
import type { OpenWorkRegion } from '../../features/persistence/region-read.ts';
import type { EditorCommand } from '../../models/commands.ts';
import type { PaletteEditor } from '../../features/palette/editor.ts';

/**
 * ワールド編集画面を開く。
 * @param world 作成設定または復元済み状態
 * @param withSaveProgress 共通の保存中表示
 * @param source 作品の保存元
 * @param onRegion 地域編集へ移る処理
 * @param onGlobal ファイル操作
 * @param paletteEditor 共通パレット画面
 * @param panels 共通の拡張パネル
 * @param saved 読取元が保存済みの作品か
 * @returns 編集画面
 */
export function showWorld(
  world: WorldDocument | WorldState,
  withSaveProgress: SaveProgress,
  source?: WorkPackage,
  onRegion?: OpenWorkRegion,
  onGlobal?: (action: EditorCommand) => void,
  paletteEditor?: PaletteEditor,
  panels?: ExtensionPanels,
  saved = !!source,
): WorldEditor {
  return new WorldEditor(world, withSaveProgress, source, onRegion, onGlobal, paletteEditor, panels, saved);
}
