/// <reference types="vite/client" />
import type { EditorCommand, CommandState } from '../models/commands.ts';
declare global {
interface Window {
  desktop?: {
    openComments?(key: string): void;
    onCommentsOpen?(callback: () => void): void;
    saveFile(content: string, filename: string, format: 'smepkg' | 'png' | 'zip' | 'smepalette', project?: 'save' | 'save-as'): Promise<boolean>;
    setProjectFile(file: File | null): Promise<boolean>;
    setReadOnly(value: boolean): Promise<void>;
    chooseProjectFile(): Promise<{name:string;content:string;path:string}|null>;
    acceptProjectPath(path:string): Promise<void>;
    reloadProjectFile(): Promise<{ name: string; content: string } | { error: string }>;
    setCommandState(state: CommandState): void;
    onAction(callback: (action: EditorCommand) => void): void;
    onExternalOpen(callback: () => Promise<void>): void;
    takeExternalFile(): Promise<{name:string;content:string;path:string}|{error:string}>;
  };
}

}
