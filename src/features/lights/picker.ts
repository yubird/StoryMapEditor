import { themedButton } from '../../components/themed-button.ts';
import { FIXTURE_CEILING_HEIGHT_CM } from '../fixture-presets/model.ts';
import { ledBrightnessLabel, placementIssue, type Candidate, type Preset } from './model.ts';

/**
 * 設置先に適合するプリセットを一覧から直接適用する。
 * @param title 画面名
 * @param presets 共有プリセット
 * @param target 設置先
 * @param apply 選択時の処理
 * @returns なし
 */
export function pickLightPreset(
  title: string,
  presets: Preset[],
  target: Candidate,
  apply: (preset: Preset) => void,
): void {
  const dialog = document.createElement('dialog');
  dialog.className = 'fixture-confirmation light-preset-picker';
  dialog.setAttribute('aria-label', title);
  const heading = document.createElement('h2');
  heading.textContent = title;
  const list = document.createElement('section');
  list.className = 'fixture-confirmation-list';
  list.setAttribute('aria-label', '光源プリセット');
  for (const preset of presets) {
    const issue = placementIssue(preset, target);
    const row = document.createElement('div');
    row.className = 'light-preset-row';
    const button = themedButton(
      preset.name,
      /**
       * この設定で確定する。
       * @param なし
       * @returns なし
       */
      () => {
        if (issue) {
          return;
        }
        dialog.close();
        apply(preset);
      },
    );
    button.classList.add('fixture-preset-name');
    button.disabled = !!issue;
    const detail = document.createElement('span');
    detail.textContent = [
      preset.surface,
      (preset.surface === '天井' ? (target.ceilingHeightCm ?? FIXTURE_CEILING_HEIGHT_CM) : preset.height) + ' cm',
      ledBrightnessLabel(preset.watts),
    ].join(' · ');
    if (issue) {
      detail.append(document.createElement('br'), issue);
    }
    void button.updateComplete.then(
      /**
       * 操作対象のボタンと表示中の設置条件・明るさを関連付ける。
       * @param なし
       * @returns なし
       */
      () => {
        button.shadowRoot?.querySelector('[part~="base"]')?.setAttribute('aria-description', detail.innerText);
      },
    );
    row.append(button, detail);
    list.append(row);
  }
  const footer = document.createElement('div');
  footer.className = 'dialog-actions';
  footer.append(themedButton('キャンセル', dialog.close.bind(dialog)));
  dialog.append(heading, list, footer);
  document.body.append(dialog);
  dialog.addEventListener('close', dialog.remove.bind(dialog), { once: true });
  dialog.showModal();
}
