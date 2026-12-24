export type EraseTarget =
  | 'lights'
  | 'objects'
  | 'excavation'
  | 'terrain'
  | 'road'
  | 'street'
  | 'tracks'
  | 'track-points'
  | 'directions'
  | 'stairs'
  | 'site'
  | 'floors'
  | 'walls'
  | 'entrances';
export const ERASE_NAMES: Record<EraseTarget, string> = {
  lights: '光源',
  objects: '家具・景観',
  excavation: '掘った空間',
  terrain: '地形',
  road: '街道',
  street: 'その他の道',
  tracks: '線路',
  'track-points': '線路ポイント',
  directions: '行き先',
  stairs: '段差',
  site: '敷地',
  floors: '床',
  walls: '壁・塀',
  entrances: '出入り口',
};
/**
 * 対象スイッチを作成する。
 * @param targets モードの対象
 * @param selected 選択済み
 * @returns HTML
 */
export function eraserControls(targets: EraseTarget[], selected: Set<EraseTarget>): string {
  let html = '';
  for (const target of targets) {
    html += `<wa-switch data-erase-target="${target}" ${selected.has(target) ? 'checked' : ''}>${ERASE_NAMES[target]}</wa-switch>`;
  }
  return html;
}
