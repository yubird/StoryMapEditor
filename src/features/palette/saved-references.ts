/** 保存済み地域・間取りにある色参照を調べるための情報。 */
export interface SavedPaletteReference {
  id: string;
  name: string;
  paletteId: string;
}

/**
 * 保存データの対象要素だけから色参照を列挙する。
 * @param value 地域または全階の間取りJSON
 * @param floorplan 間取りならtrue
 * @returns 色参照の一覧
 */
export function savedPaletteReferences(value: unknown, floorplan: boolean): SavedPaletteReference[] {
  const result: SavedPaletteReference[] = [];
  visit(value);
  return result;
  /**
   * 一つの図面と子階の対象要素を確認する。
   * @param raw 図面
   * @returns なし
   */
  function visit(raw: unknown): void {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('色参照の対象データが不正です。');
    }
    const data = raw as Record<string, unknown>;
    for (const field of floorplan ? ['objects', 'stations', 'labels'] : ['facilities', 'labels']) {
      const items = data[field];
      if (items === undefined) {
        continue;
      }
      if (!Array.isArray(items)) {
        throw new Error('色参照の対象一覧が不正です。');
      }
      for (const rawItem of items) {
        if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
          throw new Error('色参照の対象要素が不正です。');
        }
        const item = rawItem as Record<string, unknown>;
        const appearance = item.appearance as Record<string, unknown> | undefined;
        const paletteId = appearance?.paletteId ?? item.paletteId;
        if (paletteId === undefined) {
          continue;
        }
        if (typeof paletteId !== 'string' || typeof item.id !== 'string' || typeof item.name !== 'string') {
          throw new Error('色参照が不正です。');
        }
        result.push({ id: item.id, name: item.name, paletteId });
      }
    }
    if (floorplan && data.basement !== undefined) {
      visit(data.basement);
    }
    if (floorplan && data.upperFloors !== undefined) {
      if (!Array.isArray(data.upperFloors)) {
        throw new Error('上層階が不正です。');
      }
      for (const upper of data.upperFloors) {
        visit(upper);
      }
    }
  }
}

/**
 * 保存済み対象要素の指定色だけを標準色へ置き換える。
 * @param value 地域または全階の間取りJSON
 * @param floorplan 間取りならtrue
 * @param removed 削除する色ID
 * @param standard 標準色ID
 * @returns 参照を変更したか
 */
export function replaceSavedPaletteReferences(
  value: unknown,
  floorplan: boolean,
  removed: ReadonlySet<string>,
  standard: string,
): boolean {
  savedPaletteReferences(value, floorplan);
  return visit(value as Record<string, unknown>);
  /**
   * 検証済み図面の参照を置換する。
   * @param data 図面
   * @returns 変更したか
   */
  function visit(data: Record<string, unknown>): boolean {
    let changed = false;
    for (const field of floorplan ? ['objects', 'stations', 'labels'] : ['facilities', 'labels']) {
      for (const item of (data[field] ?? []) as Record<string, unknown>[]) {
        const target = (item.appearance ?? item) as Record<string, unknown>;
        if (typeof target.paletteId === 'string' && removed.has(target.paletteId)) {
          target.paletteId = standard;
          changed = true;
        }
      }
    }
    if (floorplan && data.basement) {
      changed = visit(data.basement as Record<string, unknown>) || changed;
    }
    if (floorplan) {
      for (const upper of (data.upperFloors ?? []) as Record<string, unknown>[]) {
        changed = visit(upper) || changed;
      }
    }
    return changed;
  }
}
