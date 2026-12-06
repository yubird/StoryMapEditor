import { MIN_MCP_PORT, MAX_MCP_PORT } from '../desktop/mcp-port.ts';
import { themedSwitch } from '../components/themed-switch.ts';
import { themedButton, themedCloseButton } from '../components/themed-button.ts';
import { WaInput, WaNumberInput, labelInput, numberStepperIcons } from '../components/themed-input.ts';

/** ネイティブメニューからアプリ共通の設定を開く。@param なし @returns 初期状態の反映完了 */
export async function openSettings(): Promise<void> {
  const request = window.desktop?.mcpSettings;
  if (!request || document.querySelector('#app-settings')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'app-settings';
  dialog.className = 'themed-editor-dialog';
  dialog.setAttribute('aria-label', '設定');
  const header = document.createElement('div');
  header.className = 'themed-dialog-header';
  const title = document.createElement('h2');
  title.textContent = '設定';
  header.append(title, themedCloseButton(dialog.close.bind(dialog)));
  const toggle = themedSwitch('MCP機能を有効化', false);
  const port = new WaNumberInput();
  port.label = 'ポート番号';
  port.min = MIN_MCP_PORT;
  port.max = MAX_MCP_PORT;
  port.step = 1;
  port.required = true;
  labelInput(port, port.label);
  numberStepperIcons(port);
  const update = themedButton('適用', apply.bind(null, 'port'));
  const portRow = document.createElement('div');
  portRow.className = 'dialog-field-row mcp-port';
  portRow.append(port, update);
  const endpoint = new WaInput();
  endpoint.label = 'ローカル接続先';
  labelInput(endpoint, endpoint.label);
  endpoint.readonly = true;
  const copy = themedButton('接続トークンをコピー', apply.bind(null, 'copy'));
  const status = document.createElement('p');
  status.className = 'dialog-note';
  status.setAttribute('role', 'status');
  dialog.append(header, toggle, portRow, endpoint, copy, status);
  document.body.append(dialog);
  dialog.addEventListener('close', dialog.remove.bind(dialog), {once:true});
  toggle.addEventListener('change', /** 変更を即時反映する。@param なし @returns なし */ () => { void apply(toggle.checked ? 'enable' : 'disable'); });
  portRow.hidden = endpoint.hidden = copy.hidden = true;
  dialog.showModal();
  await apply('read');

  /** 保存後の状態と操作結果を表示する。@param action 設定操作 @returns 完了 */
  async function apply(action: 'read' | 'enable' | 'disable' | 'copy' | 'port'): Promise<void> {
    const selected = Number(port.value);
    if (action === 'port' && !port.reportValidity()) return;
    toggle.disabled = port.disabled = update.disabled = copy.disabled = true;
    try {
      const state = await request!(action, action === 'port' ? selected : undefined);
      toggle.checked = state.enabled;
      toggle.disabled = state.locked;
      portRow.hidden = !state.enabled;
      port.disabled = update.disabled = state.locked;
      port.value = String(state.port);
      endpoint.hidden = !state.listening;
      copy.hidden = !state.listening && !state.secondary;
      copy.disabled = !state.listening;
      endpoint.value = state.endpoint;
      status.textContent = state.issue || (action === 'copy' ? '接続トークンをコピーしました。' : action === 'port' ? 'ポート番号を適用しました。' : '');
    } catch {
      status.textContent = '設定操作に失敗しました。設定を開き直してください。';
    }
  }
}
