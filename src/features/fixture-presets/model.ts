/** 木材の並びと絞り込みに使う色名。 */
export const WOOD_COLORS = ['白木', '赤茶', '焦茶', '墨黒'] as const;
export type WoodColor = (typeof WOOD_COLORS)[number];

// 各色の保存IDを明記し、従来の9点も同じ一覧で管理する。
const woodShapes = {
  boards: {
    name: '木板',
    description: '縦に張った板。',
    ids: { 白木: 'wood', 赤茶: 'wood-oiled', 焦茶: 'wood-dark-brown', 墨黒: 'wood-black' },
  },
  horizontal: {
    name: '横板',
    description: '横向きの目地。',
    ids: {
      白木: 'wood-horizontal',
      赤茶: 'wood-horizontal-red-brown',
      焦茶: 'wood-horizontal-dark-brown',
      墨黒: 'wood-horizontal-black',
    },
  },
  panel: {
    name: '框組み板',
    description: '一枚の鏡板を浅く落とし込んだ面取り。',
    ids: { 白木: 'wood-panel-natural', 赤茶: 'wood-panel', 焦茶: 'wood-panel-dark-brown', 墨黒: 'wood-panel-black' },
  },
  banded: {
    name: '補強入り木板',
    description: '帯鉄と鋲で補強した板。',
    ids: {
      白木: 'wood-banded',
      赤茶: 'wood-banded-red-brown',
      焦茶: 'wood-banded-dark-brown',
      墨黒: 'wood-banded-black',
    },
  },
  peep: {
    name: '格子窓付き木板',
    description: '上寄りの格子窓。',
    ids: { 白木: 'wood-peep', 赤茶: 'wood-peep-red-brown', 焦茶: 'wood-peep-dark-brown', 墨黒: 'wood-peep-black' },
  },
  bandedPeep: {
    name: '補強・格子窓付き木板',
    description: '帯鉄と鋲で補強し、上寄りに格子窓を付けた板。',
    ids: {
      白木: 'wood-banded-peep',
      赤茶: 'wood-banded-peep-red-brown',
      焦茶: 'wood-banded-peep-dark-brown',
      墨黒: 'wood-banded-peep-black',
    },
  },
  studded: {
    name: '鋲付き木板',
    description: '縦板に小さな黒い鋲を2列。',
    ids: {
      白木: 'wood-studded-natural',
      赤茶: 'wood-studded',
      焦茶: 'wood-studded-dark-brown',
      墨黒: 'wood-studded-black',
    },
  },
  strapped: {
    name: '帯鉄付き木板',
    description: '縦板に帯鉄と黒い鋲。',
    ids: {
      白木: 'wood-strapped-natural',
      赤茶: 'wood-strapped',
      焦茶: 'wood-strapped-dark-brown',
      墨黒: 'wood-strapped-black',
    },
  },
} as const;
export type WoodShape = keyof typeof woodShapes;
export type WoodMaterialId = (typeof woodShapes)[WoodShape]['ids'][WoodColor];

/**
 * 格子窓のある形状だけ光と風を通し、形状内の全色で同じ性質を持たせる。
 * @param shape 木材の形状
 * @param color 木部の色
 * @returns 素材の表示名と特性
 */
function woodMaterial(shape: WoodShape, color: WoodColor) {
  const row = woodShapes[shape];
  const peep = shape === 'peep' || shape === 'bandedPeep';
  const name = row.name + '（' + color + (shape === 'studded' ? '・2列' : '') + '）';
  return {
    category: '木材',
    shape,
    color,
    name,
    light: peep ? 0.1 : 0,
    diffusion: peep ? 'low' : 'none',
    wind: peep ? 0.1 : 0,
    splittable: true,
    description: name + '。' + row.description,
  } as const;
}

const woodMaterials = {} as Record<WoodMaterialId, ReturnType<typeof woodMaterial>>;
for (const shape of Object.keys(woodShapes) as WoodShape[]) {
  for (const color of WOOD_COLORS) {
    woodMaterials[woodShapes[shape].ids[color]] = woodMaterial(shape, color);
  }
}

/** 建具プリセットで共有する素材と将来の計算向けの概算値。 */
export const MATERIALS = {
  ...woodMaterials,
  shoji: {
    category: '障子',
    name: '障子',
    light: 0.4,
    diffusion: 'high',
    wind: 0,
    splittable: true,
    description: '障子紙が光を柔らかく通す面。',
  },
  'lattice-shoji': {
    category: '障子',
    name: '格子付き障子',
    light: 0.3,
    diffusion: 'high',
    wind: 0,
    splittable: true,
    description: '格子の意匠がある障子。',
  },
  'shoji-horizontal': {
    category: '障子',
    name: '横繁障子',
    light: 0.4,
    diffusion: 'high',
    wind: 0,
    splittable: true,
    description: '横繁障子。横桟を密に配置。',
  },
  'shoji-glass': {
    category: '障子',
    name: 'ガラス入り障子',
    light: 0.4,
    diffusion: 'high',
    wind: 0,
    splittable: true,
    description: 'ガラス入り障子。細い組子。',
  },
  'shoji-round': {
    category: '障子',
    name: '丸窓付き障子',
    light: 0.4,
    diffusion: 'high',
    wind: 0,
    splittable: true,
    description: '丸窓付き障子。細い組子。',
  },
  'shoji-diamond': {
    category: '障子',
    name: '菱組み障子',
    light: 0.4,
    diffusion: 'high',
    wind: 0,
    splittable: true,
    description: '菱組み障子。斜めに交差する組子。',
  },
  fusuma: {
    category: '襖紙',
    name: '襖紙',
    light: 0,
    diffusion: 'none',
    wind: 0,
    splittable: true,
    description: '無地の襖紙。紙の繊維だけを残す。',
  },
  'fusuma-mountain': {
    category: '襖紙',
    name: '遠山の襖紙',
    light: 0,
    diffusion: 'none',
    wind: 0,
    splittable: true,
    description: '淡い遠山と霞を描いた襖紙。',
  },
  'fusuma-gold': {
    category: '襖紙',
    name: '金砂子の襖紙',
    light: 0,
    diffusion: 'none',
    wind: 0,
    splittable: true,
    description: '金砂子の襖紙。対角に流れる金箔。',
  },
  'fusuma-bamboo': {
    category: '襖紙',
    name: '笹の襖紙',
    light: 0,
    diffusion: 'none',
    wind: 0,
    splittable: true,
    description: '笹の襖紙。下端から伸びる笹。',
  },
  'fusuma-wave': {
    category: '襖紙',
    name: '青海波の襖紙',
    light: 0,
    diffusion: 'none',
    wind: 0,
    splittable: true,
    description: '青海波の襖紙。下半分に波紋。',
  },
  'fusuma-plum': {
    category: '襖紙',
    name: '梅の襖紙',
    light: 0,
    diffusion: 'none',
    wind: 0,
    splittable: true,
    description: '梅の襖紙。枝と紅白の花。',
  },
  'fusuma-grass': {
    category: '襖紙',
    name: '若草ぼかしの襖紙',
    light: 0,
    diffusion: 'none',
    wind: 0,
    splittable: true,
    description: '若草ぼかしの襖紙。下部に淡い若草色のぼかし。',
  },
  'fusuma-pink': {
    category: '襖紙',
    name: '薄紅ぼかしの襖紙',
    light: 0,
    diffusion: 'none',
    wind: 0,
    splittable: true,
    description: '薄紅ぼかしの襖紙。下部に淡い薄紅のぼかし。',
  },
  lattice: {
    category: '格子・通風',
    name: '格子',
    light: 0.8,
    diffusion: 'low',
    wind: 0.8,
    splittable: true,
    description: '隙間のある格子。',
  },
  'lattice-fine': {
    category: '格子・通風',
    name: '細格子',
    light: 0.55,
    diffusion: 'low',
    wind: 0.55,
    splittable: true,
    description: '細格子。密な細い縦桟。',
  },
  bamboo: {
    category: '格子・通風',
    name: '竹組み',
    light: 0.2,
    diffusion: 'low',
    wind: 0.2,
    splittable: true,
    description: '薄茶色の竹を細い紐で留めた面。',
  },
  'bamboo-amber': {
    category: '格子・通風',
    name: '竹組み（飴色）',
    light: 0.2,
    diffusion: 'low',
    wind: 0.2,
    splittable: true,
    description: '飴色の竹を細い紐で留めた面。',
  },
  komai: {
    category: '格子・通風',
    name: '小舞（下地窓）',
    light: 0.7,
    diffusion: 'low',
    wind: 0.7,
    splittable: false,
    description: '竹や葦を組んだ下地窓の意匠。',
  },
  'awning-board': {
    category: '格子・通風',
    name: '突き上げ板',
    blocksHandle: true,
    light: 0.5,
    diffusion: 'none',
    wind: 0.5,
    splittable: true,
    description: '左右の木の棒で半開きに支えた板戸。窓専用・取っ手不可。',
  },
  muso: {
    category: '格子・通風',
    name: '無双板',
    blocksHandle: true,
    light: 0.2,
    diffusion: 'low',
    wind: 0.2,
    splittable: true,
    description: '板をずらして隙間を調整する意匠。',
  },
  'louver': {
    category: '格子・通風',
    name: '鎧板',
    light: 0.1,
    diffusion: 'low',
    wind: 0.35,
    splittable: true,
    description: '鎧板。傾いた横羽根と影。',
  },
  glass: {
    category: 'ガラス',
    name: 'ガラス',
    light: 0.75,
    diffusion: 'low',
    wind: 0,
    splittable: true,
    description: '透明なガラスの面。',
  },
  'frosted-glass': {
    category: 'ガラス',
    name: 'すりガラス',
    light: 0.6,
    diffusion: 'high',
    wind: 0,
    splittable: true,
    description: '光を柔らかく通すすりガラスの面。',
  },
  'lattice-glass': {
    category: 'ガラス',
    name: '格子付きガラス',
    light: 0.6,
    diffusion: 'low',
    wind: 0,
    splittable: true,
    description: '格子の意匠があるガラス面。',
  },
  'glass-reeded': {
    category: 'ガラス',
    name: '縦縞ガラス',
    light: 0.6,
    diffusion: 'high',
    wind: 0,
    splittable: true,
    description: '縦縞ガラス。縦筋の屈折。',
  },
  'stained-glass': {
    category: 'ガラス',
    name: 'ステンドグラス',
    blocksHandle: true,
    light: 0.6,
    diffusion: 'high',
    wind: 0,
    splittable: true,
    description: '菱形の色ガラスを鉛線でつないだ面。',
  },
  'glass-wired': {
    category: 'ガラス',
    name: '網入りガラス',
    light: 0.7,
    diffusion: 'low',
    wind: 0,
    splittable: true,
    description: '網入りガラス。斜めの金属線。',
  },
  plaster: {
    category: '金属・塗り',
    name: '漆喰',
    light: 0,
    diffusion: 'none',
    wind: 0,
    splittable: false,
    description: '鏝跡を残した白い漆喰の面。',
  },
  'plaster-corners': {
    category: '金属・塗り',
    name: '漆喰（隅金具付き）',
    light: 0,
    diffusion: 'none',
    wind: 0,
    splittable: false,
    description: '白い漆喰の四隅に黒い飾り金具。',
  },
  iron: {
    category: '金属・塗り',
    name: '鉄板',
    light: 0,
    diffusion: 'none',
    wind: 0,
    splittable: true,
    description: '継ぎ目と赤錆のある黒褐色の鉄板。',
  },
  'iron-banded': {
    category: '金属・塗り',
    name: '補強入り鉄板',
    light: 0,
    diffusion: 'none',
    wind: 0,
    splittable: true,
    description: '黒褐色の鉄板に横帯と丸頭の鋲。',
  },
  'iron-grille': {
    category: '金属・塗り',
    name: '鉄格子',
    light: 0.8,
    diffusion: 'low',
    wind: 0.8,
    splittable: true,
    description: '鉄の格子越しに光と風を通す面。',
  },
  mesh: {
    category: '金属・塗り',
    name: '網',
    light: 0.4,
    diffusion: 'low',
    wind: 0.3,
    splittable: true,
    description: '細かい網目の面。',
  },
  open: {
    category: '開放・光線',
    name: '開放',
    light: 1,
    diffusion: 'none',
    wind: 1,
    splittable: true,
    description: '開口部が開放されている状態。',
  },
  'beam-fade': {
    category: '開放・光線',
    name: '光線（減衰）',
    light: 1,
    diffusion: 'none',
    wind: 1,
    splittable: true,
    description: '光線（減衰）。下端に近づくにつれて光が薄れ、消える。',
  },
  'beam-steady': {
    category: '開放・光線',
    name: '光線（均一）',
    light: 1,
    diffusion: 'none',
    wind: 1,
    splittable: true,
    description: '光線（均一）。下端まで同じ明るさで光線が続く。',
  },
} as const;

export type FixtureKind = 'door' | 'window';
export type MaterialId = keyof typeof MATERIALS;

/**
 * 素材一覧・ドロップ・読み込みに共通の戸窓制約を判定する。
 * @param kind 建具種類
 * @param id 素材ID
 * @returns この建具で使用できる素材か
 */
export function allowsMaterial(kind: FixtureKind, id: string): id is MaterialId {
  return Object.hasOwn(MATERIALS, id) && (kind === 'window' || (id !== 'komai' && id !== 'awning-board'));
}

export interface Segment {
  materialId: MaterialId;
  heightCm: number;
}
export const HANDLES = {
  round: { name: '丸引手', width: 8, height: 8, placement: 'face' },
  square: { name: '角引手', width: 8, height: 8, placement: 'face' },
  boat: { name: '舟底引手', width: 5, height: 14, placement: 'frame' },
  'wood-pull': { name: '木製棒引手', width: 4, height: 24, placement: 'face' },
  inset: { name: '長方形引手', width: 6, height: 14, placement: 'frame' },
  'deep-inset': { name: '大型角引手', width: 16, height: 30, placement: 'face' },
  ring: { name: '輪取っ手', width: 12, height: 16, placement: 'face' },
  knob: { name: '丸ドアノブ', width: 9, height: 9, placement: 'face' },
  lever: { name: 'レバーハンドル', width: 16, height: 8, placement: 'face' },
  bar: { name: '縦棒ハンドル', width: 6, height: 22, placement: 'face' },
  'recessed-pull': { name: '角型掘込ハンドル', width: 18, height: 28, placement: 'face' },
  sensor: { name: 'タッチセンサー', width: 9, height: 15, placement: 'face' },
} as const satisfies Record<string, { name: string; width: number; height: number; placement: 'face' | 'frame' }>;
export type Handle = { id: keyof typeof HANDLES; side: 'left' | 'right' };
export type Configuration = {
  handle?: Handle;
  fitToCeiling?: boolean;
  sillHeightCm: number;
  openingHeightCm: number;
} & ({ treatment: 'opening' } | { treatment: 'materials'; segments: Segment[] });
export interface Preset {
  /** 天井に追従する戸の入力実寸の基準。配置済みの建具にはコピーしない。 */
  referenceCeilingHeightCm?: number;
  id: string;
  name: string;
  configuration: Configuration;
}
export interface PresetCollection {
  doors: Preset[];
  windows: Preset[];
}

/**
 * 取っ手の中心を開口上端から測る。
 * @param height 開口高
 * @returns 中心位置（cm）
 */
export function handleCenter(height: number): number {
  return height / 2;
}

/**
 * 建具全体に取っ手を付けられなくする素材を上段から探す。
 * @param config 建具設定
 * @returns 最初の該当素材のID。制限がなければundefined
 */
export function handleBlockingMaterial(config: Configuration): MaterialId | undefined {
  if (config.treatment !== 'materials') {
    return undefined;
  }
  for (const { materialId } of config.segments) {
    const material = MATERIALS[materialId];
    if ('blocksHandle' in material && material.blocksHandle) {
      return materialId;
    }
  }
}

/**
 * 建具全体の素材制約と台座への開放段の重なりを判定する。
 * @param config 建具設定
 * @param id 取っ手ID
 * @returns 取り付け可能なら真
 */
export function canMountHandle(config: Configuration, id: Handle['id']): boolean {
  if (config.treatment !== 'materials' || !Object.hasOwn(HANDLES, id) || handleBlockingMaterial(config)) {
    return false;
  }
  const center = handleCenter(config.openingHeightCm);
  const radius = HANDLES[id].height / 2;
  let top = 0;
  for (const segment of config.segments) {
    const bottom = top + segment.heightCm;
    if (segment.materialId === 'open' && top < center + radius && bottom > center - radius) {
      return false;
    }
    top = bottom;
  }
  return true;
}

/**
 * 固定プリセットには表示用の名称を返す。
 * @param preset プリセット
 * @returns 表示名
 */
export function presetDisplayName(preset: Preset): string {
  return preset.name;
}

/**
 * 固定初期プリセットを新しい独立したデータとして返す。
 * @param なし
 * @returns 初期一覧
 */
export function defaultPresets(): PresetCollection {
  return {
    doors: [
      {
        id: 'default-door',
        name: '標準的な木戸',
        configuration: {
          sillHeightCm: 0,
          openingHeightCm: 180,
          treatment: 'materials',
          segments: [{ materialId: 'wood', heightCm: 180 }],
          handle: { id: 'wood-pull', side: 'right' },
        },
      },
    ],
    windows: [
      {
        id: 'default-window',
        name: '標準的な格子窓',
        configuration: {
          sillHeightCm: 80,
          openingHeightCm: 60,
          treatment: 'materials',
          segments: [{ materialId: 'lattice', heightCm: 60 }],
        },
      },
    ],
  };
}

export const FIXTURE_CEILING_HEIGHT_CM = 220;

export const MIN_CEILING_CM = 200;
export const MAX_CEILING_CM = 300;

/**
 * 登録する天井高を検証する。
 * @param value 天井高
 * @returns 整数cmの高さ
 */
export function ceilingHeight(value: unknown = FIXTURE_CEILING_HEIGHT_CM): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value % 10 ||
    value < MIN_CEILING_CM ||
    value > MAX_CEILING_CM
  ) {
    throw new Error('天井高は200〜300cmの10cm刻みで指定してください。');
  }
  return value;
}

/**
 * プリセットの編集と読込で、明示された基準天井高に同じ制約を適用する。
 * @param door 基準高を保存できる形式の戸か
 * @param config 開口の設定
 * @param value 指定された基準高
 * @returns 検証済みの基準天井高
 */
export function referenceCeilingHeight(door: boolean, config: Configuration, value: unknown): number {
  if (!door || config.fitToCeiling === false || value === undefined) {
    throw new Error('基準天井高を指定できるのは天井に追従する戸のプリセットだけです。');
  }
  return ceilingHeight(value);
}

/**
 * 現在の寸法を別の天井高に換算し、端数を素材境界で配分する。
 * @param kind 建具の種類
 * @param config 元の実寸
 * @param target 設置先天井高
 * @param source 元の天井高
 * @returns 換算後の実寸
 */
export function scaleConfiguration(
  kind: FixtureKind,
  config: Configuration,
  target: number,
  source = FIXTURE_CEILING_HEIGHT_CM,
): Configuration {
  const result = structuredClone(config);
  /**
   * 寸法を比率換算して10cmに丸める。
   * @param cm 元の寸法
   * @returns 換算寸法
   */
  function scale(cm: number): number {
    return Math.round((cm * target) / source / 10) * 10;
  }
  const count = config.treatment === 'materials' ? config.segments.length : 0;
  result.openingHeightCm = Math.min(
    target,
    Math.max(kind === 'door' ? 60 : 30, count > 1 ? count * 30 : 0, scale(config.openingHeightCm)),
  );
  result.sillHeightCm = Math.min(target - result.openingHeightCm, scale(config.sillHeightCm));
  if (result.treatment === 'materials') {
    let original = 0;
    let previous = 0;
    for (const [i, segment] of result.segments.entries()) {
      original += segment.heightCm;
      const remaining = count - i - 1;
      const boundary = remaining
        ? Math.min(result.openingHeightCm - remaining * 10, Math.max(previous + 10, scale(original)))
        : result.openingHeightCm;
      segment.heightCm = boundary - previous;
      previous = boundary;
    }
  }
  return result;
}

/**
 * プリセットの追従指定から配置時の実寸を求める。
 * @param kind 種類
 * @param config プリセット
 * @param target 設置先天井高。塀の戸はnull
 * @param reference 戸の基準天井高
 * @returns 独立した実寸設定
 */
export function presetDimensions(
  kind: FixtureKind,
  config: Configuration,
  target: number | null,
  reference?: number,
): Configuration {
  if (target === null || config.fitToCeiling === false) {
    return structuredClone(config);
  }
  return scaleConfiguration(
    kind,
    config,
    target,
    kind === 'door' ? ceilingHeight(reference) : FIXTURE_CEILING_HEIGHT_CM,
  );
}

/** 屋外の壁と塀を区別するため、天井の有無と親の種類を別々に扱う。 */
export interface FixtureSite {
  ceilingHeightCm?: number | null;
  fence?: boolean;
}

/**
 * 設置先ごとにプリセットを実寸へ変換する。屋外の壁は従来の換算基準を使う。
 * @param kind 戸または窓
 * @param preset 適用するプリセット
 * @param site 設置先
 * @returns 確認画面と配置で共用する実寸
 */
export function placementDimensions(kind: FixtureKind, preset: Preset, site: FixtureSite): Configuration {
  const target = kind === 'door' && site.fence ? null : (site.ceilingHeightCm ?? FIXTURE_CEILING_HEIGHT_CM);
  return presetDimensions(kind, preset.configuration, target, preset.referenceCeilingHeightCm);
}

/**
 * プリセット編集では追従する戸にも入力実寸の上限を使う。
 * @param kind 戸または窓
 * @param config 入力した設定
 * @returns なし
 */
export function validatePresetConfiguration(kind: FixtureKind, config: Configuration): void {
  validateConfiguration(kind, config, kind === 'door' ? MAX_CEILING_CM : undefined);
}

/**
 * 開口と素材の組み合わせが建具種類の制約に合うか検証する。
 * @param kind 戸または窓
 * @param config 設定
 * @param windowTopLimit 保存形式に応じた窓上端の上限
 * @returns なし
 */
export function validateConfiguration(
  kind: FixtureKind,
  config: Configuration,
  windowTopLimit = config.fitToCeiling === false ? MAX_CEILING_CM : FIXTURE_CEILING_HEIGHT_CM,
): void {
  const { sillHeightCm: sill, openingHeightCm: height } = config;
  if (
    !Number.isInteger(sill) ||
    !Number.isInteger(height) ||
    sill < 0 ||
    sill % 10 ||
    height % 10 ||
    height < (kind === 'door' ? 60 : 30) ||
    (kind === 'door' && sill !== 0) ||
    sill + height > windowTopLimit
  ) {
    throw new Error('開口部の高さが不正です。');
  }
  if ('handle' in config) {
    const handle = config.handle;
    if (!handle || !Object.hasOwn(HANDLES, handle.id) || !['left', 'right'].includes(handle.side)) {
      throw new Error('取っ手の設定が不正です。');
    }
    if (config.treatment !== 'materials') {
      throw new Error('開口に取っ手は指定できません。');
    }
  }
  if (config.treatment === 'opening') {
    if ('segments' in config) {
      throw new Error('素材なしの開口に素材は指定できません。');
    }
    return;
  }
  if (
    config.treatment !== 'materials' ||
    !Array.isArray(config.segments) ||
    config.segments.length < 1 ||
    config.segments.length > 3 ||
    (config.segments.length > 1 && height < config.segments.length * 30)
  ) {
    throw new Error('素材の分割数が不正です。');
  }
  let total = 0;
  for (const segment of config.segments) {
    if (
      !allowsMaterial(kind, segment.materialId) ||
      (config.segments.length > 1 && !MATERIALS[segment.materialId].splittable) ||
      !Number.isInteger(segment.heightCm) ||
      segment.heightCm < 10 ||
      segment.heightCm % 10
    ) {
      throw new Error('素材または高さが不正です。');
    }
    total += segment.heightCm;
  }
  if (config.handle && !canMountHandle(config, config.handle.id)) {
    throw new Error('この素材の組み合わせに取っ手は設置できません。');
  }
  if (total !== height) {
    throw new Error('素材の高さの合計が開口高さと一致しません。');
  }
}

/**
 * 一覧内でプリセット名を検証する。
 * @param name 入力名
 * @param others 比較対象の名前
 * @returns なし
 */
export function validatePresetName(name: string, others: readonly string[]): void {
  if (typeof name !== 'string' || !name.replace(/[ \u3000]/g, '') || Array.from(name).length > 256) {
    throw new Error('プリセット名を256文字以内で入力してください。');
  }
  if (others.includes(name)) {
    throw new Error('同じ名前のプリセットがあります。');
  }
}

/** 公開済みのv12.0・v13.0・v13.1で保存できる素材。 */
export const LEGACY_MATERIAL_IDS: ReadonlySet<string> = new Set<MaterialId>([
  'wood',
  'shoji',
  'fusuma',
  'lattice',
  'lattice-shoji',
  'bamboo',
  'komai',
  'iron',
  'plaster',
  'muso',
  'glass',
  'frosted-glass',
  'mesh',
  'lattice-glass',
  'open',
  'iron-grille',
  'stained-glass',
]);
