import { selectionFilterGroups } from '../../components/tool-groups.ts';
import type { RenderArgs, RenderLayers } from './render.ts';
import type { ExportMode } from '../export/frame.ts';

const overrides: Partial<Record<string, keyof RenderLayers>> = {
  track: 'includeTracks',
  'set-route': 'includeRoutes',
  comment: 'includeComments',
  facility: 'includeFacilityNames',
  station: 'includeFacilityNames',
  region: 'includeRegionNames',
  landmark: 'includeLandmarkNames',
  direction: 'includeDirectionNames',
  tunnel: 'includeTunnelNames',
  'name-place': 'includeLabelNames',
  furniture: 'includeObjectNames',
  landscape: 'includeObjectNames',
  room: 'includeRoomNames',
};

const items = selectionFilterGroups().flatMap(
  /**
   * 画面と同じ順序で個別指定の対象を付ける。
   * @param group 見出しと項目
   * @returns 公開用の項目定義
   */
  ([group, entries]) =>
    entries.map(
      /**
       * 文字だけの指定と本体の指定を区別する。
       * @param entry パレット項目
       * @returns 対応する描画条件
       */
      ({ id, label, modes }) => {
        const override = overrides[id] ?? null;
        const scope = !override ? 'none' : override.endsWith('Names') ? 'names' : 'object';
        return { id, label, group, modes, override, scope };
      },
    ),
);

/**
 * 全モードの確定済み選択状態を示す。
 * @param off 取得時に選択対象外だった項目
 * @returns 表示項目とMCPから変更できる範囲
 */
export function objectVisibility(off: readonly string[]) {
  return items.map(
    /**
     * 選択状態を添える。
     * @param item 項目定義
     * @returns 公開する状態
     */
    item => ({ ...item, selectable: !off.includes(item.id) }),
  );
}

const ids = new Set(
  items.map(
    /**
     * 検証用に項目IDを取り出す。
     * @param item 項目定義
     * @returns 項目ID
     */
    item => item.id,
  ),
);

export interface ImageFilter {
  excluded: string[];
  dimmed: string[];
}

// 通常表示の画像でも、同じ範囲で後から反映できるよう取得時の設定を残す。
export interface ImageFilterState {
  enabled: boolean;
  filter: ImageFilter;
}

/**
 * 画像と凡例に今回適用する設定だけを取り出す。
 * @param state 画像履歴の状態
 * @returns 通常表示なら未指定
 */
export function activeFilter(state?: ImageFilterState): ImageFilter | undefined {
  return state?.enabled ? state.filter : undefined;
}

/**
 * 取得時の種類と本体への個別指定を保持し、薄く描くかどうかだけを切り替える。
 * @param args 今回の要求
 * @param mode 図面
 * @param source 元画像の状態
 * @returns 再描画用の状態。取得情報がなければ未指定
 */
export function imageFilter(
  args: RenderArgs,
  mode: ExportMode,
  source?: ImageFilterState,
): ImageFilterState | undefined {
  const enabled = args.useEditorVisibility ?? source?.enabled ?? false;
  const excluded = source?.filter.excluded ?? args.viewport?.excludedObjects;
  if (!excluded) {
    if (enabled) {
      throw new Error(
        'useEditorVisibility:trueにはget_editor_contextのviewport、またはその情報を保持するrenderIdが必要です。',
      );
    }
    return;
  }
  if (
    new Set(excluded).size !== excluded.length ||
    excluded.some(
      /**
       * 未知の種類を拒否する。
       * @param id 指定ID
       * @returns 定義にないか
       */
      id => !ids.has(id),
    )
  ) {
    if (!enabled) {
      return;
    }
    throw new Error('選択フィルターの種類IDが不正です。get_editor_contextでviewportを取得し直してください。');
  }
  // 本体への個別指定を解除すると、通常の濃さに戻していた種類も再び薄く描ける。
  const base = args.resetOverrides ? excluded : (source?.filter.dimmed ?? excluded);
  const dimmed: string[] = [];
  for (const { id, modes, scope, override } of items) {
    if (!modes.includes(mode) || !base.includes(id)) {
      continue;
    }
    if (scope === 'object' && override && args[override] !== undefined) {
      continue;
    }
    dimmed.push(id);
  }
  return { enabled, filter: { excluded, dimmed } };
}
