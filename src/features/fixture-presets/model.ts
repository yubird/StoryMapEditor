/** 建具プリセットで共有する素材と将来の計算向けの概算値。 */
export const MATERIALS = {
  wood: { name: '木板', light: 0, diffusion: 'none', wind: 0, splittable: true, description: '木の板を張った面。' },
  shoji: { name: '障子', light: .4, diffusion: 'high', wind: 0, splittable: true, description: '障子紙が光を柔らかく通す面。' },
  fusuma: { name: '襖紙', light: 0, diffusion: 'none', wind: 0, splittable: true, description: '襖紙を張った不透明な面。' },
  lattice: { name: '格子', light: .8, diffusion: 'low', wind: .8, splittable: true, description: '隙間のある格子。' },
  'lattice-shoji': { name: '格子付き障子', light: .3, diffusion: 'high', wind: 0, splittable: true, description: '格子の意匠がある障子。' },
  bamboo: { name: '竹組み', light: .2, diffusion: 'low', wind: .2, splittable: true, description: '竹を並べたり組んだりした面。' },
  komai: { name: '小舞（下地窓）', light: .7, diffusion: 'low', wind: .7, splittable: false, description: '竹や葦を組んだ下地窓の意匠。' },
  'iron-grille': { name: '鉄格子', light: .8, diffusion: 'low', wind: .8, splittable: true, description: '鉄の格子越しに光と風を通す面。' },
  'stained-glass': { name: 'ステンドグラス', light: .6, diffusion: 'high', wind: 0, splittable: true, description: '色ガラスを組み合わせた面。' },
  iron: { name: '鉄板', light: 0, diffusion: 'none', wind: 0, splittable: true, description: '鉄板で覆われた面。' },
  plaster: { name: '土・漆喰', light: 0, diffusion: 'none', wind: 0, splittable: false, description: '土や漆喰で仕上げた面で、蔵造りなどに適す。' },
  muso: { name: '無双板', light: .2, diffusion: 'low', wind: .2, splittable: true, description: '板をずらして隙間を調整する意匠。' },
  glass: { name: 'ガラス', light: .75, diffusion: 'low', wind: 0, splittable: true, description: '透明なガラスの面。' },
  'frosted-glass': { name: 'すりガラス', light: .6, diffusion: 'high', wind: 0, splittable: true, description: '光を柔らかく通すすりガラスの面。' },
  mesh: { name: '網', light: .4, diffusion: 'low', wind: .3, splittable: true, description: '細かい網目の面。' },
  'lattice-glass': { name: '格子付きガラス', light: .6, diffusion: 'low', wind: 0, splittable: true, description: '格子の意匠があるガラス面。' },
  open: { name: '開放', light: 1, diffusion: 'none', wind: 1, splittable: true, description: '開口部が開放されている状態。' },
} as const;

export type FixtureKind = 'door' | 'window';
export type MaterialId = keyof typeof MATERIALS;
export interface Segment { materialId: MaterialId; heightCm: number }
export type Configuration = { fitToCeiling?: boolean; sillHeightCm: number; openingHeightCm: number } & ({ treatment: 'opening' } | { treatment: 'materials'; segments: Segment[] });
export interface Preset { id: string; name: string; configuration: Configuration }
export interface PresetCollection { doors: Preset[]; windows: Preset[] }

/** 固定プリセットには表示用の名称を返す。@param preset プリセット @returns 表示名 */
export function presetDisplayName(preset: Preset): string {
  return preset.name;
}

/** 固定初期プリセットを新しい独立したデータとして返す。@param なし @returns 初期一覧 */
export function defaultPresets(): PresetCollection {
  return {
    doors: [{ id: 'default-door', name: '標準的な木戸', configuration: { sillHeightCm: 0, openingHeightCm: 180, treatment: 'materials', segments: [{ materialId: 'wood', heightCm: 180 }] } }],
    windows: [{ id: 'default-window', name: '標準的な格子窓', configuration: { sillHeightCm: 80, openingHeightCm: 60, treatment: 'materials', segments: [{ materialId: 'lattice', heightCm: 60 }] } }],
  };
}

export const FIXTURE_CEILING_HEIGHT_CM = 220;

export const MIN_CEILING_CM = 200;
export const MAX_CEILING_CM = 300;

/** 登録する天井高を検証する。@param value 天井高 @returns 整数cmの高さ */
export function ceilingHeight(value: unknown = FIXTURE_CEILING_HEIGHT_CM): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value % 10 || value < MIN_CEILING_CM || value > MAX_CEILING_CM) throw new Error('天井高は200〜300cmの10cm刻みで指定してください。');
  return value;
}

/** 現在の寸法を別の天井高に換算し、端数を素材境界で配分する。@param kind 建具の種類 @param config 元の実寸 @param target 設置先天井高 @param source 元の天井高 @returns 換算後の実寸 */
export function scaleConfiguration(kind: FixtureKind, config: Configuration, target: number, source = FIXTURE_CEILING_HEIGHT_CM): Configuration {
  const result = structuredClone(config);
  /** 寸法を比率換算して10cmに丸める。@param cm 元の寸法 @returns 換算寸法 */
  function scale(cm: number): number { return Math.round(cm * target / source / 10) * 10; }
  const count = config.treatment === 'materials' ? config.segments.length : 0;
  result.openingHeightCm = Math.min(target, Math.max(kind === 'door' ? 60 : 30, count > 1 ? count * 30 : 0, scale(config.openingHeightCm)));
  result.sillHeightCm = Math.min(target - result.openingHeightCm, scale(config.sillHeightCm));
  if (result.treatment === 'materials') {
    let original = 0, previous = 0;
    for (const [i, segment] of result.segments.entries()) {
      original += segment.heightCm;
      const remaining = count - i - 1;
      const boundary = remaining ? Math.min(result.openingHeightCm - remaining * 10, Math.max(previous + 10, scale(original))) : result.openingHeightCm;
      segment.heightCm = boundary - previous;
      previous = boundary;
    }
  }
  return result;
}

/** プリセットの追従指定から配置時の実寸を求める。@param kind 種類 @param config プリセット @param target 設置先天井高 @returns 独立した実寸設定 */
export function presetDimensions(kind: FixtureKind, config: Configuration, target: number): Configuration {
  return config.fitToCeiling === false ? structuredClone(config) : scaleConfiguration(kind, config, target);
}

/** 開口と素材の組み合わせが建具種類の制約に合うか検証する。@param kind 戸または窓 @param config 設定 @param windowTopLimit 保存形式に応じた窓上端の上限 @returns なし */
export function validateConfiguration(kind: FixtureKind, config: Configuration, windowTopLimit = config.fitToCeiling === false ? MAX_CEILING_CM : FIXTURE_CEILING_HEIGHT_CM): void {
  const { sillHeightCm: sill, openingHeightCm: height } = config;
  if (!Number.isInteger(sill) || !Number.isInteger(height) || sill < 0 || sill % 10 || height % 10 || height < (kind === 'door' ? 60 : 30) || (kind === 'door' && sill !== 0) || sill + height > windowTopLimit) throw new Error('開口部の高さが不正です。');
  if (config.treatment === 'opening') { if ('segments' in config) throw new Error('素材なしの開口に素材は指定できません。'); return; }
  if (config.treatment !== 'materials' || !Array.isArray(config.segments) || config.segments.length < 1 || config.segments.length > 3 || (config.segments.length > 1 && height < config.segments.length * 30)) throw new Error('素材の分割数が不正です。');
  let total = 0;
  for (const segment of config.segments) {
    if (!Object.hasOwn(MATERIALS, segment.materialId) || (kind === 'door' && segment.materialId === 'komai') || (config.segments.length > 1 && !MATERIALS[segment.materialId].splittable) || !Number.isInteger(segment.heightCm) || segment.heightCm < 10 || segment.heightCm % 10) throw new Error('素材または高さが不正です。');
    total += segment.heightCm;
  }
  if (total !== height) throw new Error('素材の高さの合計が開口高さと一致しません。');
}

/** 一覧内でプリセット名を検証する。@param name 入力名 @param others 比較対象の名前 @returns なし */
export function validatePresetName(name: string, others: readonly string[]): void {
  if (typeof name !== 'string' || !name.replace(/[ \u3000]/g, '') || Array.from(name).length > 256) throw new Error('プリセット名を256文字以内で入力してください。');
  if (others.includes(name)) throw new Error('同じ名前のプリセットがあります。');
}
