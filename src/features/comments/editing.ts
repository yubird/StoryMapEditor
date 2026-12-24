import {
  editComment,
  normalizeCommentText,
  pruneUnusedScenarioItems,
  type CommentData,
  type ScenarioLayer,
  type WorkComment,
} from './model.ts';
import type { CommentListAction } from './list.ts';

/**
 * 指定したScenarioへの経路を返す。
 * @param data コメントデータ
 * @param id 項目ID
 * @returns 上位からの値
 */
export function scenarioPath(data: CommentData, id: string): (string | number)[] {
  const path: (string | number)[] = [];
  const seen = new Set<string>();
  let item = data.scenarioItems.find(
    /**
     * 項目を探す。
     * @param entry 項目
     * @returns 一致か
     */
    entry => entry.id === id,
  );
  while (item) {
    if (seen.has(item.id)) {
      throw new Error('Scenarioの参照が循環しています。');
    }
    seen.add(item.id);
    path.unshift(item.value);
    const parent = item.parentId;
    item = data.scenarioItems.find(
      /**
       * 親を探す。
       * @param entry 項目
       * @returns 一致か
       */
      entry => entry.id === parent,
    );
  }
  return path;
}

/**
 * コメントが所属する最も深い層を調べる。
 * @param data 作品のコメントと構成項目
 * @returns 使用中の層数。未使用は0
 */
export function usedScenarioDepth(data?: CommentData): number {
  if (!data?.comments.length) {
    return 0;
  }
  const parents = new Map(
    data.scenarioItems.map(
      /**
       * 親の参照を索引化する。
       * @param item 構成項目
       * @returns 項目IDと親ID
       */
      item => [item.id, item.parentId],
    ),
  );
  let depth = 0;
  for (const comment of data.comments) {
    const parent = parents.get(comment.scenarioItemId);
    if (parent && parents.get(parent)) {
      return 3;
    }
    depth = Math.max(depth, parent ? 2 : 1);
  }
  return depth;
}

/**
 * 構成の下書きから使用中の層と既存の型を守って確定値を作る。
 * @param current 確定済みの層
 * @param values パネルの入力値
 * @param data 確定時のコメント
 * @returns 新しい層の一覧
 */
export function parseScenarioLayers(
  current: ScenarioLayer[],
  values: Record<string, string>,
  data?: CommentData,
): ScenarioLayer[] {
  const second = values.enabled1 === 'true';
  const third = values.enabled2 === 'true';
  if (third && !second) {
    throw new Error('第2層から順に追加してください。');
  }
  const length = third ? 3 : second ? 2 : 1;
  if (length < current.length && usedScenarioDepth(data) > length) {
    throw new Error('この層にコメントがあるため削除できません。');
  }
  if (length === 3 && values.optional1 === 'true' && values.optional2 !== 'true') {
    throw new Error('第2層が任意入力の場合、第3層も任意入力にしてください。');
  }
  const next: ScenarioLayer[] = [];
  for (let index = 0; index < length; index++) {
    const name = values[`name${index}`]?.trim();
    if (!name) {
      throw new Error('各層の名称を入力してください。');
    }
    const type = current[index]?.type ?? (values[`type${index}`] === '文字列' ? 'string' : 'integer');
    const layer: ScenarioLayer = { name, type };
    if (index > 0) {
      layer.optional = values[`optional${index}`] === 'true';
    }
    next.push(layer);
  }
  return next;
}

export interface CommentInput {
  path: (string | number)[];
  memo: string;
  tags: string[];
}

/**
 * コメント入力の層と補足を検証する。
 * @param layers 構成
 * @param entries 層の入力値
 * @param memo メモ
 * @param tags 補足
 * @returns 検証済みのコメント入力
 */
export function parseCommentInput(
  layers: ScenarioLayer[],
  entries: string[],
  memo: string,
  tags: string[],
): CommentInput {
  const text = normalizeCommentText(memo, tags);
  const path: (string | number)[] = [];
  let omitted = false;
  for (const [index, layer] of layers.entries()) {
    const value = entries[index].trim();
    if (!value) {
      if (!layer.optional) {
        throw new Error('必須の層の値を入力してください。');
      }
      omitted = true;
      continue;
    }
    if (omitted) {
      throw new Error('上位の層を入力してから下位の層を入力してください。');
    }
    if (layer.type === 'integer' && (!/^-?\d+$/.test(value) || !Number.isSafeInteger(Number(value)))) {
      throw new Error('整数の層には整数を入力してください。');
    }
    path.push(layer.type === 'integer' ? Number(value) : value);
  }
  return { path, ...text };
}

/**
 * 表示順で項目を比較する。
 * @param a 比較元
 * @param b 比較先
 * @returns 順序差
 */
export function compareCommentOrder(a: { order: number }, b: { order: number }): number {
  return a.order - b.order;
}

/**
 * 現在の配列順を連番にする。
 * @param entries 順序を確定する項目
 * @returns なし
 */
function setOrders(entries: { order: number }[]): void {
  entries.forEach(
    /**
     * 表示順を設定する。
     * @param entry 項目
     * @param index 並び順
     * @returns なし
     */
    (entry, index) => {
      entry.order = index;
    },
  );
}

/**
 * 入力した所属と内容をコメント一覧へ反映する。
 * @param data 編集データ
 * @param input 入力結果
 * @param target 配置先
 * @param original 編集対象
 * @returns 更新コメント
 */
export function applyComment(
  data: CommentData,
  input: CommentInput,
  target: Pick<WorkComment, 'commentTarget' | 'regionId' | 'floorplanId' | 'floorId' | 'position'>,
  original?: WorkComment,
): WorkComment {
  const text = normalizeCommentText(input.memo, input.tags);
  let parent: string | null = null;
  for (const value of input.path) {
    let item = data.scenarioItems.find(
      /**
       * 同じ所属を探す。
       * @param entry 項目
       * @returns 一致か
       */
      entry => entry.parentId === parent && entry.value === value,
    );
    if (!item) {
      const siblings = data.scenarioItems
        .filter(
          /**
           * 兄弟を取る。
           * @param entry 項目
           * @returns 同じ親か
           */
          entry => entry.parentId === parent,
        )
        .sort(compareCommentOrder);
      item = { id: crypto.randomUUID(), parentId: parent, value, order: (siblings.at(-1)?.order ?? -1) + 1 };
      if (typeof value === 'number') {
        const next = siblings.findIndex(
          /**
           * 新しい値より大きい項目を探す。
           * @param entry 兄弟項目
           * @returns 値が大きいか
           */
          entry => typeof entry.value === 'number' && entry.value > value,
        );
        if (next >= 0) {
          siblings.splice(next, 0, item);
          setOrders(siblings);
        }
      }
      data.scenarioItems.push(item);
    }
    parent = item.id;
  }
  if (!parent) {
    throw new Error('Scenarioを設定してください。');
  }
  const timestamp = new Date().toISOString();
  let order = 0;
  for (const entry of data.comments) {
    if (entry.scenarioItemId === parent) {
      order = Math.max(order, entry.order + 1);
    }
  }
  if (original) {
    const next = editComment(original, parent, text.memo, text.tags, timestamp);
    const moved = original.scenarioItemId !== parent;
    if (moved) {
      next.order = order;
    }
    Object.assign(original, next);
    if (moved) {
      pruneUnusedScenarioItems(data);
    }
    return original;
  }
  const result: WorkComment = {
    ...target,
    commentId: crypto.randomUUID(),
    scenarioItemId: parent,
    ...text,
    order,
    createdTimestamp: timestamp,
    updatedTimestamp: timestamp,
  };
  data.comments.push(result);
  return result;
}
/**
 * 層数を超える未使用項目を取り除く。
 * @param data コメントデータ
 * @param depth 最大層数
 * @returns なし
 */
export function trimScenarioItems(data: CommentData, depth: number): void {
  data.scenarioItems = data.scenarioItems.filter(
    /**
     * 残る階層の項目を選ぶ。
     * @param item 項目
     * @returns 残すか
     */
    item => scenarioPath(data, item.id).length <= depth,
  );
}
/**
 * 履歴復元時も一覧で変更した順序を保持する。
 * @param previous 復元前
 * @param restored 復元後
 * @returns なし
 */
export function retainCommentOrder(previous: CommentData | undefined, restored: CommentData | undefined): void {
  if (!previous || !restored) {
    return;
  }
  /**
   * 共通項目の相対順を維持し、履歴で復元した項目の挿入位置を保つ。
   * @param old 復元前
   * @param next 復元後
   * @param id 項目ID
   * @param parent 所属ID
   * @returns なし
   */
  function retain<T extends { order: number }>(
    old: T[],
    next: T[],
    id: (entry: T) => string,
    parent: (entry: T) => string | null,
  ): void {
    const previousById = new Map(
      old.map(
        /**
         * 復元前の項目を索引化する。
         * @param entry 項目
         * @returns IDと項目
         */
        entry => [id(entry), entry],
      ),
    );
    const groups = new Map<string | null, T[]>();
    for (const entry of next) {
      const key = parent(entry);
      const group = groups.get(key);
      if (group) {
        group.push(entry);
      } else {
        groups.set(key, [entry]);
      }
    }
    for (const group of groups.values()) {
      group.sort(compareCommentOrder);
      /**
       * 所属が共通なら復元前の順序を返す。
       * @param entry 復元後の項目
       * @returns 順序、所属が違う場合は未設定
       */
      function priorOrder(entry: T): number | undefined {
        const prior = previousById.get(id(entry));
        return prior && parent(prior) === parent(entry) ? prior.order : undefined;
      }
      const shared = group
        .filter(
          /**
           * 共通項目を残す。
           * @param entry 項目
           * @returns 共通か
           */
          entry => priorOrder(entry) !== undefined,
        )
        .sort(
          /**
           * 復元前の順序で比較する。
           * @param a 項目
           * @param b 項目
           * @returns 順序差
           */
          (a, b) => priorOrder(a)! - priorOrder(b)!,
        );
      let index = 0;
      const merged = group.map(
        /**
         * 共通項目の位置に復元前の順序を当てる。
         * @param entry 項目
         * @returns その位置に並べる項目
         */
        entry => (priorOrder(entry) === undefined ? entry : shared[index++]),
      );
      if (
        merged.some(
          /**
           * 順序が変更されたか調べる。
           * @param entry 項目
           * @param index 位置
           * @returns 変更されたか
           */
          (entry, index) => entry !== group[index],
        )
      ) {
        setOrders(merged);
      }
    }
  }
  retain(
    previous.scenarioItems,
    restored.scenarioItems,
    /**
     * 構成IDを得る。
     * @param entry 項目
     * @returns ID
     */
    entry => entry.id,
    /**
     * 親IDを得る。
     * @param entry 項目
     * @returns 親ID
     */
    entry => entry.parentId,
  );
  retain(
    previous.comments,
    restored.comments,
    /**
     * コメントIDを得る。
     * @param entry コメント
     * @returns ID
     */
    entry => entry.commentId,
    /**
     * 所属IDを得る。
     * @param entry コメント
     * @returns 項目ID
     */
    entry => entry.scenarioItemId,
  );
}
/**
 * 右ペインのコメントメモを最大2行・各行1行省略で表示する要素を返す。
 * @param memo メモ本文
 * @returns 表示要素、空ならnull
 */
export function commentPreviewElement(memo: string): HTMLSpanElement | null {
  const trimmed = memo.trim();
  if (!trimmed) {
    return null;
  }
  const preview = document.createElement('span');
  preview.className = 'world-comment-preview';
  for (const line of trimmed.split(/\r?\n/).slice(0, 2)) {
    const row = document.createElement('span');
    row.className = 'world-comment-preview-line';
    row.textContent = line;
    preview.append(row);
  }
  return preview;
}

/**
 * 同じ親の項目またはコメントを並べ替える。
 * @param data コメント一覧
 * @param action 操作
 * @returns 変更したか
 */
export function reorderCommentList(data: CommentData, action: CommentListAction): boolean {
  if (
    action.kind !== 'reorder' ||
    action.id === action.target ||
    (action.placement !== 'before' && action.placement !== 'after')
  ) {
    return false;
  }
  const item = data.scenarioItems.find(
    /**
     * 移動対象を探す。
     * @param item 項目
     * @returns 一致か
     */
    item => item.id === action.id,
  );
  const target = data.scenarioItems.find(
    /**
     * 移動先を探す。
     * @param item 項目
     * @returns 一致か
     */
    item => item.id === action.target,
  );
  const comment = data.comments.find(
    /**
     * 移動対象を探す。
     * @param item コメント
     * @returns 一致か
     */
    item => item.commentId === action.id,
  );
  const destination = data.comments.find(
    /**
     * 移動先を探す。
     * @param item コメント
     * @returns 一致か
     */
    item => item.commentId === action.target,
  );
  const entries: { order: number; id?: string; commentId?: string }[] | null =
    item && target && item.parentId === target.parentId
      ? data.scenarioItems.filter(
          /**
           * 兄弟を選ぶ。
           * @param entry 項目
           * @returns 兄弟か
           */
          entry => entry.parentId === item.parentId,
        )
      : comment && destination && comment.scenarioItemId === destination.scenarioItemId
        ? data.comments.filter(
            /**
             * 同じ項目を選ぶ。
             * @param entry コメント
             * @returns 同じか
             */
            entry => entry.scenarioItemId === comment.scenarioItemId,
          )
        : null;
  if (!entries) {
    return false;
  }
  entries.sort(compareCommentOrder);
  const from = entries.findIndex(
    /**
     * 移動元を探す。
     * @param entry 項目
     * @returns 一致か
     */
    entry => ('id' in entry ? entry.id : entry.commentId) === action.id,
  );
  const to = entries.findIndex(
    /**
     * 移動先を探す。
     * @param entry 項目
     * @returns 一致か
     */
    entry => ('id' in entry ? entry.id : entry.commentId) === action.target,
  );
  const index = to + (action.placement === 'after' ? 1 : 0) - (from < to ? 1 : 0);
  if (from === index) {
    return false;
  }
  entries.splice(index, 0, entries.splice(from, 1)[0]);
  setOrders(entries);
  return true;
}
