/**
 * @file 地域のルート設定ボタンで通常ルートと軌道ルートを切り替える。
 * @see [ルート設定](../../../docs/specs/L5/editor.route-search.md)
 */
import fork from '../../assets/tabler/arrow-fork.svg?raw';
import rail from '../../assets/rail-route.svg?raw';
import { ToolPairMenu } from '../../components/tool-choice-menu.ts';

export class RouteMenu extends ToolPairMenu {
  /**
   * 通常ルートと軌道ルートを選択できるようにする。
   * @param root 地域パレット
   * @param available 軌道用の移動手段を確認する処理
   * @returns ルートの副メニュー
   */
  constructor(root: HTMLElement, available: () => boolean) {
    super(
      root,
      'set-route',
      'ルート設定',
      [
        { id: 'normal', label: '通常ルート', icon: fork, iconName: 'arrow-fork' },
        { id: 'rail', label: '軌道ルート', icon: rail, iconName: 'rail-route' },
      ],
      'routeMode',
      available,
    );
  }

  /**
   * 選択中のルート種別を返す。
   * @param なし
   * @returns 軌道ルートか
   */
  get rail(): boolean {
    return this.secondary;
  }
}
