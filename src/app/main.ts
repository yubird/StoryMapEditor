import { mountCommentList } from '../features/comments/list.ts';
import { Editor } from './editor.ts';
import { mountEditorShell } from './editor-shell.ts';
import './style.css';

mountEditorShell();
const commentsKey = new URLSearchParams(location.search).get('comments');
if (commentsKey) mountCommentList(commentsKey);
else new Editor();
