/** 表示中の図面に合わせたウィンドウタイトルを返す。@param name ワールド・地域・施設の名称 @param readOnly 閲覧専用か @returns タイトル */
export function documentTitle(name?: string, readOnly = false): string {
  return name ? `StoryMapEditor - ${name}${readOnly ? ' (閲覧)' : ''}` : 'StoryMapEditor';
}
