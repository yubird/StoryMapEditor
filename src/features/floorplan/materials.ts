import type { PlanFixture } from './model.ts';

/** 建具素材の拡張可能な定義。透過率は現在の試作用初期値。 */
export const FIXTURE_MATERIALS = {
  'wood-door': { kind: 'door', name: '木戸', transparency: 0 },
  'shoji-door': { kind: 'door', name: '障子戸', transparency: .5 },
  fusuma: { kind: 'door', name: '襖', transparency: 0 },
  'waist-shoji': { kind: 'door', name: '腰高障子戸', transparency: .5 },
  'earth-door': { kind: 'door', name: '土戸', transparency: 0 },
  'lattice-window': { kind: 'window', name: '格子窓', transparency: .5 },
  'high-window': { kind: 'window', name: '高窓', transparency: .5 },
  'full-shoji-window': { kind: 'window', name: '明障子（全面）', transparency: .5 },
  'low-shoji-window': { kind: 'window', name: '明障子（低腰）', transparency: .5 },
  'high-shoji-window': { kind: 'window', name: '明障子（高腰）', transparency: .5 },
  'low-base-window': { kind: 'window', name: '下地窓（下部）', transparency: .5 },
  'middle-base-window': { kind: 'window', name: '下地窓（中部）', transparency: .5 },
  'musou-window': { kind: 'window', name: '無双窓', transparency: .5 },
  'awning-window': { kind: 'window', name: '突き出し窓', transparency: .5 },
  'wood-gate': { kind: 'gate', name: '木門', transparency: 0 },
} as const;
export type FixtureMaterialId = keyof typeof FIXTURE_MATERIALS;
/** 種類の標準素材IDを返す。@param kind 建具種類 @returns 素材ID */
export function defaultMaterial(kind: PlanFixture['kind']): FixtureMaterialId { return kind === 'door' ? 'wood-door' : kind === 'window' ? 'full-shoji-window' : 'wood-gate'; }
/** 建具種類に対応する選択肢を返す。@param kind 建具種類 @returns 素材ID一覧 */
export function materialIds(kind: PlanFixture['kind']): FixtureMaterialId[] {
  const ids: FixtureMaterialId[] = [];
  for (const id of Object.keys(FIXTURE_MATERIALS) as FixtureMaterialId[]) if (FIXTURE_MATERIALS[id].kind === kind) ids.push(id);
  return ids;
}
/** 素材名から種類に適合する定義IDを返す。@param kind 建具種類 @param name 表示名 @returns 定義ID、未登録ならundefined */
export function materialByName(kind: PlanFixture['kind'], name: string): FixtureMaterialId | undefined {
  for (const id of materialIds(kind)) if (FIXTURE_MATERIALS[id].name === name) return id;
  return kind === 'window' && name === '障子' ? 'full-shoji-window' : undefined;
}
