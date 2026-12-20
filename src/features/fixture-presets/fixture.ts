import type { GridPoint } from '../../models/map.ts';
import { validateConfiguration, validatePresetName, type Configuration, type FixtureKind, type Preset } from './model.ts';
import { parseConfiguration } from './persistence.ts';

export type FixtureState = 'open' | 'closed';
export type PresetFixture = { id: string; parentId: string; start: GridPoint; end: GridPoint } & FixtureSettings;
type FixtureSettings = { sourcePresetName?: string; configuration: Configuration; bodyState: FixtureState } & (
  { kind: 'door' } | { kind: 'window'; shutters: boolean; shutterState: FixtureState | null }
);

/** JSONの建具設定と開閉状態を検証する。座標・親子関係は間取りの読み込み側で検証する。@param value 建具の保存値 @param windowTopLimit 保存形式に応じた窓上端の上限 @returns 検証済み設定と開閉状態 */
export function parseFixtureSettings(value: unknown, windowTopLimit = 300): FixtureSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('建具の設定が不正です。');
  const raw = value as Record<string, unknown>, kind = raw.kind;
  if (kind !== 'door' && kind !== 'window') throw new Error('建具の種類が不正です。');
  if (raw.bodyState !== 'open' && raw.bodyState !== 'closed') throw new Error('建具の開閉状態が不正です。');
  const configuration = parseConfiguration(kind, raw.configuration, windowTopLimit), bodyState = raw.bodyState;
  const source: { sourcePresetName?: string } = {};
  if ('sourcePresetName' in raw) {
    if (typeof raw.sourcePresetName !== 'string') throw new Error('反映元プリセット名が不正です。');
    validatePresetName(raw.sourcePresetName, []);
    source.sourcePresetName = raw.sourcePresetName;
  }
  if (kind === 'door') {
    if ('shutters' in raw || 'shutterState' in raw) throw new Error('戸に雨戸の状態は指定できません。');
    return { ...source, kind, configuration, bodyState };
  }
  if (typeof raw.shutters !== 'boolean' || (raw.shutters ? raw.shutterState !== 'open' && raw.shutterState !== 'closed' : raw.shutterState !== null)) throw new Error('雨戸の開閉状態が不正です。');
  return { ...source, kind, configuration, bodyState, shutters: raw.shutters, shutterState: raw.shutterState as FixtureState | null };
}

/** 配置済み建具に同種プリセットの設定をコピーする。位置・寸法・開閉状態と雨戸は保持する。@param fixture 配置済み建具 @param kind プリセットの種類 @param preset 適用するプリセット @returns 更新後の独立した建具 */
export function applyPreset(fixture: PresetFixture, kind: FixtureKind, preset: Preset): PresetFixture {
  if (fixture.kind !== kind) throw new Error('建具とプリセットの種類が一致しません。');
  validateConfiguration(kind, preset.configuration);
  return { ...structuredClone(fixture), sourcePresetName: preset.name, configuration: structuredClone(preset.configuration) };
}
