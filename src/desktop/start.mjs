import { spawn } from 'node:child_process';
import electron from 'electron';

const environment = { ...process.env };
delete environment.ELECTRON_RUN_AS_NODE;
const entry = process.argv[2] === 'converter' ? 'dist-format-conv/dist-desktop/converter/main.js' : '.';
const child = spawn(electron, [entry], { stdio: 'inherit', env: environment });
/** Electronの終了結果を返す。@param code 終了コード @returns なし */
function exited(code) { process.exit(code ?? 1); }
/** 起動失敗を通知する。@param error 起動エラー @returns なし */
function failed(error) { console.error(error.message); process.exit(1); }
child.on('exit', exited);
child.on('error', failed);
