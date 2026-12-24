import type { Rectangle } from 'electron';

/**
 * いずれかの画面にドラッグできる幅のタイトルバーが残っているか調べる。
 * @param bounds ウィンドウの位置と大きさ
 * @param areas 各画面の作業領域
 * @returns 移動操作が可能か
 */
export function titleReachable(bounds: Rectangle, areas: readonly Rectangle[]): boolean {
  for (const area of areas) {
    const width = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x);
    if (width >= 100 && bounds.y >= area.y && bounds.y + 22 <= area.y + area.height) {
      return true;
    }
  }
  return false;
}

/**
 * 画面外に出た閲覧ウィンドウを作業領域の中央へ戻す。
 * @param current 現在の範囲
 * @param area 復帰先の作業領域
 * @returns 画面に収まる範囲
 */
export function centeredHelpBounds(current: Rectangle, area: Rectangle): Rectangle {
  const width = Math.min(current.width, area.width);
  const height = Math.min(current.height, area.height);
  return {
    x: area.x + Math.floor((area.width - width) / 2),
    y: area.y + Math.floor((area.height - height) / 2),
    width,
    height,
  };
}

/**
 * 作品の右上を基準に、初回または画面外から復帰する位置を決める。
 * @param owner 作品の範囲
 * @param area 作品側の作業領域
 * @param current 復帰時の大きさ
 * @returns 作業領域内の範囲
 */
export function filterBounds(owner: Rectangle, area: Rectangle, current?: Rectangle): Rectangle {
  const width = Math.min(current?.width ?? 338, area.width);
  const height = Math.min(current?.height ?? Math.min(810, Math.max(340, owner.height - 50)), area.height);
  const x = Math.max(area.x, Math.min(owner.x + owner.width - width - 16, area.x + area.width - width));
  const y = Math.max(area.y, Math.min(owner.y + 40, area.y + area.height - height));
  return { x, y, width, height };
}
