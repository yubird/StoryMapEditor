import { PRESET_LIMIT } from '../../models/presets.ts';
import { movePresetRow } from '../../utils/list.ts';
import {
  presetDisplayName,
  validatePresetConfiguration,
  referenceCeilingHeight,
  validatePresetName,
  type FixtureKind,
  type Preset,
  type PresetCollection,
} from './model.ts';

/**
 * 種類に対応する一覧を返す。
 * @param collection 作品のプリセット
 * @param kind 戸または窓
 * @returns 該当一覧
 */
function listFor(collection: PresetCollection, kind: FixtureKind): Preset[] {
  return kind === 'door' ? collection.doors : collection.windows;
}

/**
 * プリセットを追加または更新し、他の一覧も含めて元データと独立した結果を返す。
 * @param collection 現在の一覧
 * @param kind 戸または窓
 * @param preset 保存するプリセット
 * @returns 更新後の一覧
 */
export function savePreset(collection: PresetCollection, kind: FixtureKind, preset: Preset): PresetCollection {
  const result = structuredClone(collection);
  const list = listFor(result, kind);
  const index = list.findIndex(
    /**
     * 対象IDを探す。
     * @param item プリセット
     * @returns 一致するか
     */
    item => item.id === preset.id,
  );
  if (index < 0 && list.length >= PRESET_LIMIT) {
    throw new Error(`建具プリセットは戸・窓それぞれ標準を含めて${PRESET_LIMIT}件まで登録できます。`);
  }
  if (index === 0) {
    throw new Error('初期プリセットは編集できません。');
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(preset.id)) {
    throw new Error('プリセットIDが不正です。');
  }
  if (
    index < 0 &&
    [...result.doors, ...result.windows].some(
      /**
       * 作品内の同一IDを探す。
       * @param item プリセット
       * @returns 一致するか
       */
      item => item.id === preset.id,
    )
  ) {
    throw new Error('プリセットIDが重複しています。');
  }
  validatePresetName(
    preset.name,
    list
      .filter(
        /**
         * 更新対象以外を取り出す。
         * @param item プリセット
         * @returns 比較対象か
         */
        item => item.id !== preset.id,
      )
      .map(
        /**
         * 名前を取り出す。
         * @param item プリセット
         * @returns 名称
         */
        item => item.name,
      ),
  );
  validatePresetName(
    preset.name,
    list
      .filter(
        /**
         * 更新対象以外を取り出す。
         * @param item プリセット
         * @returns 比較対象か
         */
        item => item.id !== preset.id,
      )
      .map(presetDisplayName),
  );
  validatePresetConfiguration(kind, preset.configuration);
  if ('referenceCeilingHeightCm' in preset) {
    referenceCeilingHeight(kind === 'door', preset.configuration, preset.referenceCeilingHeightCm);
  }
  if (index < 0) {
    list.push(structuredClone(preset));
  } else {
    list[index] = structuredClone(preset);
  }
  return result;
}

/**
 * 固定初期値を除くプリセットを削除する。
 * @param collection 現在の一覧
 * @param kind 戸または窓
 * @param id 削除するID
 * @returns 更新後の一覧
 */
export function deletePreset(collection: PresetCollection, kind: FixtureKind, id: string): PresetCollection {
  const result = structuredClone(collection);
  const list = listFor(result, kind);
  const index = list.findIndex(
    /**
     * 対象IDを探す。
     * @param item プリセット
     * @returns 一致するか
     */
    item => item.id === id,
  );
  if (index < 1) {
    throw new Error('削除できるプリセットがありません。');
  }
  list.splice(index, 1);
  return result;
}

/**
 * 固定初期値より後のプリセットを一つ隣へ移動する。
 * @param collection 現在の一覧
 * @param kind 戸または窓
 * @param id 移動するID
 * @param direction 移動方向
 * @returns 更新後の一覧
 */
export function movePreset(
  collection: PresetCollection,
  kind: FixtureKind,
  id: string,
  direction: -1 | 1,
): PresetCollection {
  const result = structuredClone(collection);
  const list = listFor(result, kind);
  const index = list.findIndex(
    /**
     * 対象IDを探す。
     * @param item プリセット
     * @returns 一致するか
     */
    item => item.id === id,
  );
  if (!movePresetRow(list, index, direction)) {
    throw new Error('この位置には移動できません。');
  }
  return result;
}
