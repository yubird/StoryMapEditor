import type { InputDialog } from '../../components/dialog.ts';
import { normalizeCommentText, type CommentData, type ScenarioLayer, type WorkComment } from './model.ts';

/** コメント入力を表示し、検証した値を返す。@param dialog 入力ダイアログ @param layers Scenario構成 @param data コメントと項目 @param original 編集対象 @returns 入力結果、取消時はnull */
export async function commentDialog(dialog: InputDialog, layers: ScenarioLayer[], data: CommentData, original?: WorkComment): Promise<{ path: (string | number)[]; memo: string; fileName: string } | null> {
  const path: (string | number)[] = [];
  let item = data.scenarioItems.find(/** 所属項目を探す。@param entry 項目 @returns 一致するか */ entry => entry.id === original?.scenarioItemId);
  while (item) { path.unshift(item.value); item = data.scenarioItems.find(/** 親項目を探す。@param entry 項目 @returns 一致するか */ entry => entry.id === item?.parentId); }
  const values = await dialog.open(original ? 'コメントを編集' : 'コメントを作成', [
    ...layers.map(/** Scenarioの値欄を作る。@param layer 層 @param index 層番号 @returns 入力欄 */ (layer, index) => ({ id: `layer${index}`, label: `${layer.name}（${layer.type === 'integer' ? '整数' : '文字列'}）${layer.optional ? '（任意）' : ''}`, required: !layer.optional, value: path[index] === undefined ? '' : String(path[index]), type: layer.type === 'integer' ? 'number' as const : 'text' as const })),
    { id: 'memo', label: 'メモ', value: original?.memo ?? '', type: 'textarea', rows: 5, required: false },
    { id: 'fileName', label: 'ファイル名', value: original?.fileName ?? '', required: false }
  ]);
  if (!values) return null;
  const text = normalizeCommentText(values.memo, values.fileName), parsed: (string | number)[] = [];
  let omitted = false;
  for (let i = 0; i < layers.length; i++) { const value = values[`layer${i}`].trim(); if (!value) { if (!layers[i].optional) throw new Error('必須の層の値を入力してください。'); omitted = true; continue; } if (omitted) throw new Error('上位の層を入力してから下位の層を入力してください。'); if (layers[i].type === 'integer' && (!/^-?\d+$/.test(value) || !Number.isSafeInteger(Number(value)))) throw new Error('整数の層には整数を入力してください。'); parsed.push(layers[i].type === 'integer' ? Number(value) : value); }
  return { path: parsed, ...text };
}
