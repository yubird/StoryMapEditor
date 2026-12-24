/**
 * @file 編集画面から利用するデスクトップ機能とブラウザの型を宣言する。
 * @see [作品の保存と読み込み](../../docs/specs/L1/io.package-file.md)
 */
/// <reference types="vite/client" />
import type { EditorCommand, CommandState } from '../models/commands.ts';
import type { ExportContent } from '../features/export/content.ts';
declare global {
interface Window {
  filterPanel?: {
    listen(apply:(state: import('../features/selection-filter/model.ts').FilterState)=>void):void;
    change(off:string[], session:number):void;
  };
  desktop?: {
    onFilterChange?(apply:(off:string[], session:number)=>void):void;
    filterState?(state:import('../features/selection-filter/model.ts').FilterState | null):void;
    workspace?: {
      create(): Promise<string>;
      read(id: string, key: string): Promise<{ generation: number; content: string } | null>;
      write(id: string, key: string, expected: number, content: string): Promise<number>;
      writePrepared(id: string, key: string, content: string, files: [string, Uint8Array<ArrayBuffer>][]): Promise<void>;
      readPrepared(id: string, key: string): Promise<{ content: string; files: [string, Uint8Array<ArrayBuffer>][] }>;
      discard(id: string, key: string): Promise<void>;
      release(id: string): Promise<void>;
    };
    pngContent?(changes?: Partial<ExportContent>): Promise<Partial<ExportContent>>;
    chooseProjectTarget?(filename: string, mode: 'save' | 'save-as'): Promise<string | null>;
    chooseExportTarget?(filename: string): Promise<{ token: string; path: string } | null>;
    saveFile(content: string | Uint8Array, filename: string, format: 'smepkg' | 'png', project?: 'save' | 'save-as', targetToken?: string): Promise<boolean>;
    setProjectFile(file: File | null, digest?: Uint8Array): Promise<boolean>;
    chooseProjectFile(): Promise<{name:string;content:string|Uint8Array;path:string}|null>;
    acceptProjectPath(path:string, savedBeforeOpen:boolean): Promise<boolean>;
    setCommandState(state: CommandState): void;
    onAction(callback: (action: EditorCommand) => void): void;
    draftImages?: {
      (action:'list',ids?:string[]): Promise<{id:string;imagePath:string;lastUsedAt:string;available:boolean;stamp?:string}[]>;
      (action:'choose'): Promise<{id:string;stamp:string} | null>;
      (action:'thumbnail',id:string): Promise<string>;
      (action:'load',id:string): Promise<Uint8Array<ArrayBuffer>>;
      (action:'remove',ids:string[]): Promise<void>;
    };
    onDraftRemoved?(apply:(ids:string[])=>void):void;
    lightDefault?(enabled?: boolean): Promise<boolean>;
    onLightDefault?(apply: (enabled: boolean) => void): void;
    onSettings?(open: () => void): void;
    mcpSettings?(action: 'read' | 'enable' | 'disable' | 'reissue' | 'port', port?: number): Promise<{copied:boolean; port:number; enabled:boolean; listening:boolean; locked:boolean; secondary:boolean; issue:string; endpoint:string}>;
    onMcpContext?(callback: (name:string, args:import('../features/mcp/render.ts').RenderArgs & import('../features/mcp/region.ts').RegionArgs & import('../features/mcp/comments.worker.ts').CommentArgs & import('../features/mcp/render-cache.ts').LegendArgs, onCancel:(cancel:()=>void)=>void) => unknown): void;
    onExternalOpen(callback: () => Promise<void>): void;
    takeExternalFile(): Promise<{name:string;content:string|Uint8Array;path:string}|{error:string}>;
  };
}

}
