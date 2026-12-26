import { validateUserPresetCount } from '../../models/presets.ts';
import {
  ceilingHeight,
  MAX_CEILING_CM,
  defaultPresets,
  validateConfiguration,
  validatePresetName,
  type Configuration,
  type FixtureKind,
  type Preset,
  type PresetCollection,
} from './model.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * JSON値からオブジェクトを取得する。
 * @param value 保存値
 * @returns 検証済みオブジェクト
 */
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('建具プリセットの形式が不正です。');
  }
  return value as Record<string, unknown>;
}

/**
 * 保存した建具設定を検証し、独立した編集用データにする。
 * @param kind 戸または窓
 * @param value 保存値
 * @param windowTopLimit 保存形式に応じた窓上端の上限
 * @returns 検証済み設定
 */
export function parseConfiguration(kind: FixtureKind, value: unknown, windowTopLimit?: number): Configuration {
  const raw = object(value);
  if ('referenceCeilingHeightCm' in raw) {
    throw new Error('基準天井高は戸のプリセットに指定してください。');
  }
  if (typeof raw.sillHeightCm !== 'number' || typeof raw.openingHeightCm !== 'number') {
    throw new Error('開口部の高さが不正です。');
  }
  let config: Configuration;
  if (raw.treatment === 'opening') {
    if ('segments' in raw) {
      throw new Error('素材なしの開口に素材は指定できません。');
    }
    config = { sillHeightCm: raw.sillHeightCm, openingHeightCm: raw.openingHeightCm, treatment: 'opening' };
  } else if (raw.treatment === 'materials' && Array.isArray(raw.segments)) {
    const segments = raw.segments.map(
      /**
       * 素材の型を検査する。
       * @param value 素材
       * @returns 素材設定
       */
      value => {
        const segment = object(value);
        if (typeof segment.materialId !== 'string' || typeof segment.heightCm !== 'number') {
          throw new Error('素材または高さが不正です。');
        }
        return { materialId: segment.materialId as import('./model.ts').MaterialId, heightCm: segment.heightCm };
      },
    );
    config = { sillHeightCm: raw.sillHeightCm, openingHeightCm: raw.openingHeightCm, treatment: 'materials', segments };
  } else {
    throw new Error('開口部の処理が不正です。');
  }
  if ('fitToCeiling' in raw) {
    if (typeof raw.fitToCeiling !== 'boolean') {
      throw new Error('建具の天井高追従の指定が不正です。');
    }
    config.fitToCeiling = raw.fitToCeiling;
  }
  if ('handle' in raw) {
    const handle = object(raw.handle);
    if (typeof handle.id !== 'string' || (handle.side !== 'left' && handle.side !== 'right')) {
      throw new Error('取っ手の設定が不正です。');
    }
    config.handle = { id: handle.id as import('./model.ts').Handle['id'], side: handle.side };
  }
  validateConfiguration(kind, config, windowTopLimit);
  return config;
}

/**
 * 保存したユーザープリセットを検証し、アプリの標準設定と結合する。
 * @param value 保存値
 * @param windowTopLimit 保存形式に応じた窓上端の上限
 * @param extendedDoors 戸の基準天井高と300cmまでの追従設定を受理するか
 * @returns 標準設定を含む一覧
 */
export function parsePresets(value: unknown, windowTopLimit?: number, extendedDoors = true): PresetCollection {
  const raw = object(value);
  const defaults = defaultPresets();
  const ids = new Set<string>();
  /**
   * 一種類の一覧を検証する。
   * @param list 保存一覧
   * @param kind 建具種類
   * @param initial 固定初期値
   * @returns 検証済み一覧
   */
  function parseList(list: unknown, kind: FixtureKind, initial: Preset): Preset[] {
    if (!Array.isArray(list)) {
      throw new Error('建具プリセットの一覧が不正です。');
    }
    validateUserPresetCount(list.length, kind === 'door' ? '戸のプリセット' : '窓のプリセット');
    const result: Preset[] = [initial];
    const names: string[] = [initial.name];
    for (const value of list) {
      const item = object(value);
      if (typeof item.id !== 'string' || !UUID.test(item.id) || ids.has(item.id) || typeof item.name !== 'string') {
        throw new Error('建具プリセットのIDまたは名称が不正です。');
      }
      validatePresetName(item.name, names);
      const door = kind === 'door' && extendedDoors;
      const preset: Preset = {
        id: item.id,
        name: item.name,
        configuration: parseConfiguration(kind, item.configuration, door ? MAX_CEILING_CM : windowTopLimit),
      };
      if ('referenceCeilingHeightCm' in item) {
        if (!door || preset.configuration.fitToCeiling === false || item.referenceCeilingHeightCm === undefined) {
          throw new Error('基準天井高を指定できるのは天井に追従する戸のプリセットだけです。');
        }
        preset.referenceCeilingHeightCm = ceilingHeight(item.referenceCeilingHeightCm);
      }
      ids.add(item.id);
      names.push(item.name);
      result.push(preset);
    }
    return result;
  }
  return {
    doors: parseList(raw.doors, 'door', defaults.doors[0]),
    windows: parseList(raw.windows, 'window', defaults.windows[0]),
  };
}

/**
 * 編集用一覧からユーザープリセットだけを検証して保存用に取り出す。
 * @param presets 標準設定を含む一覧
 * @returns 保存するユーザープリセット
 */
export function serializePresets(presets: PresetCollection): PresetCollection {
  const defaults = defaultPresets();
  if (
    JSON.stringify(presets.doors[0]) !== JSON.stringify(defaults.doors[0]) ||
    JSON.stringify(presets.windows[0]) !== JSON.stringify(defaults.windows[0])
  ) {
    throw new Error('標準プリセットを変更することはできません。');
  }
  const saved = { doors: presets.doors.slice(1), windows: presets.windows.slice(1) };
  parsePresets(saved);
  return saved;
}
