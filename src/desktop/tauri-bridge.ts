import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import type { CommandState, EditorCommand } from '../models/commands.ts';

const VALID_ACTIONS = new Set<string>([
  'close-work', 'new', 'open', 'open-readonly', 'reload', 'save', 'save-as',
  'export', 'undo', 'redo', 'adjacent-walls', 'building-names', 'palette',
  'rename', 'add-left', 'add-right', 'add-top', 'add-bottom', 'select-all',
  'copy', 'paste',
]);

function installTauriBridge(): void {
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) {
    return;
  }

  let droppedPath: string | null = null;
  void getCurrentWebview().onDragDropEvent((event) => {
    if (event.payload.type === 'drop' && event.payload.paths.length > 0) {
      droppedPath = event.payload.paths[0];
    } else if (event.payload.type === 'leave') {
      droppedPath = null;
    }
  });

  const workspace = {
    create(): Promise<string> {
      return invoke<string>('workspace_create');
    },
    read(id: string, key: string): Promise<{ generation: number; content: string } | null> {
      return invoke<{ generation: number; content: string } | null>('workspace_read', { id, key });
    },
    write(id: string, key: string, expected: number, content: string): Promise<number> {
      return invoke<number>('workspace_write', { id, key, expected, content });
    },
    discard(id: string, key: string): Promise<void> {
      return invoke<void>('workspace_discard', { id, key });
    },
    release(id: string): Promise<void> {
      return invoke<void>('workspace_release', { id });
    },
  };

  window.desktop = {
    workspace,
    openComments(key: string): void {
      void invoke('open_comments', { key });
    },
    onCommentsOpen(callback: () => void): void {
      void listen('comments-show', () => callback());
    },
    saveFile(
      content: string,
      filename: string,
      format: 'smepkg' | 'png' | 'zip' | 'smepalette',
      project?: 'save' | 'save-as',
    ): Promise<boolean> {
      return invoke<boolean>('save_file', { content, filename, format, project: project ?? null });
    },
    setProjectFile(file: File | null): Promise<boolean> {
      if (!file) {
        droppedPath = null;
        return invoke<boolean>('set_project_file', { path: null });
      }
      const resolved = droppedPath;
      droppedPath = null;
      return invoke<boolean>('set_project_file', { path: resolved });
    },
    setReadOnly(value: boolean): Promise<void> {
      return invoke<void>('set_read_only', { value });
    },
    chooseProjectFile(): Promise<{ name: string; content: string; path: string } | null> {
      return invoke<{ name: string; content: string; path: string } | null>('choose_project_file');
    },
    acceptProjectPath(path: string): Promise<void> {
      return invoke<void>('accept_project_path', { path });
    },
    reloadProjectFile(): Promise<{ name: string; content: string } | { error: string }> {
      return invoke<{ name: string; content: string } | { error: string }>('reload_project_file');
    },
    setCommandState(state: CommandState): void {
      void invoke('set_command_state', { cmdState: state });
    },
    onAction(callback: (action: EditorCommand) => void): void {
      void listen<string>('editor-action', (event) => {
        if (VALID_ACTIONS.has(event.payload)) {
          callback(event.payload as EditorCommand);
        }
      });
    },
    onExternalOpen(callback: () => Promise<void>): void {
      void listen('external-open', async () => {
        try {
          await callback();
        } finally {
          void invoke('external_open_finished');
        }
      });
      void invoke('external_editor_ready');
    },
    takeExternalFile(): Promise<{ name: string; content: string; path: string } | { error: string }> {
      return invoke<{ name: string; content: string; path: string } | { error: string }>('take_external_file');
    },
  };
}

installTauriBridge();
