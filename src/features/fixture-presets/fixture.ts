import type { GridPoint } from '../../models/map.ts';
import {
  placementDimensions,
  type FixtureSite,
  validatePresetConfiguration,
  validatePresetName,
  type Configuration,
  type FixtureKind,
  type Preset,
} from './model.ts';
import { parseConfiguration } from './persistence.ts';

export type PresetFixture = { id: string; parentId: string; start: GridPoint; end: GridPoint } & FixtureSettings;
type FixtureSettings = { sourcePresetName?: string; configuration: Configuration } & (
  | { kind: 'door' }
  | { kind: 'window'; shutters: boolean }
);

/**
 * JSONの建具設定と雨戸機構を検証する。座標・親子関係は間取りの読み込み側で検証する。
 * @param value 建具の保存値
 * @param windowTopLimit 保存形式に応じた窓上端の上限
 * @returns 検証済み設定と雨戸機構
 */
export function parseFixtureSettings(value: unknown, windowTopLimit = 300): FixtureSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('建具の設定が不正です。');
  }
  const raw = value as Record<string, unknown>;
  const kind = raw.kind;
  if (kind !== 'door' && kind !== 'window') {
    throw new Error('建具の種類が不正です。');
  }
  if ('referenceCeilingHeightCm' in raw) {
    throw new Error('配置済み建具には基準天井高を指定できません。');
  }
  if ('bodyState' in raw || 'shutterState' in raw) {
    throw new Error('建具と雨戸の開閉状態は指定できません。');
  }
  const configuration = parseConfiguration(kind, raw.configuration, windowTopLimit);
  const source: { sourcePresetName?: string } = {};
  if ('sourcePresetName' in raw) {
    if (typeof raw.sourcePresetName !== 'string') {
      throw new Error('反映元プリセット名が不正です。');
    }
    validatePresetName(raw.sourcePresetName, []);
    source.sourcePresetName = raw.sourcePresetName;
  }
  if (kind === 'door') {
    if ('shutters' in raw) {
      throw new Error('戸に雨戸の状態は指定できません。');
    }
    return { ...source, kind, configuration };
  }
  if (typeof raw.shutters !== 'boolean') {
    throw new Error('雨戸の有無が不正です。');
  }
  return { ...source, kind, configuration, shutters: raw.shutters };
}

/**
 * 配置済み建具に同種プリセットを適用する。位置・幅と雨戸機構は保持する。
 * @param fixture 配置済み建具
 * @param kind プリセットの種類
 * @param preset 適用するプリセット
 * @param site 親の種類と天井高
 * @returns 更新後の独立した建具
 */
export function applyPreset(
  fixture: PresetFixture,
  kind: FixtureKind,
  preset: Preset,
  site: FixtureSite = {},
): PresetFixture {
  if (fixture.kind !== kind) {
    throw new Error('建具とプリセットの種類が一致しません。');
  }
  validatePresetConfiguration(kind, preset.configuration);
  return {
    ...structuredClone(fixture),
    sourcePresetName: preset.name,
    configuration: placementDimensions(kind, preset, site),
  };
}
