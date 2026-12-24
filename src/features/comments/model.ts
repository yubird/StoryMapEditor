import { readWorldPosition, type WorldPosition } from '../world/position.ts';

/** Scenarioの一層を表す。 */
export interface ScenarioLayer {
  name: string;
  type: 'integer' | 'string';
  optional?: boolean;
}
/** Scenarioツリーの項目を表す。 */
export interface ScenarioItem {
  id: string;
  parentId: string | null;
  value: number | string;
  order: number;
}
/** コメントの保存先座標を表す。 */
export type CommentPosition = WorldPosition;
/** 作品内のコメントを表す。 */
export interface WorkComment {
  commentId: string;
  commentTarget: 'world' | 'region' | 'floorplan';
  regionId?: string;
  floorplanId?: string;
  floorId?: number;
  position: CommentPosition;
  scenarioItemId: string;
  order: number;
  memo: string;
  tags?: string[];
  createdTimestamp: string;
  updatedTimestamp: string;
}
/** コメントとScenario項目の集合。 */
export interface CommentData {
  scenarioItems: ScenarioItem[];
  comments: WorkComment[];
}

/**
 * コメントを持つ項目とその祖先だけを残す。
 * @param data コメントと構成項目
 * @returns 空の項目を削除したか
 */
export function pruneUnusedScenarioItems(data: CommentData): boolean {
  const parents = new Map(
    data.scenarioItems.map(
      /**
       * 親参照を索引化する。
       * @param item 構成項目
       * @returns 項目IDと親ID
       */
      item => [item.id, item.parentId],
    ),
  );
  const used = new Set<string>();
  for (const comment of data.comments) {
    let id: string | null | undefined = comment.scenarioItemId;
    while (id && !used.has(id)) {
      used.add(id);
      id = parents.get(id);
    }
  }
  const active = data.scenarioItems.filter(
    /**
     * コメントに使われている項目を選ぶ。
     * @param item 構成項目
     * @returns 使用中か
     */
    item => used.has(item.id),
  );
  if (active.length === data.scenarioItems.length) {
    return false;
  }
  data.scenarioItems = active;
  return true;
}

export const COMMENT_TAG_LIMIT = 5;
export const COMMENT_TAG_LENGTH = 64;

/**
 * 補足の文字列を検証する。
 * @param value タグの入力値
 * @returns 有効なタグか
 */
export function isCommentTag(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !/[\r\n]/.test(value) &&
    [...value].length <= COMMENT_TAG_LENGTH
  );
}

/**
 * メモを正規化し、補足を検証する。
 * @param memo 複数行メモ
 * @param tags 補足
 * @returns 保存用の内容
 */
export function normalizeCommentText(memo: string, tags: readonly string[]): { memo: string; tags: string[] } {
  const normalized = memo.replace(/\r\n?/g, '\n');
  if ([...normalized].length > 1024) {
    throw new Error('メモは1024文字以内で入力してください。');
  }
  if (tags.length > COMMENT_TAG_LIMIT || !tags.every(isCommentTag)) {
    throw new Error('補足は1件につき64文字以内の1行で、5件まで入力してください。空白だけの入力は登録できません。');
  }
  return { memo: normalized, tags: [...tags] };
}

/**
 * 同じ親の項目または同じScenarioのコメントを並べ替える。
 * @param entries 並べ替え対象
 * @param from 移動元
 * @param to 移動先
 * @returns 新しい連番を持つ配列
 */
export function reorderEntries<T extends { order: number }>(entries: readonly T[], from: number, to: number): T[] {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to < 0 ||
    from >= entries.length ||
    to >= entries.length
  ) {
    throw new Error('並べ替え位置が不正です。');
  }
  const result = entries.map(
    /**
     * 元の項目を変更しないコピーを作る。
     * @param entry 対象項目
     * @returns コピー
     */
    entry => ({ ...entry }),
  );
  result.splice(to, 0, result.splice(from, 1)[0]);
  return result.map(
    /**
     * 表示順を振り直す。
     * @param entry 項目
     * @param order 表示順
     * @returns 更新した項目
     */
    (entry, order) => ({ ...entry, order }),
  );
}

/**
 * コメントの内容を更新し、内容が変わった場合だけ更新日時を変更する。
 * @param comment 変更前
 * @param scenarioItemId 所属項目
 * @param memo メモ
 * @param tags 補足
 * @param timestamp 更新日時
 * @returns 更新後のコメント
 */
export function editComment(
  comment: WorkComment,
  scenarioItemId: string,
  memo: string,
  tags: readonly string[],
  timestamp: string,
): WorkComment {
  const text = normalizeCommentText(memo, tags);
  const previousTags = comment.tags ?? [];
  const changed =
    comment.scenarioItemId !== scenarioItemId ||
    comment.memo !== text.memo ||
    previousTags.length !== tags.length ||
    tags.some(
      /**
       * 同じ位置のタグを比較する。
       * @param tag タグ
       * @param index 位置
       * @returns 変更されたか
       */
      (tag, index) => tag !== previousTags[index],
    );
  return { ...comment, scenarioItemId, ...text, updatedTimestamp: changed ? timestamp : comment.updatedTimestamp };
}

/**
 * コメントを移動する。更新日時は変更しない。
 * @param comment 変更前
 * @param position 移動先
 * @returns 更新後のコメント
 */
export function moveComment(comment: WorkComment, position: CommentPosition): WorkComment {
  return { ...comment, position: { ...position } };
}

/**
 * Scenarioとコメントの構造および作品目録への参照を検証する。
 * @param layersValue 保存された層
 * @param dataValue 保存されたコメント
 * @param regions 地域と間取りの目録
 * @param cols ワールド列数
 * @param rows ワールド行数
 * @returns 検証済みデータ
 */
export function parseCommentData(
  layersValue: unknown,
  dataValue: unknown,
  regions: ReadonlyMap<string, readonly string[]>,
  cols: number,
  rows: number,
): { layers: ScenarioLayer[]; data: CommentData } {
  /**
   * JSONオブジェクトを確認する。
   * @param value 入力値
   * @returns オブジェクト
   */
  function record(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('コメントまたはScenarioが不正です。');
    }
    return value as Record<string, unknown>;
  }
  const fail = 'コメントまたはScenarioが不正です。';
  if (!Array.isArray(layersValue) || layersValue.length > 3) {
    throw new Error(fail);
  }
  const layers = layersValue.map(
    /**
     * 層の名称と型を確認する。
     * @param value 保存値
     * @param index 層番号
     * @returns 層
     */
    (value, index) => {
      const layer = record(value);
      if (
        typeof layer.name !== 'string' ||
        !layer.name.trim() ||
        layer.name.length > 300 ||
        (layer.type !== 'integer' && layer.type !== 'string') ||
        (index === 0 ? layer.optional !== undefined : typeof layer.optional !== 'boolean')
      ) {
        throw new Error(fail);
      }
      return {
        name: layer.name,
        type: layer.type,
        ...(index === 0 ? {} : { optional: layer.optional as boolean }),
      } as ScenarioLayer;
    },
  );
  if (
    layers[0]?.optional ||
    layers.some(
      /**
       * 任意層の後の必須層を確認する。
       * @param layer 層
       * @param index 層番号
       * @returns 不正か
       */
      (layer, index) => index > 0 && !!layers[index - 1].optional && !layer.optional,
    )
  ) {
    throw new Error(fail);
  }
  const raw = record(dataValue);
  if (!Array.isArray(raw.scenarioItems) || !Array.isArray(raw.comments)) {
    throw new Error(fail);
  }
  const pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const items = new Map<string, ScenarioItem>();
  for (const value of raw.scenarioItems) {
    const item = record(value);
    if (
      typeof item.id !== 'string' ||
      !pattern.test(item.id) ||
      items.has(item.id) ||
      !(item.parentId === null || typeof item.parentId === 'string') ||
      !Number.isInteger(item.order) ||
      (item.order as number) < 0 ||
      !(typeof item.value === 'string' || (typeof item.value === 'number' && Number.isSafeInteger(item.value)))
    ) {
      throw new Error(fail);
    }
    items.set(item.id, item as unknown as ScenarioItem);
  }
  for (const item of items.values()) {
    const seen = new Set<string>();
    let current: ScenarioItem | undefined = item;
    let depth = 0;
    while (current) {
      if (seen.has(current.id)) {
        throw new Error(fail);
      }
      seen.add(current.id);
      depth++;
      if (current.parentId !== null && !items.has(current.parentId)) {
        throw new Error(fail);
      }
      current = current.parentId === null ? undefined : items.get(current.parentId);
    }
    const layer = layers[depth - 1];
    if (
      !layer ||
      (layer.type === 'integer' ? typeof item.value !== 'number' : typeof item.value !== 'string' || !item.value)
    ) {
      throw new Error(fail);
    }
  }
  const ids = new Set<string>();
  const comments: WorkComment[] = [];
  for (const value of raw.comments) {
    const comment = record(value);
    const position = record(comment.position);
    if (
      typeof comment.commentId !== 'string' ||
      !pattern.test(comment.commentId) ||
      ids.has(comment.commentId) ||
      typeof comment.scenarioItemId !== 'string' ||
      !items.has(comment.scenarioItemId) ||
      !Number.isInteger(comment.order) ||
      (comment.order as number) < 0 ||
      typeof comment.memo !== 'string'
    ) {
      throw new Error(fail);
    }
    const { fileName, ...fields } = comment;
    if (fileName !== undefined) {
      throw new Error(fail);
    }
    const tags = fields.tags ?? [];
    if (fields.tags === null || !Array.isArray(tags)) {
      throw new Error(fail);
    }
    normalizeCommentText(comment.memo, tags);
    ids.add(comment.commentId);
    if (comment.memo.includes('\r') || !['world', 'region', 'floorplan'].includes(String(comment.commentTarget))) {
      throw new Error(fail);
    }
    if (comment.commentTarget === 'world') {
      if (comment.regionId !== undefined || comment.floorplanId !== undefined || comment.floorId !== undefined) {
        throw new Error(fail);
      }
      fields.position = readWorldPosition(position, cols, rows, 'ワールドコメント');
    } else {
      if (position.anchor !== undefined || typeof comment.regionId !== 'string' || !regions.has(comment.regionId)) {
        throw new Error(fail);
      }
      if (comment.commentTarget === 'floorplan') {
        if (
          typeof comment.floorplanId !== 'string' ||
          !regions.get(comment.regionId)!.includes(comment.floorplanId) ||
          !Number.isInteger(comment.floorId)
        ) {
          throw new Error(fail);
        }
      } else if (comment.floorplanId !== undefined || comment.floorId !== undefined) {
        throw new Error(fail);
      }
      for (const axis of ['X', 'Y', 'SX', 'SY']) {
        if (!Number.isInteger(position[axis]) || (position[axis] as number) < 0) {
          throw new Error(fail);
        }
      }
    }
    for (const field of ['createdTimestamp', 'updatedTimestamp']) {
      if (typeof comment[field] !== 'string' || !Number.isFinite(Date.parse(comment[field] as string))) {
        throw new Error(fail);
      }
    }
    comments.push(fields as unknown as WorkComment);
  }
  return { layers, data: { scenarioItems: [...items.values()], comments } };
}
