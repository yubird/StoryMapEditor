/// <reference types="vite/client" />
interface Window {
  desktop?: {
    saveFile(content: string, filename: string, format: 'json' | 'png'): Promise<boolean>;
    onAction(callback: (action: 'undo' | 'redo') => void): void;
  };
}
