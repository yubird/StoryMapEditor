import { openSettings } from './settings.ts';
import { Editor } from './editor.ts';
import { mountEditorShell } from './editor-shell.ts';
import '../assets/editor.css';
import '../assets/editor-colors.css';

mountEditorShell();
new Editor();

window.desktop?.onSettings?.(openSettings);
