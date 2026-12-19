import { manageDrafts } from '../features/draft-images/manager.ts';
import { MIN_MCP_PORT, MAX_MCP_PORT } from '../desktop/mcp/port.ts';
import { themedSwitch } from '../components/themed-switch.ts';
import { themedButton } from '../components/themed-button.ts';
import { WaInput, WaNumberInput, labelInput, numberStepperIcons } from '../components/themed-input.ts';

/** 設定項目を共通の区切り見出しでまとめる。@param id 見出しの識別子 @param name 分類名 @param fields 表示順に並べた項目 @returns 設定グループ */
function settingsSection(id: string, name: string, ...fields: HTMLElement[]): HTMLElement {
  const section = document.createElement('section');
  const heading = document.createElement('h3');
  heading.id = id;
  heading.className = 'section-heading';
  heading.textContent = name;
  section.setAttribute('aria-labelledby', id);
  section.append(heading, ...fields);
  return section;
}

/** ネイティブメニューからアプリ共通の設定を開く。@param draftIds 現在の作品の登録ID @returns 初期状態の反映完了 */
export async function openSettings(draftIds:()=>Set<string>): Promise<void> {
  const request = window.desktop?.mcpSettings;
  if (!request || document.querySelector('#app-settings')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'app-settings';
  dialog.setAttribute('aria-label', '設定');
  const title = document.createElement('h2');
  title.textContent = '設定';
  const footer = document.createElement('div');
  footer.className = 'dialog-actions';
  footer.append(themedButton('閉じる', dialog.close.bind(dialog)));
  const lights = themedSwitch('光源を常に表示',false);
  lights.disabled = true;
  const lightStatus = document.createElement('p');
  lightStatus.className = 'dialog-note';
  lightStatus.hidden = true;
  lightStatus.setAttribute('aria-live','polite');
  lights.addEventListener('change', /** 表示の既定値を保存する。@param なし @returns なし */ () => { void lightSetting(lights.checked); });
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
  const drafts = themedButton('下書き画像の管理',manageDrafts.bind(null,draftIds));
  const details = document.createElement('div');
  details.className = 'mcp-details';
  details.append(portRow, endpoint, copy, status);
  dialog.append(title,
    settingsSection('settings-general', '一般', drafts, lights, lightStatus),
    settingsSection('settings-mcp', 'MCP連携', toggle, details),
    footer
  );
  document.body.append(dialog);
  dialog.addEventListener('close', dialog.remove.bind(dialog), {once:true});
  toggle.addEventListener('change', /** 変更を即時反映する。@param なし @returns なし */ () => { void apply(toggle.checked ? 'enable' : 'disable'); });
  portRow.hidden = endpoint.hidden = copy.hidden = true;
  dialog.showModal();
  await Promise.all([apply('read'),lightSetting()]);

  /** 光源表示の既定値を設定画面へ反映する。@param enabled 新しい値、未指定なら読み込み @returns 完了 */
  async function lightSetting(enabled?: boolean): Promise<void> {
    const requestLight = window.desktop?.lightDefault;
    if (!requestLight) return;
    lights.disabled = true;
    try {
      lights.checked = await requestLight(enabled);
      lightStatus.hidden = true;
    } catch {
      if (enabled !== undefined) lights.checked = !enabled;
      lightStatus.textContent = enabled === undefined ? '光源の表示設定を読み込めませんでした。' : '光源の表示設定を保存できませんでした。';
      lightStatus.hidden = false;
    } finally { lights.disabled = false; }
  }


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
