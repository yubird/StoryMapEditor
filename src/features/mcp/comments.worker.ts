import { compareCommentOrder } from '../comments/editing.ts';
import type { CommentData, ScenarioLayer, ScenarioItem, WorkComment } from '../comments/model.ts';

export interface CommentArgs {
  workId?: string;
  commentId?: string;
  scenarioItemId?: string;
  offset?: number;
  limit?: number;
}
interface Request {
  data: CommentData;
  layers: ScenarioLayer[];
  args: CommentArgs;
}
type Path = { id: string; layer: string; value: string | number }[];
/**
 * 作者のシナリオ順に必要なページを取得する。
 * @param request 作品コメントと条件
 * @returns 一覧または詳細
 */
function query({ data, layers, args }: Request) {
  const children = new Map<string | null, ScenarioItem[]>();
  const entries = new Map<string, WorkComment[]>();
  for (const item of data.scenarioItems) {
    const group = children.get(item.parentId) ?? [];
    group.push(item);
    children.set(item.parentId, group);
  }
  for (const comment of data.comments) {
    const group = entries.get(comment.scenarioItemId) ?? [];
    group.push(comment);
    entries.set(comment.scenarioItemId, group);
  }
  const rows = [];
  const offset = args.offset ?? 0;
  const limit = args.limit ?? 30;
  let total = 0;
  let foundBranch = false;
  /**
   * 各項目の直下のメモから子項目へ進む。
   * @param parent 親項目
   * @param path 上位の項目
   * @param included 指定部分木か
   * @returns シナリオ順の候補
   */
  function* visit(
    parent: string | null,
    path: Path,
    included: boolean,
  ): Generator<{ comment: WorkComment; scenario: Path }> {
    for (const item of (children.get(parent) ?? []).sort(compareCommentOrder)) {
      const active = included || item.id === args.scenarioItemId;
      if (active) {
        foundBranch = true;
      }
      const scenario = [...path, { id: item.id, layer: layers[path.length].name, value: item.value }];
      if (active) {
        for (const comment of (entries.get(item.id) ?? []).sort(compareCommentOrder)) {
          yield { comment, scenario };
        }
      }
      yield* visit(item.id, scenario, active);
    }
  }
  for (const { comment, scenario } of visit(null, [], args.scenarioItemId === undefined)) {
    const { commentId, commentTarget: mode, position, regionId, floorplanId, floorId: floorNumber } = comment;
    const destination = { mode, position, regionId, floorplanId, floorNumber };
    if (args.commentId !== undefined) {
      if (args.commentId === commentId) {
        return { commentId, scenario, memo: comment.memo, tags: comment.tags ?? [], destination };
      }
    } else if (total >= offset && total < offset + limit) {
      rows.push({ commentId, scenario, preview: [...comment.memo].slice(0, 80).join(''), destination });
    }
    total++;
  }
  if (args.commentId !== undefined) {
    throw new Error('この作品に該当するコメントはありません。');
  }
  if (args.scenarioItemId !== undefined && !foundBranch) {
    throw new Error('この作品に該当する構成項目はありません。');
  }
  return { layers, comments: rows, total, nextOffset: offset + limit < total ? offset + limit : null };
}
/**
 * 編集を止めずにコメントを検索する。
 * @param event 作品のスナップショット
 * @returns なし
 */
self.onmessage = function (event: MessageEvent<Request>): void {
  try {
    self.postMessage({ value: query(event.data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'コメントを照会できません。' });
  }
};
