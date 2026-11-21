/// <reference types="vite/client" />
import type { EditorCommand, CommandState } from '../models/commands.ts';
declare global {
interface Window {
  desktop?: {
    workspace?: {
      create(): Promise<string>;
      read(id: string, key: string): Promise<{ generation: number; content: string } | null>;
      write(id: string, key: string, expected: number, content: string): Promise<number>;
      discard(id: string, key: string): Promise<void>;
      release(id: string): Promise<void>;
    };
    openComments?(key: string): void;
    onCommentsOpen?(callback: () => void): void;
    saveFile(content: string | Uint8Array, filename: string, format: 'smepkg' | 'png' | 'zip' | 'smepalette', project?: 'save' | 'save-as'): Promise<boolean>;
    setProjectFile(file: File | null): Promise<boolean>;
    setReadOnly(value: boolean): Promise<void>;
    chooseProjectFile(): Promise<{name:string;content:string|Uint8Array;path:string}|null>;
    acceptProjectPath(path:string): Promise<void>;
    reloadProjectFile(): Promise<{ name: string; content: string | Uint8Array } | { error: string }>;
    setCommandState(state: CommandState): void;
    onAction(callback: (action: EditorCommand) => void): void;
    onExternalOpen(callback: () => Promise<void>): void;
    takeExternalFile(): Promise<{name:string;content:string|Uint8Array;path:string}|{error:string}>;
  };
}

}
