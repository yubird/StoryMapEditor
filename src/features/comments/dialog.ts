import type { InputDialog } from '../../components/dialog.ts';
import { scenarioPath, type CommentInput } from './editing.ts';
import { COMMENT_TAG_LIMIT, isCommentTag, normalizeCommentText, type CommentData, type ScenarioLayer, type WorkComment } from './model.ts';

const tagFieldPrefix = 'commentTag';

/** 補足を個別に追加・削除できる入力欄を作る。@param tags 設定済みのタグ @returns 補足の入力グループ */
function tagFields(tags: readonly string[]): HTMLFieldSetElement {
  const fields = document.createElement('fieldset'), legend = document.createElement('legend');
  const rows = document.createElement('div'), add = document.createElement('button');
  fields.className = 'comment-tag-fields'; legend.textContent = '補足';
  add.type = 'button'; add.textContent = '＋'; add.setAttribute('aria-label', '補足を追加');
  fields.append(legend, rows, add);
  let nextId = 0;

  /** 件数に応じて追加ボタンと入力欄の名前を更新する。@param なし @returns なし */
  function updateControls(): void {
    add.disabled = rows.children.length >= COMMENT_TAG_LIMIT;
    for (const [index, row] of [...rows.children].entries()) {
      row.querySelector('input')!.setAttribute('aria-label', `補足 ${index + 1}`);
      row.querySelector('button')!.setAttribute('aria-label', `補足 ${index + 1}を削除`);
    }
  }

  /** タグを1件編集する行を追加する。@param value 初期値 @returns 入力欄 */
  function appendTag(value: string): HTMLInputElement {
    const row = document.createElement('div'), input = document.createElement('input'), remove = document.createElement('button');
    row.className = 'comment-tag-field';
    input.type = 'text'; input.name = `${tagFieldPrefix}${nextId++}`; input.value = value; input.required = true;
    /** ブラウザの入力制約にタグの文字数と空白の条件を反映する。@param なし @returns なし */
    function validate(): void { input.setCustomValidity(!input.value || isCommentTag(input.value) ? '' : '補足は64文字以内の1行で入力してください。空白だけの入力は登録できません。'); }
    /** タグを削除して操作位置を移す。@param なし @returns なし */
    function deleteTag(): void {
      const next = row.nextElementSibling?.querySelector('input') ?? row.previousElementSibling?.querySelector('input');
      row.remove(); updateControls(); (next ?? add).focus();
    }
    input.addEventListener('input', validate);
    remove.type = 'button'; remove.textContent = '×'; remove.addEventListener('click', deleteTag);
    row.append(input, remove); rows.append(row); updateControls();
    return input;
  }

  /** 空の入力欄を追加して入力を始める。@param なし @returns なし */
  function addTag(): void { if (!add.disabled) appendTag('').focus(); }
  for (const tag of tags) appendTag(tag);
  add.addEventListener('click', addTag);
  return fields;
}

/** コメント入力を表示し、検証した値を返す。@param dialog 入力ダイアログ @param layers Scenario構成 @param data コメントと項目 @param original 編集対象 @returns 入力結果、取消時はnull */
export async function commentDialog(dialog: InputDialog, layers: ScenarioLayer[], data: CommentData, original?: WorkComment): Promise<CommentInput | null> {
  const path = original ? scenarioPath(data, original.scenarioItemId) : [];
  const values = await dialog.open(original ? 'コメントを編集' : 'コメントを作成', [
    ...layers.map(/** Scenarioの値欄を作る。@param layer 層 @param index 層番号 @returns 入力欄 */ (layer, index) => ({ id: `layer${index}`, label: `${layer.name}（${layer.type === 'integer' ? '整数' : '文字列'}）${layer.optional ? '（任意）' : ''}`, required: !layer.optional, value: path[index] === undefined ? '' : String(path[index]), type: layer.type === 'integer' ? 'number' as const : 'text' as const })),
    { id: 'memo', label: 'メモ', value: original?.memo ?? '', type: 'textarea', rows: 5, required: false }
  ], '', undefined, '確定', /** 補足欄を生成する。@param なし @returns 入力グループ */ () => tagFields(original?.tags ?? []));
  if (!values) return null;
  const tags: string[] = [];
  for (const [name, value] of Object.entries(values)) if (name.startsWith(tagFieldPrefix)) tags.push(value);
  const text = normalizeCommentText(values.memo, tags), parsed: (string | number)[] = [];
  let omitted = false;
  for (let i = 0; i < layers.length; i++) { const value = values[`layer${i}`].trim(); if (!value) { if (!layers[i].optional) throw new Error('必須の層の値を入力してください。'); omitted = true; continue; } if (omitted) throw new Error('上位の層を入力してから下位の層を入力してください。'); if (layers[i].type === 'integer' && (!/^-?\d+$/.test(value) || !Number.isSafeInteger(Number(value)))) throw new Error('整数の層には整数を入力してください。'); parsed.push(layers[i].type === 'integer' ? Number(value) : value); }
  return { path: parsed, ...text };
}
