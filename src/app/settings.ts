import { themedSwitch } from '../components/themed-switch.ts';
import { themedButton, themedCloseButton } from '../components/themed-button.ts';
import { WaInput, labelInput } from '../components/themed-input.ts';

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
  const endpoint = new WaInput();
  endpoint.label = 'ローカル接続先';
  labelInput(endpoint, endpoint.label);
  endpoint.readonly = true;
  const copy = themedButton('接続トークンをコピー', apply.bind(null, 'copy'));
  const status = document.createElement('p');
  status.className = 'dialog-note';
  status.setAttribute('role', 'status');
  dialog.append(header, toggle, endpoint, copy, status);
  document.body.append(dialog);
  dialog.addEventListener('close', dialog.remove.bind(dialog), {once:true});
  toggle.addEventListener('change', /** 変更を即時反映する。@param なし @returns なし */ () => { void apply(toggle.checked ? 'enable' : 'disable'); });
  endpoint.hidden = copy.hidden = true;
  dialog.showModal();
  await apply('read');

  /** 保存後の状態と操作結果を表示する。@param action 設定操作 @returns 完了 */
  async function apply(action: 'read' | 'enable' | 'disable' | 'copy'): Promise<void> {
    toggle.disabled = copy.disabled = true;
    try {
      const state = await request!(action);
      toggle.checked = state.enabled;
      toggle.disabled = state.locked;
      endpoint.hidden = !state.listening;
      copy.hidden = !state.listening && !state.secondary;
      copy.disabled = !state.listening;
      endpoint.value = state.endpoint;
      status.textContent = state.issue || (action === 'copy' ? '接続トークンをコピーしました。' : '');
    } catch {
      status.textContent = '設定操作に失敗しました。設定を開き直してください。';
    }
  }
}
