/**
 * 表示中の図面に合わせたウィンドウタイトルを返す。
 * @param name ワールド・地域・施設の名称
 * @returns タイトル
 */
export function documentTitle(name?: string): string {
  return name ? `StoryMapEditor - ${name}` : 'StoryMapEditor';
}
