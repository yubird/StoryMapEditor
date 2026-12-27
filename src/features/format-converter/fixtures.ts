import { floorDrawings } from '../persistence/work-tiles.ts';
import { validateWorkFloorFixtures } from '../persistence/work-fixtures.ts';
import { LEGACY_MATERIAL_IDS } from '../fixture-presets/model.ts';
import { parsePresets } from '../fixture-presets/persistence.ts';

/**
 * 旧形式で使用できる素材と項目に限定する。
 * @param item 建具またはプリセット
 * @returns なし
 */
function checkLegacyItem(item: { configuration: unknown }): void {
  const config = item.configuration as Record<string, unknown>;
  if (!config || typeof config !== 'object' || 'handle' in config || 'sourcePresetName' in item) {
    throw new Error('旧形式の建具設定が不正です。');
  }
  if (Array.isArray(config.segments)) {
    for (const segment of config.segments) {
      if (!LEGACY_MATERIAL_IDS.has(segment?.materialId)) {
        throw new Error('旧形式の建具素材が不正です。');
      }
    }
  }
}

/**
 * 旧作品の利用者プリセットを検査する。
 * @param value 保存済みプリセット
 * @returns なし
 */
export function checkLegacyPresets(value: unknown): void {
  const presets = parsePresets(value, undefined, false);
  for (const item of [...presets.doors.slice(1), ...presets.windows.slice(1)]) {
    checkLegacyItem(item);
  }
}

/**
 * 診断用または変換用の間取りコピーで、旧形式の全階の開閉値を検査して取り除く。
 * @param saved 間取りJSON
 * @returns なし
 */
export function migrateFloorFixtures(saved: unknown): void {
  for (const floor of floorDrawings(saved).values()) {
    if (!Array.isArray(floor.fixtures)) {
      throw new Error('建具一覧が不正です。');
    }
    for (const item of floor.fixtures) {
      if (item?.bodyState !== 'open' && item?.bodyState !== 'closed') {
        throw new Error('建具の開閉状態が不正です。');
      }
      if (
        item.kind === 'window'
          ? item.shutters
            ? item.shutterState !== 'open' && item.shutterState !== 'closed'
            : item.shutterState !== null
          : 'shutterState' in item
      ) {
        throw new Error('雨戸の開閉状態が不正です。');
      }
      checkLegacyItem(item);
      delete item.bodyState;
      delete item.shutterState;
    }
  }
  validateWorkFloorFixtures(saved);
}
