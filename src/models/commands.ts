/**
 * @file 画面とOSメニューで共有する操作と有効状態を定義する。
 * @see [アプリの画面とメニュー](../../docs/specs/L4/ui.application-menu.md)
 */
/** ツールバーのアイコン・ショートカットとメニューに対応する操作の定義。 */
export const COMMANDS = [
  { id: 'new', name: '新規作成', icon: 'file-plus', shortcut: '⌘N', accelerator: 'CmdOrCtrl+N' },
  { id: 'open', name: '作品を開く', icon: 'folder-open', shortcut: '⌘O', accelerator: 'CmdOrCtrl+O' },
  { id: 'save', name: '保存', icon: 'device-floppy', shortcut: '⌘S', accelerator: 'CmdOrCtrl+S' },
  { id: 'save-as', name: '名前を付けて保存', icon: 'device-floppy', shortcut: '⌘⇧S', accelerator: 'CmdOrCtrl+Shift+S' },
  { id: 'export', name: 'PNG出力', icon: 'photo', shortcut: '⌘⇧E', accelerator: 'CmdOrCtrl+Shift+E' },
  { id: 'undo', name: '戻す', icon: 'arrow-back-up', shortcut: '⌘Z', accelerator: 'CmdOrCtrl+Z' },
  { id: 'redo', name: 'やり直す', icon: 'arrow-forward-up', shortcut: '⌘⇧Z', accelerator: 'CmdOrCtrl+Shift+Z' },
] as const;
export const EDGE_COMMANDS = [
  { id: 'add-left', name: '左に列を追加' },
  { id: 'add-right', name: '右に列を追加' },
  { id: 'add-top', name: '上に行を追加' },
  { id: 'add-bottom', name: '下に行を追加' },
] as const;
export type EditorCommand =
  | (typeof COMMANDS)[number]['id']
  | (typeof EDGE_COMMANDS)[number]['id']
  | 'close-work'
  | 'adjacent-walls'
  | 'show-lights'
  | 'building-names'
  | 'palette'
  | 'rename'
  | 'select-all'
  | 'copy'
  | 'paste';
export type CommandState = {
  worldActive?: boolean;
  created: boolean;
  undo: boolean;
  redo: boolean;
  rename: boolean;
  selectAll: boolean;
  copy: boolean;
  paste: boolean;
  textEditing: boolean;
  cut: boolean;
  adjacentWalls?: boolean;
  floorplanActive?: boolean;
  showLights?: boolean;
  buildingNames?: boolean;
  buildingReview?: boolean;
  stopped?: boolean;
  busy: boolean;
};
