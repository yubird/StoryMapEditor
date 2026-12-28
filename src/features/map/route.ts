/**
 * @file 地域の探索条件を一時表示し、選択地点を保ったまま探索Workerを切り替える。
 * @see [ルート探索](../../../docs/specs/L5/editor.route-search.md)
 */
import { RouteSession } from '../routing/session.ts';
import WaRadio from '@awesome.me/webawesome/dist/components/radio/radio.js';
import WaRadioGroup from '@awesome.me/webawesome/dist/components/radio-group/radio-group.js';
import type { MapDocument } from '../../models/map.ts';

/** 地域とワールドの経路探索。条件の変更は地域でだけ使う。 */
export class RegionRoute extends RouteSession {
  /**
   * 地域専用の探索Workerを作る。
   * @param なし
   * @returns Worker
   */
  protected createWorker(): Worker {
    return new Worker(new URL('./region-route.worker.ts', import.meta.url), { type: 'module' });
  }
  /**
   * 右ペインで距離優先と時間優先を切り替える。
   * @param doc 対象地域
   * @param changed 画面の更新
   * @returns 探索条件のラジオボタン
   */
  priorityControl(doc: MapDocument, changed: () => void): WaRadioGroup {
    const group = new WaRadioGroup();
    group.className = 'route-priority';
    group.setAttribute('aria-label', '探索条件');
    group.orientation = 'horizontal';
    for (const [value, label] of [
      ['distance', '距離優先'],
      ['time', '時間優先'],
    ]) {
      const radio = new WaRadio();
      radio.value = value;
      radio.textContent = label;
      group.append(radio);
    }
    group.value = this.priority;
    group.addEventListener(
      'change',
      /**
       * 地点が揃っていれば、実行中の検索も新しい条件でやり直す。
       * @param なし
       * @returns なし
       */
      () => {
        const value = group.value === 'time' ? 'time' : 'distance';
        if (this.priority !== value) {
          this.priority = value;
          if (this.stops.length >= 2) {
            this.search(doc, changed);
          }
        }
      },
    );
    return group;
  }
}
