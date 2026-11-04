/// <reference types="vite/client" />
import type { EditorCommand, CommandState } from '../models/commands.ts';
declare global {
interface Window {
  desktop?: {
    saveFile(content: string, filename: string, format: 'smepkg' | 'png' | 'zip' | 'smepalette', project?: 'save' | 'save-as'): Promise<boolean>;
    setProjectFile(file: File | null): Promise<void>;
    setReadOnly(value: boolean): Promise<void>;
    chooseProjectFile(): Promise<{name:string;content:string;path:string}|null>;
    acceptProjectPath(path:string): Promise<void>;
    setCommandState(state: CommandState): void;
    onAction(callback: (action: EditorCommand) => void): void;
  };
}

}
