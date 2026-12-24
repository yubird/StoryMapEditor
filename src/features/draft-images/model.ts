export type DraftTarget = { target: 'world'; targetId?: never } | { target: 'region' | 'floorplan'; targetId: string };
export type DraftPlacement = DraftTarget & {
  imageId: string;
  visible: boolean;
  x: number;
  y: number;
  baseWidth: number;
  scale: number;
  rotation: number;
  opacity: number;
};
export interface DraftImages {
  images: { id: string; name: string }[];
  placements: DraftPlacement[];
}

/**
 * 同じ図面を指すか判定する。
 * @param a 割り当て
 * @param b 対象
 * @returns 一致するか
 */
export function sameTarget(a: DraftTarget, b: DraftTarget): boolean {
  return a.target === b.target && a.targetId === b.targetId;
}

/**
 * 図面中央に収まる初期配置を作る。
 * @param target 図面
 * @param imageId 登録ID
 * @param grid 図面寸法
 * @param image 元画像
 * @returns 初期配置
 */
export function fitDraft(
  target: DraftTarget,
  imageId: string,
  grid: { cols: number; rows: number },
  image: { width: number; height: number },
): DraftPlacement {
  const baseWidth = Math.min(grid.cols, (grid.rows * image.width) / image.height);
  return {
    ...target,
    imageId,
    visible: true,
    baseWidth,
    scale: 1,
    rotation: 0,
    opacity: 30,
    x: (grid.cols - baseWidth) / 2,
    y: (grid.rows - (baseWidth * image.height) / image.width) / 2,
  };
}

/**
 * 作品に含められる単一行の別名か調べる。
 * @param name 別名
 * @returns 有効か
 */
export function validDraftName(name: unknown): name is string {
  return typeof name === 'string' && !!name.trim() && name.length <= 300 && !/[\r\n\u2028\u2029]/.test(name);
}

/**
 * 下書き専用オブジェクトのキーを照合する。
 * @param value 入力
 * @param keys 必須項目
 * @returns すべて過不足なく持つか
 */
function exact(value: unknown, keys: string[]): boolean {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every(
      /**
       * 自身の項目を確認する。
       * @param key 項目
       * @returns 存在するか
       */
      key => Object.hasOwn(value, key),
    )
  );
}

export type DraftField = 'imageId' | 'position' | 'baseWidth' | 'visible' | 'scale' | 'rotation' | 'opacity';
export type DraftIssue = { diagram: DraftTarget; fields: DraftField[] };

/**
 * 端末上の画像に依存しない配置の不正項目を列挙する。
 * @param p 検査する配置
 * @param ids 作品の画像一覧にあるID
 * @returns 不正な項目
 */
export function invalidDraftFields(p: DraftPlacement, ids: ReadonlySet<string>): DraftField[] {
  const fields: DraftField[] = [];
  if (!ids.has(p.imageId)) {
    fields.push('imageId');
  }
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
    fields.push('position');
  }
  const widthValid = Number.isFinite(p.baseWidth) && p.baseWidth > 0;
  if (!widthValid) {
    fields.push('baseWidth');
  }
  if (typeof p.visible !== 'boolean') {
    fields.push('visible');
  }
  if (
    !Number.isFinite(p.scale) ||
    p.scale <= 0 ||
    p.scale > 10 ||
    (widthValid && !Number.isFinite(p.scale * p.baseWidth))
  ) {
    fields.push('scale');
  }
  if (!Number.isInteger(p.rotation) || p.rotation < 0 || p.rotation > 359) {
    fields.push('rotation');
  }
  if (!Number.isInteger(p.opacity) || p.opacity < 20 || p.opacity > 70 || p.opacity % 5) {
    fields.push('opacity');
  }
  return fields;
}

/**
 * 一覧と図面の一意性を検証し、特定できる図面ごとの問題を返す。
 * @param value 下書き項目
 * @param regions 地域別の間取り目録
 * @param floors 作品内の間取りID
 * @returns 不正な配置の一覧
 */
export function inspectDraftImages(
  value: unknown,
  regions: ReadonlyMap<string, readonly string[]>,
  floors: ReadonlySet<string>,
): DraftIssue[] {
  const issues: DraftIssue[] = [];
  const data = value as DraftImages;
  if (
    !exact(value, ['images', 'placements']) ||
    !Array.isArray(data.images) ||
    !data.images.length ||
    !Array.isArray(data.placements)
  ) {
    throw new Error('下書き画像の一覧が不正です。');
  }
  const ids = new Set<string>();
  const targets = new Set<string>();
  for (const item of data.images) {
    if (
      !exact(item, ['id', 'name']) ||
      typeof item.id !== 'string' ||
      !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(item.id) ||
      ids.has(item.id) ||
      !validDraftName(item.name)
    ) {
      throw new Error('下書き画像のIDまたは別名が不正です。');
    }
    ids.add(item.id);
  }
  for (const p of data.placements) {
    const keys = ['target', 'imageId', 'visible', 'x', 'y', 'baseWidth', 'scale', 'rotation', 'opacity'];
    if (p?.target !== 'world') {
      keys.push('targetId');
    }
    if (
      !p ||
      !(
        p.target === 'world' ||
        (p.target === 'region' && regions.has(p.targetId)) ||
        (p.target === 'floorplan' && floors.has(p.targetId))
      ) ||
      Object.keys(p).some(
        /**
         * 未定義のキーを拒否する。
         * @param key 項目名
         * @returns 未定義か
         */
        key => !keys.includes(key),
      )
    ) {
      throw new Error('下書き画像の割り当てが不正です。');
    }
    const key = p.target + '/' + (p.targetId ?? '');
    if (targets.has(key)) {
      throw new Error('下書き画像の割り当てが重複しています。');
    }
    targets.add(key);
    const fields = invalidDraftFields(p, ids);
    if (fields.length) {
      const diagram: DraftTarget =
        p.target === 'world' ? { target: 'world' } : { target: p.target, targetId: p.targetId };
      issues.push({ diagram, fields });
    }
  }
  return issues;
}

/**
 * 本体では不正な配置を一つでも含む作品を拒否する。
 * @param value 下書き項目
 * @param regions 地域別の間取り目録
 * @param floors 作品内の間取りID
 * @returns なし
 */
export function validateDraftImages(
  value: unknown,
  regions: ReadonlyMap<string, readonly string[]>,
  floors: ReadonlySet<string>,
): asserts value is DraftImages {
  if (inspectDraftImages(value, regions, floors).length) {
    throw new Error('下書き画像の割り当てが不正です。');
  }
}

/**
 * 削除した図面の配置を保存対象から外す。
 * @param data 編集状態
 * @param entries 今回書き出す目録
 * @returns 保存する下書き項目
 */
export function savedDrafts(
  data: DraftImages | undefined,
  entries: readonly { regionId: string; floorplans: readonly string[] }[],
): DraftImages | undefined {
  if (!data?.images.length) {
    return undefined;
  }
  const regions = new Map<string, readonly string[]>();
  const floors = new Set<string>();
  for (const entry of entries) {
    regions.set(entry.regionId, entry.floorplans);
    for (const id of entry.floorplans) {
      floors.add(id);
    }
  }
  const placements = data.placements.filter(
    /**
     * 目録に残る配置を選ぶ。
     * @param p 配置
     * @returns 残すか
     */
    p => p.target === 'world' || (p.target === 'region' ? regions : floors).has(p.targetId),
  );
  const result = { images: data.images, placements };
  validateDraftImages(result, regions, floors);
  return result;
}
