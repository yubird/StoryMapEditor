/**
 * @file 配置済み建具を保存用の構成に変換する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import { parseFixtureSettings } from './fixture.ts';

/**
 * 間取りデータのオブジェクトを取得する。
 * @param value 保存値
 * @returns オブジェクト
 */
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('間取りデータが不正です。');
  }
  return value as Record<string, unknown>;
}

/**
 * 間取りの全階から編集モデル用の旧表示属性を除き、建具を保存できる形にする。
 * @param value パッケージの間取りJSON
 * @returns 保存用の独立したJSON
 */
export function serializeFixtureFloorplan(value: unknown): Record<string, unknown> {
  const saved = object(structuredClone(value));
  /**
   * 各階の建具を保存形式にする。
   * @param value 階
   * @returns なし
   */
  function visit(value: unknown): void {
    const floor = object(value);
    if (!Array.isArray(floor.fixtures)) {
      throw new Error('建具一覧が不正です。');
    }
    floor.fixtures = floor.fixtures.map(
      /**
       * 一件の建具を保存形式にする。
       * @param value 建具
       * @returns 保存用建具
       */
      value => {
        const fixture = object(value);
        const { kind, ...settings } = parseFixtureSettings(fixture);
        if (typeof fixture.id !== 'string' || typeof fixture.parentId !== 'string' || !fixture.start || !fixture.end) {
          throw new Error('建具のIDまたは座標が不正です。');
        }
        return {
          id: fixture.id,
          parentId: fixture.parentId,
          kind,
          start: fixture.start,
          end: fixture.end,
          ...settings,
        };
      },
    );
    if (floor.basement !== undefined) {
      visit(floor.basement);
    }
    if (floor.upperFloors !== undefined) {
      if (!Array.isArray(floor.upperFloors)) {
        throw new Error('上層階が不正です。');
      }
      for (const upper of floor.upperFloors) {
        visit(upper);
      }
    }
  }
  visit(saved.floorplan);
  return saved;
}
