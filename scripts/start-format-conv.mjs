import { spawn } from 'node:child_process';
import electron from 'electron';
const environment = { ...process.env }; delete environment.ELECTRON_RUN_AS_NODE;
const child = spawn(electron, ['dist-format-conv'], { stdio: 'inherit', env: environment });
/** Electronの終了結果を返す。@param code 終了コード @returns なし */
function exited(code) { process.exit(code ?? 1); }
/** 起動失敗を表示する。@param error エラー @returns なし */
function failed(error) { console.error(error.message); process.exit(1); }
child.on('exit', exited); child.on('error', failed);
