import { scenarioPath } from './editing.ts';
import type { MountPanel } from '../../app/extension-panels.ts';
import type { Field, InputDialog } from '../../components/dialog.ts';
import type { ScenarioLayer } from './model.ts';

/** Scenario構成を入力する。@param dialog 入力フォーム @param current 現在の層 @param notify 入力エラー通知 @param data コメントの使用状況 @param mount 埋め込み先 @param readOnly 閲覧専用か @param apply パネルでの構成の反映処理 @returns 確定値、パネル終了・取消・不正時はnull */
export async function scenarioDialog(dialog: InputDialog, current: ScenarioLayer[], notify: (message: string) => void, data?: import('./model.ts').CommentData, mount?: MountPanel, readOnly = false, apply?: (layers: ScenarioLayer[]) => void): Promise<ScenarioLayer[] | null> {
  const layers = structuredClone(current);
  const fields: Field[] = [];
  for (let index = 0; index < 3; index++) {
    const layer = layers[index], active = index === 0 || !!layer;
    if (index > 0 && !layer) fields.push({ id: `enabled${index}`, label: `第${index + 1}層を追加`, type: 'switch', value: 'false' });
    const showWhen = active ? undefined : { id: `enabled${index}`, value: 'true' };
    fields.push({ id: `name${index}`, label: `第${index + 1}層の名称`, value: layer?.name ?? '', showWhen });
    if (index > 0) fields.push({ id: `optional${index}`, label: `第${index + 1}層は任意入力`, type: 'switch', value: String(layer?.optional ?? false), inlineWithPrevious: true, showWhen });
    if (layer) fields.push({ id: `type${index}`, label: `第${index + 1}層の型（変更不可）`, value: layer.type === 'integer' ? '整数' : '文字列', type: 'select', options: [layer.type === 'integer' ? '整数' : '文字列'] });
    else fields.push({ id: `type${index}`, label: `第${index + 1}層の型`, value: '整数', type: 'select', options: ['整数', '文字列'], showWhen });
  }
  const canRemoveLast = layers.length > 1 && !data?.comments.some(/** 削除層の使用を調べる。@param item コメント @returns 使用中か */ item => scenarioPath(data, item.scenarioItemId).length >= layers.length);
  if (canRemoveLast) fields.push({ id: 'removeLast', label: `第${layers.length}層を削除`, type: 'switch', value: 'false' });
  const values = await dialog.open('シナリオ構成', fields, layers.length ? '' : 'シナリオ構成は未設定です。', undefined, '確定', undefined, mount, readOnly, submit);
  return values ? readLayers(values) : null;

  /** 入力を検証して確定する。@param values フォームの値 @returns 反映できたか */
  function submit(values: Record<string, string>): boolean {
    const next = readLayers(values);
    if (!next || !apply) return false;
    apply(next);
    return true;
  }

  /** シナリオの層を組み立てる。@param values フォームの値 @returns 構成、不正時はnull */
  function readLayers(values: Record<string, string>): ScenarioLayer[] | null {
    const next = structuredClone(current);
    const count = next.length || 1;
    const addSecond = count > 1 || values.enabled1 === 'true', addThird = count > 2 || values.enabled2 === 'true';
    if (addThird && !addSecond) { notify('第2層から順に追加してください。'); return null; }
    const length = addThird ? 3 : addSecond ? 2 : 1;
    if (length === 3 && values.optional1 === 'true' && values.optional2 !== 'true') { notify('第2層が任意入力の場合、第3層も任意入力にしてください。'); return null; }
    if (Array.from({ length }, /** 空の名称を検査する。@param _value 未使用 @param index 層番号 @returns 空か */ (_value, index) => !values[`name${index}`]?.trim()).some(Boolean)) { notify('各層の名称を入力してください。'); return null; }
    for (let index = 0; index < length; index++) {
      const name = values[`name${index}`].trim();
      if (next[index]) next[index].name = name;
      else next.push({ name, type: values[`type${index}`] === '文字列' ? 'string' : 'integer' });
      if (index > 0) next[index].optional = values[`optional${index}`] === 'true';
    }
    if (values.removeLast === 'true') { if (next.length !== current.length) { notify('層の追加と削除は同時に行えません。'); return null; } if (data?.comments.some(/** 削除層の使用を調べる。@param item コメント @returns 使用中か */ item => scenarioPath(data, item.scenarioItemId).length >= next.length)) { notify('この層にコメントがあるため削除できません。'); return null; } next.pop(); }
    return next;
  }
}
