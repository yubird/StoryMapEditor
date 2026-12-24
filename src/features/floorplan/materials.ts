import type { PlanFixture } from './model.ts';

/** 戸の構造と窓の処理。透過率は将来の採光計算に向けた暫定値。 */
export const FIXTURE_MATERIALS = {
  'wood-door': {
    kind: 'door',
    name: '木戸',
    transparency: 0,
    description: '板張りの戸。明かりや視線をほぼ通しません。',
  },
  'shoji-door': {
    kind: 'door',
    name: '障子戸',
    transparency: 0.5,
    description: '明障子を主体とする屋内向きの戸。柔らかく明かりを通し、視線を遮ります。',
  },
  fusuma: {
    kind: 'door',
    name: '襖',
    transparency: 0,
    description: '明かりをほぼ通さない屋内向きの戸。多少の遮音性を持ちます。',
  },
  'lattice-door': {
    kind: 'door',
    name: '格子戸',
    transparency: 0.5,
    description: '格子を組んだ戸。明かりや風を通し、視線は遮りにくい造りです。',
  },
  'bamboo-door': {
    kind: 'door',
    name: '竹戸',
    transparency: 0.5,
    description: '竹を組んだ軽い戸。庭や簡易な仕切り向きです。',
  },
  'iron-door': {
    kind: 'door',
    name: '鉄板張り戸',
    transparency: 0,
    description: '木製の戸を鉄板で覆ったもの。堅牢さを重視する場所向きです。',
  },
  'earth-door': {
    kind: 'door',
    name: '土戸',
    transparency: 0,
    description: '土・漆喰で覆った戸。防火を重視する蔵などに向きます。',
  },
  opening: { kind: 'door', name: '扉なし', transparency: 1, description: '戸で塞がない開口部です。' },
  'open-window': {
    kind: 'window',
    name: 'なし',
    transparency: 1,
    description: '格子や障子で塞がない開口部。札や荷の受け渡し窓口などに使います。閉鎖用の板戸を別途付けられます。',
  },
  'lattice-window': {
    kind: 'window',
    name: '格子',
    transparency: 0.5,
    description: '格子の隙間から明かりや風を通します。',
  },
  'shoji-window': {
    kind: 'window',
    name: '障子',
    transparency: 0.5,
    description: '柔らかく明かりを通し、視線を遮ります。',
  },
  'musou-window': {
    kind: 'window',
    name: '無双',
    transparency: 0.5,
    description: '板をずらして隙間を開閉し、明かりや風を調整する構造です。',
  },
} as const;
export type FixtureMaterialId = keyof typeof FIXTURE_MATERIALS;
/**
 * 種類の標準設定を返す。
 * @param kind 戸または窓
 * @returns 素材ID
 */
export function defaultMaterial(kind: PlanFixture['kind']): FixtureMaterialId {
  return kind === 'door' ? 'wood-door' : 'lattice-window';
}
/**
 * 種類に対応する設定候補を返す。
 * @param kind 建具種類
 * @returns 素材ID一覧
 */
export function materialIds(kind: PlanFixture['kind']): FixtureMaterialId[] {
  const result: FixtureMaterialId[] = [];
  for (const id of Object.keys(FIXTURE_MATERIALS) as FixtureMaterialId[]) {
    if (FIXTURE_MATERIALS[id].kind === kind) {
      result.push(id);
    }
  }
  return result;
}
/**
 * 表示名から設定IDを求める。
 * @param kind 建具種類
 * @param name 表示名
 * @returns IDまたは未定義
 */
export function materialByName(kind: PlanFixture['kind'], name: string): FixtureMaterialId | undefined {
  for (const id of materialIds(kind)) {
    if (FIXTURE_MATERIALS[id].name === name) {
      return id;
    }
  }
  return undefined;
}
/**
 * 選択した構造と寸法を正規化する。不要になった種類固有の属性は残さない。
 * @param fixture 元建具
 * @param id 選択する素材ID
 * @returns 正規化済み建具
 */
export function configureFixture(fixture: PlanFixture, id: FixtureMaterialId): PlanFixture {
  const material = FIXTURE_MATERIALS[id];
  if (material.kind !== fixture.kind) {
    throw new Error('建具種類と素材が一致しません。');
  }
  const { waistHeightCm, sillHeightCm, openingHeightCm, shutters, ...base } = fixture;
  return {
    ...base,
    materialId: id,
    material: material.name,
    transparency: material.transparency,
    ...(fixture.kind === 'window'
      ? { sillHeightCm: sillHeightCm ?? 80, openingHeightCm: openingHeightCm ?? 60, shutters: shutters ?? true }
      : id === 'shoji-door'
        ? { waistHeightCm: waistHeightCm ?? 20 }
        : {}),
  };
}
/**
 * 新形式の種類固有設定と窓上端を検証する。
 * @param fixture 建具
 * @returns なし
 * @throws 不正な寸法・属性の場合
 */
export function validateFixtureSettings(fixture: PlanFixture): void {
  if ('fixtureVersion' in fixture) {
    throw new Error('5.0ではfixtureVersionを含めることはできません。');
  }
  if (fixture.kind === 'window') {
    if (
      !Number.isInteger(fixture.sillHeightCm) ||
      fixture.sillHeightCm! < 0 ||
      fixture.sillHeightCm! % 20 ||
      ![30, 60, 120].includes(fixture.openingHeightCm!) ||
      fixture.sillHeightCm! + fixture.openingHeightCm! > 220 ||
      typeof fixture.shutters !== 'boolean' ||
      fixture.waistHeightCm !== undefined
    ) {
      throw new Error('窓の高さ・開口高さは上端220cm以内に設定してください。');
    }
  } else if (
    fixture.sillHeightCm !== undefined ||
    fixture.openingHeightCm !== undefined ||
    fixture.shutters !== undefined ||
    (fixture.materialId === 'shoji-door'
      ? ![20, 40, 70].includes(fixture.waistHeightCm!)
      : fixture.waistHeightCm !== undefined)
  ) {
    throw new Error('戸の詳細設定が不正です。');
  }
}
