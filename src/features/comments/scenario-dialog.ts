import { scenarioPath } from './editing.ts';
import type { InputDialog } from '../../components/dialog.ts';
import type { ScenarioLayer } from './model.ts';

/** 登録済みのシナリオ構成を表示する。@param layers 作品の層 @returns なし */
export function showScenario(layers: readonly ScenarioLayer[]): void {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', 'シナリオ構成');
  const form = document.createElement('form'); form.method = 'dialog';
  const heading = document.createElement('h2'); heading.textContent = 'シナリオ構成'; form.append(heading);
  if (layers.length) {
    const list = document.createElement('ol');
    for (const layer of layers) {
      const row = document.createElement('li');
      row.textContent = `${layer.name}（${layer.type === 'integer' ? '整数' : '文字列'}・${layer.optional ? '任意' : '必須'}）`;
      list.append(row);
    }
    form.append(list);
  } else {
    const empty = document.createElement('p'); empty.textContent = 'シナリオ構成は未設定です。'; form.append(empty);
  }
  const footer = document.createElement('div'); footer.className = 'dialog-actions';
  const close = document.createElement('button'); close.textContent = '閉じる';
  footer.append(close); form.append(footer); dialog.append(form);
  dialog.addEventListener('close', dialog.remove.bind(dialog), { once: true });
  document.body.append(dialog); dialog.showModal();
}

/** Scenario構成を入力する。@param dialog 入力ダイアログ @param current 現在の層 @param notify 入力エラー通知 @param data コメントの使用状況 @returns 更新された層、取消または不正ならnull */
export async function scenarioDialog(dialog: InputDialog, current: ScenarioLayer[], notify: (message: string) => void, data?: import('./model.ts').CommentData): Promise<ScenarioLayer[] | null> {
  const layers = structuredClone(current);
    const fields: import('../../components/dialog.ts').Field[] = [];
    for (let index = 0; index < 3; index++) {
      const layer = layers[index], active = index === 0 || !!layer;
      if (index > 0 && !layer) fields.push({ id: `enabled${index}`, label: `第${index + 1}層を追加`, type: 'checkbox', value: 'false' });
      const showWhen = active ? undefined : { id: `enabled${index}`, value: 'true' };
      fields.push({ id: `name${index}`, label: `第${index + 1}層の名称`, value: layer?.name ?? '', showWhen });
      if (index > 0) fields.push({ id: `optional${index}`, label: `第${index + 1}層は任意入力`, type: 'checkbox', value: String(layer?.optional ?? false), inlineWithPrevious: true, showWhen });
      if (layer) fields.push({ id: `type${index}`, label: `第${index + 1}層の型（変更不可）`, value: layer.type === 'integer' ? '整数' : '文字列', type: 'select', options: [layer.type === 'integer' ? '整数' : '文字列'] });
      else fields.push({ id: `type${index}`, label: `第${index + 1}層の型`, value: '整数', type: 'select', options: ['整数', '文字列'], showWhen });
    }
    const canRemoveLast = layers.length > 1 && !data?.comments.some(/** 削除層の使用を調べる。@param item コメント @returns 使用中か */ item => scenarioPath(data, item.scenarioItemId).length >= layers.length);
    if (canRemoveLast) fields.push({ id: 'removeLast', label: `第${layers.length}層を削除`, type: 'checkbox', value: 'false' });
    const values = await dialog.open('シナリオ構成', fields, '第1層は必須です。第2・3層は順に追加できます。既存の層の型は変更できません。');
    if (!values) return null;
    const count = layers.length || 1;
    const addSecond = count > 1 || values.enabled1 === 'true', addThird = count > 2 || values.enabled2 === 'true';
    if (addThird && !addSecond) { notify('第2層から順に追加してください。'); return null; }
    const length = addThird ? 3 : addSecond ? 2 : 1;
    if (length === 3 && values.optional1 === 'true' && values.optional2 !== 'true') { notify('第2層が任意入力の場合、第3層も任意入力にしてください。'); return null; }
    if (Array.from({ length }, /** 空の名称を検査する。@param _value 未使用 @param index 層番号 @returns 空か */ (_value, index) => !values[`name${index}`]?.trim()).some(Boolean)) { notify('各層の名称を入力してください。'); return null; }
    for (let index = 0; index < length; index++) {
      const name = values[`name${index}`].trim();
      if (layers[index]) layers[index].name = name;
      else layers.push({ name, type: values[`type${index}`] === '文字列' ? 'string' : 'integer' });
      if (index > 0) layers[index].optional = values[`optional${index}`] === 'true';
    }
    if (values.removeLast === 'true') { if (layers.length !== current.length) { notify('層の追加と削除は同時に行えません。'); return null; } if (data?.comments.some(/** 削除層の使用を調べる。@param item コメント @returns 使用中か */ item => scenarioPath(data, item.scenarioItemId).length >= layers.length)) { notify('この層にコメントがあるため削除できません。'); return null; } layers.pop(); }
    return layers;
}
