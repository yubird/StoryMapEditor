/** Scenarioの一層を表す。 */
export interface ScenarioLayer { name: string; type: 'integer' | 'string'; optional?: boolean }
/** Scenarioツリーの項目を表す。 */
export interface ScenarioItem { id: string; parentId: string | null; value: number | string; order: number }
/** コメントの保存先座標を表す。 */
export interface CommentPosition { X: number; Y: number; SX: number; SY: number }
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
  fileName?: string;
  createdTimestamp: string;
  updatedTimestamp: string;
}
/** コメントとScenario項目の集合。 */
export interface CommentData { scenarioItems: ScenarioItem[]; comments: WorkComment[] }

/** メモとファイル名を保存可能な形式に整える。@param memo 複数行メモ @param fileName 任意のファイル名 @returns 正規化した文字列 */
export function normalizeCommentText(memo: string, fileName: string): { memo: string; fileName: string } {
  const normalized = memo.replace(/\r\n?/g, '\n');
  if ([...normalized].length > 1024) throw new Error('メモは1024文字以内で入力してください。');
  if (/[\r\n]/.test(fileName) || [...fileName].length > 64) throw new Error('ファイル名は64文字以内の1行で入力してください。');
  return { memo: normalized, fileName };
}

/** 同じ親の項目または同じScenarioのコメントを並べ替える。@param entries 並べ替え対象 @param from 移動元 @param to 移動先 @returns 新しい連番を持つ配列 */
export function reorderEntries<T extends { order: number }>(entries: readonly T[], from: number, to: number): T[] {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= entries.length || to >= entries.length) throw new Error('並べ替え位置が不正です。');
  const result = entries.map(/** 元の項目を変更しないコピーを作る。@param entry 対象項目 @returns コピー */ entry => ({ ...entry }));
  result.splice(to, 0, result.splice(from, 1)[0]);
  return result.map(/** 表示順を振り直す。@param entry 項目 @param order 表示順 @returns 更新した項目 */ (entry, order) => ({ ...entry, order }));
}

/** コメントの内容を更新し、内容が変わった場合だけ更新日時を変更する。@param comment 変更前 @param scenarioItemId 所属項目 @param memo メモ @param fileName ファイル名 @param timestamp 更新日時 @returns 更新後のコメント */
export function editComment(comment: WorkComment, scenarioItemId: string, memo: string, fileName: string, timestamp: string): WorkComment {
  const text = normalizeCommentText(memo, fileName);
  const changed = comment.scenarioItemId !== scenarioItemId || comment.memo !== text.memo || (comment.fileName ?? '') !== text.fileName;
  return { ...comment, scenarioItemId, ...text, updatedTimestamp: changed ? timestamp : comment.updatedTimestamp };
}

/** コメントを移動する。更新日時は変更しない。@param comment 変更前 @param position 移動先 @returns 更新後のコメント */
export function moveComment(comment: WorkComment, position: CommentPosition): WorkComment {
  return { ...comment, position: { ...position } };
}

/** Scenarioとコメントの構造および作品目録への参照を検証する。@param layersValue 保存された層 @param dataValue 保存されたコメント @param regions 地域と間取りの目録 @param cols ワールド列数 @param rows ワールド行数 @returns 検証済みデータ */
export function parseCommentData(layersValue: unknown, dataValue: unknown, regions: ReadonlyMap<string, readonly string[]>, cols: number, rows: number): { layers: ScenarioLayer[]; data: CommentData } {
  /** JSONオブジェクトを確認する。@param value 入力値 @returns オブジェクト */
  function record(value: unknown): Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('コメントまたはScenarioが不正です。'); return value as Record<string, unknown>; }
  const fail = 'コメントまたはScenarioが不正です。';
  if (!Array.isArray(layersValue) || layersValue.length > 3) throw new Error(fail);
  const layers = layersValue.map(/** 層の名称と型を確認する。@param value 保存値 @param index 層番号 @returns 層 */ (value, index) => { const layer = record(value); if (typeof layer.name !== 'string' || !layer.name.trim() || layer.name.length > 300 || (layer.type !== 'integer' && layer.type !== 'string') || (index === 0 ? layer.optional !== undefined : typeof layer.optional !== 'boolean')) throw new Error(fail); return { name: layer.name, type: layer.type, ...(index === 0 ? {} : { optional: layer.optional as boolean }) } as ScenarioLayer; });
  if (layers[0]?.optional || layers.some(/** 任意層の後の必須層を確認する。@param layer 層 @param index 層番号 @returns 不正か */ (layer, index) => index > 0 && !!layers[index - 1].optional && !layer.optional)) throw new Error(fail);
  const raw = record(dataValue); if (!Array.isArray(raw.scenarioItems) || !Array.isArray(raw.comments)) throw new Error(fail);
  const pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const items = new Map<string, ScenarioItem>();
  for (const value of raw.scenarioItems) { const item = record(value); if (typeof item.id !== 'string' || !pattern.test(item.id) || items.has(item.id) || !(item.parentId === null || typeof item.parentId === 'string') || !Number.isInteger(item.order) || (item.order as number) < 0 || !(typeof item.value === 'string' || typeof item.value === 'number' && Number.isSafeInteger(item.value))) throw new Error(fail); items.set(item.id, item as unknown as ScenarioItem); }
  for (const item of items.values()) { const seen = new Set<string>(); let current: ScenarioItem | undefined = item, depth = 0; while (current) { if (seen.has(current.id)) throw new Error(fail); seen.add(current.id); depth++; if (current.parentId !== null && !items.has(current.parentId)) throw new Error(fail); current = current.parentId === null ? undefined : items.get(current.parentId); } const layer = layers[depth - 1]; if (!layer || (layer.type === 'integer' ? typeof item.value !== 'number' : typeof item.value !== 'string' || !item.value)) throw new Error(fail); }
  const ids = new Set<string>();
  for (const value of raw.comments) {
    const comment = record(value), position = record(comment.position);
    if (typeof comment.commentId !== 'string' || !pattern.test(comment.commentId) || ids.has(comment.commentId) || typeof comment.scenarioItemId !== 'string' || !items.has(comment.scenarioItemId) || !Number.isInteger(comment.order) || (comment.order as number) < 0 || typeof comment.memo !== 'string' || (comment.fileName !== undefined && typeof comment.fileName !== 'string')) throw new Error(fail);
    ids.add(comment.commentId); normalizeCommentText(comment.memo, (comment.fileName as string | undefined) ?? '');
    if (comment.memo.includes('\r') || !['world', 'region', 'floorplan'].includes(String(comment.commentTarget))) throw new Error(fail);
    if (comment.commentTarget === 'world') { if (comment.regionId !== undefined || comment.floorplanId !== undefined || comment.floorId !== undefined || position.SX !== 0 || position.SY !== 0 || (position.X as number) >= cols || (position.Y as number) >= rows) throw new Error(fail); }
    else { if (typeof comment.regionId !== 'string' || !regions.has(comment.regionId)) throw new Error(fail); if (comment.commentTarget === 'floorplan') { if (typeof comment.floorplanId !== 'string' || !regions.get(comment.regionId)!.includes(comment.floorplanId) || !Number.isInteger(comment.floorId)) throw new Error(fail); } else if (comment.floorplanId !== undefined || comment.floorId !== undefined) throw new Error(fail); }
    for (const axis of ['X', 'Y', 'SX', 'SY']) if (!Number.isInteger(position[axis]) || (position[axis] as number) < 0) throw new Error(fail);
    for (const field of ['createdTimestamp', 'updatedTimestamp']) if (typeof comment[field] !== 'string' || !Number.isFinite(Date.parse(comment[field] as string))) throw new Error(fail);
  }
  return { layers, data: raw as unknown as CommentData };
}
