/// <reference types="vite/client" />
import type { EditorCommand, CommandState } from '../models/commands.ts';
declare global {
interface Window {
  desktop?: {
    workspace?: {
      create(): Promise<string>;
      read(id: string, key: string): Promise<{ generation: number; content: string } | null>;
      write(id: string, key: string, expected: number, content: string): Promise<number>;
      writePrepared(id: string, key: string, content: string, files: [string, Uint8Array<ArrayBuffer>][]): Promise<void>;
      readPrepared(id: string, key: string): Promise<{ content: string; files: [string, Uint8Array<ArrayBuffer>][] }>;
      discard(id: string, key: string): Promise<void>;
      release(id: string): Promise<void>;
    };
    chooseExportTarget?(filename: string): Promise<{ token: string; path: string } | null>;
    saveFile(content: string | Uint8Array, filename: string, format: 'smepkg' | 'png' | 'smepalette', project?: 'save' | 'save-as', exportToken?: string): Promise<boolean>;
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
