import { validateFixtureSettings } from '../../features/floorplan/materials.ts';
import { restorePackageFloorplan } from '../../features/persistence/package-file.ts';
import { allFloors } from '../../features/floorplan/floors.ts';
import { objectPlacementIssue } from '../../features/placed-assets/objects.ts';
import type { Floorplan, PlanFixture } from '../../features/floorplan/model.ts';
import type { MapDocument } from '../../models/map.ts';
import { jsonObject, errorMessage } from './json.ts';
import type { ConversionIssue, RemovalTarget } from './protocol.ts';
import { floorplan4To5 } from './format4.ts';

interface SavedFloor { floor: Record<string, unknown>; path: (string | number)[] }

/** 各階の元JSONと、その位置を列挙する。@param value 全階を含む間取り @param path 階の位置 @returns 保存階の一覧 */
function savedFloors(value: unknown, path: (string | number)[] = []): SavedFloor[] {
  const floor = jsonObject(value), result: SavedFloor[] = [{ floor, path }];
  if (floor.basement !== undefined) result.push(...savedFloors(floor.basement, [...path, 'basement']));
  if (floor.upperFloors !== undefined) {
    if (!Array.isArray(floor.upperFloors)) throw new Error('上層階の一覧が不正です。');
    for (let i = 0; i < floor.upperFloors.length; i++) result.push(...savedFloors(floor.upperFloors[i], [...path, 'upperFloors', i]));
  }
  return result;
}

/** 対象IDが同じ階の要素間で一意か調べる。@param floor 保存階 @param id 対象ID @returns 一意ならtrue */
function uniqueElement(floor: Record<string, unknown>, id: unknown): id is string {
  if (typeof id !== 'string' || !id) return false;
  let count = 0;
  for (const field of ['walls', 'objects', 'fixtures', 'pillars', 'rooms', 'stations', 'labels', 'connections']) {
    const values = floor[field]; if (!Array.isArray(values)) continue;
    for (const value of values) if (value && typeof value === 'object' && 'id' in value && value.id === id) count++;
  }
  return count === 1;
}

/** 家具を参照する建物登録があるか調べる。@param root 全階を含む保存間取り @param level 階名 @param id 家具ID @returns 登録に含まれるか */
function registeredObject(root: Record<string, unknown>, level: unknown, id: string): boolean {
  if (!Array.isArray(root.buildings)) return false;
  const number = level === '地下1階' ? '0' : typeof level === 'string' ? level.replace('階', '') : '';
  for (const value of root.buildings) {
    const selection = jsonObject(jsonObject(value).selection), levels = jsonObject(selection.levels), part = levels[number];
    if (part && Array.isArray(jsonObject(part).objects) && (jsonObject(part).objects as unknown[]).includes(id)) return true;
  }
  return false;
}

/** 特定された一要素だけを保存JSONから除去する。@param root 全階を含む保存間取り @param target 除去対象 @returns なし */
export function removeSavedElement(root: unknown, target: RemovalTarget): void {
  let value: unknown = root;
  for (const key of target.floorPath) {
    if (typeof key === 'number') { if (!Array.isArray(value)) throw new Error('除去対象の階を特定できません。'); value = value[key]; }
    else value = jsonObject(value)[key];
  }
  const floor = jsonObject(value), values = floor[target.collection];
  if (!Array.isArray(values) || !uniqueElement(floor, target.id)) throw new Error('除去対象を一意に特定できません。');
  const index = values.findIndex(/** 対象IDを探す。@param item 保存要素 @returns 対象か */ item => jsonObject(item).id === target.id);
  if (index < 0) throw new Error('除去対象がありません。');
  values.splice(index, 1);
}

/** 一つの間取りを調べ、個別に特定できる建具・設置物の問題を列挙する。@param doc 地域モデル @param value 保存間取り @param palettes 保存元パレット @param formatVersion 元データの形式世代 @returns 問題一覧と試験除去後の間取り */
export function diagnoseFloorplan(doc: MapDocument, value: unknown, palettes: unknown, formatVersion = 5): { issues: ConversionIssue[]; repaired: unknown } {
  const repaired = structuredClone(value), root = jsonObject(repaired), issues: ConversionIssue[] = [];
  const floors = savedFloors(root);
  for (const { floor, path } of floors) {
    if (!Array.isArray(floor.fixtures)) throw new Error('建具の一覧が不正です。');
    for (const raw of [...floor.fixtures]) {
      const fixture = jsonObject(raw);
      try {
        if (formatVersion === 4 && fixture.fixtureVersion !== 1) throw new Error('建具の設定形式が不正です。');
        if (formatVersion === 5 && 'fixtureVersion' in fixture) throw new Error('5.0ではfixtureVersionを含めることはできません。');
        const settings = { ...fixture }; delete settings.fixtureVersion;
        validateFixtureSettings(settings as unknown as PlanFixture);
      }
      catch (error) {
        const id = fixture.id, unique = uniqueElement(floor, id);
        const target: RemovalTarget | undefined = unique ? { floorPath: path, collection: 'fixtures', id } : undefined;
        issues.push({ path: '', level: String(floor.level), elementName: `${fixture.kind === 'window' ? '窓' : '戸'}（ID: ${String(id)}）`, message: errorMessage(error), removable: !!target, target, removal: target ? 'この建具1件だけを除去します。壁と間取りは残します。' : undefined });
        if (target) removeSavedElement(root, target);
      }
    }
  }
  let model: Floorplan;
  try { model = restorePackageFloorplan(doc, forValidation(), palettes, true); }
  catch (error) { issues.push({ path: '', message: errorMessage(error), removable: false }); return { issues, repaired }; }
  for (const plan of allFloors(model)) for (const item of plan.objects) {
    const issue = objectPlacementIssue(plan, item); if (!issue || issue.code === 'overlap') continue;
    const saved = floors.find(/** 階名とモデルIDが一致する保存階を探す。@param entry 保存階 @returns 同じ階か */ entry => entry.floor.id === plan.id && entry.floor.level === plan.level);
    const target: RemovalTarget | undefined = saved && uniqueElement(saved.floor, item.id) && !registeredObject(root, plan.level, item.id) ? { floorPath: saved.path, collection: 'objects', id: item.id } : undefined;
    const explanation = !target ? '建物登録への参照やIDを確認する必要があるため、自動除去できません。' : '';
    issues.push({ path: '', level: plan.level, elementName: `${item.kind === 'furniture' ? '家具' : '景観'}「${item.name}」（ID: ${item.id}）`, message: `${issue.message}${explanation}`, removable: !!target, target, removal: target ? 'この設置物1件だけを除去します。床・壁・間取りは残します。' : undefined });
    if (target) removeSavedElement(root, target);
  }
  const remaining = restorePackageFloorplan(doc, forValidation(), palettes, true);
  for (const plan of allFloors(remaining)) for (const item of plan.objects) {
    const issue = objectPlacementIssue(plan, item); if (issue?.code !== 'overlap') continue;
    issues.push({ path: '', level: plan.level, elementName: `${item.kind === 'furniture' ? '家具' : '景観'}「${item.name}」（ID: ${item.id}）`, message: `${issue.message}どちらの要素を残すか判断できないため、自動除去できません。`, removable: false });
  }
  try { restorePackageFloorplan(doc, forValidation(), palettes); }
  catch (error) {
    // 残った不整合は自動除去しない。既に特定した除去不能エラーの重複表示も避ける。
    if (!issues.some(/** 除去不能が既にあるか確認する。@param issue 問題 @returns 除去不能か */ issue => !issue.removable)) issues.push({ path: '', message: errorMessage(error), removable: false });
  }
  return { issues, repaired };
  /** 元の世代に応じた検証用5.0間取りを返す。@param なし @returns 検証用保存間取り */
  function forValidation(): unknown { return formatVersion === 4 ? floorplan4To5(root) : root; }
}
