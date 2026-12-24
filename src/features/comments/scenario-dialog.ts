import { labelButton, themedButton } from '../../components/themed-button.ts';
import { parseScenarioLayers, usedScenarioDepth } from './editing.ts';
import type { MountPanel } from '../../app/extension-panels.ts';
import type { Field, InputDialog } from '../../components/dialog.ts';
import type { ScenarioLayer } from './model.ts';

/**
 * Scenario構成を入力する。
 * @param dialog 入力フォーム
 * @param current 現在の層
 * @param notify 入力エラー通知
 * @param data コメントの使用状況
 * @param mount 埋め込み先
 * @param apply パネルでの構成の反映処理
 * @returns 確定値、パネル終了・取消・不正時はnull
 */
export async function scenarioDialog(
  dialog: InputDialog,
  current: ScenarioLayer[],
  notify: (message: string) => void,
  data?: import('./model.ts').CommentData,
  mount?: MountPanel,
  apply?: (layers: ScenarioLayer[]) => void,
): Promise<ScenarioLayer[] | null> {
  const layers = structuredClone(current);
  const fields: Field[] = [];
  const removals = new Map<number, ReturnType<typeof themedButton>>();
  const depth = layers.length > 1 ? usedScenarioDepth(data) : 0;
  const note = layers.length ? '' : 'シナリオ構成は未設定です。';
  const childMessage = '下位の層があるため削除できません。';
  const usedMessage = 'この層にコメントがあるため削除できません。';
  for (let index = 0; index < 3; index++) {
    const layer = layers[index];
    const id = `enabled${index}`;
    let labelAction: ReturnType<typeof themedButton> | undefined;
    if (index > 0 && layer) {
      fields.push({ id, label: '', type: 'hidden', value: 'true' });
      labelAction = themedButton('×', remove.bind(null, index));
      labelAction.classList.add('scenario-remove');
      labelButton(labelAction, `第${index + 1}層を削除`);
      removals.set(index, labelAction);
    } else if (index > 0) {
      const showWhen = index === 2 && layers[1] ? { id: 'enabled1', value: 'true' } : undefined;
      fields.push({ id, label: `第${index + 1}層を追加`, type: 'switch', value: 'false', showWhen });
    }
    const showWhen = index === 0 ? undefined : { id, value: 'true' };
    fields.push({
      id: `name${index}`,
      label: `第${index + 1}層の名称`,
      value: layer?.name ?? '',
      showWhen,
      labelAction,
    });
    if (index > 0) {
      fields.push({
        id: `optional${index}`,
        label: `第${index + 1}層は任意入力`,
        type: 'switch',
        value: String(layer?.optional ?? false),
        inlineWithPrevious: true,
        showWhen,
      });
    }
    const type = layer?.type === 'string' ? '文字列' : '整数';
    fields.push({
      id: `type${index}`,
      label: `第${index + 1}層の型${layer ? '（変更不可）' : ''}`,
      value: type,
      type: 'select',
      options: layer ? [type] : ['整数', '文字列'],
      showWhen,
    });
  }
  const values = await dialog.open(
    'シナリオ構成',
    fields,
    note,
    removals.size ? updateButtons : undefined,
    '確定',
    undefined,
    mount,
    submit,
  );
  return values ? readLayers(values) : null;

  /**
   * 下書きの層数に合わせて削除の可否を示す。
   * @param values 入力値
   * @returns パネルの補足
   */
  function updateButtons(values: Record<string, string>): string {
    for (const [index, button] of removals) {
      const child = values[`enabled${index + 1}`] === 'true';
      const reason = child ? childMessage : depth > index ? usedMessage : '';
      button.setAttribute('aria-disabled', String(!!reason));
      button.title = reason || `第${index + 1}層を削除`;
    }
    return note;
  }

  /**
   * 末端層を下書きから外し、上の層にフォーカスを戻す。
   * @param index 層の添字
   * @returns なし
   */
  function remove(index: number): void {
    const button = removals.get(index)!;
    if (button.getAttribute('aria-disabled') === 'true') {
      notify(button.title);
      return;
    }
    const form = button.closest('form')!;
    const enabled = form.elements.namedItem(`enabled${index}`) as HTMLInputElement;
    enabled.value = 'false';
    form.dispatchEvent(new Event('input'));
    form.querySelector<HTMLElement>(`wa-input[name="name${index - 1}"]`)?.focus();
  }

  /**
   * 入力を検証してパネルに反映する。
   * @param values フォームの値
   * @returns 反映できたか
   */
  function submit(values: Record<string, string>): boolean {
    const next = readLayers(values);
    if (!next || !apply) {
      return false;
    }
    apply(next);
    return true;
  }

  /**
   * シナリオの層を組み立てる。
   * @param values フォームの値
   * @returns 構成、不正時はnull
   */
  function readLayers(values: Record<string, string>): ScenarioLayer[] | null {
    try {
      return parseScenarioLayers(layers, values, data);
    } catch (error) {
      if (!(error instanceof Error)) {
        throw error;
      }
      notify(error.message);
      return null;
    }
  }
}
