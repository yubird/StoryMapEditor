export type EraseTarget = 'objects' | 'excavation' | 'connections' | 'walkable' | 'terrain' | 'road' | 'street' | 'tracks' | 'track-points' | 'directions' | 'stairs' | 'site' | 'floors' | 'walls' | 'entrance-main' | 'entrance-secondary';
export const ERASE_NAMES: Record<EraseTarget, string> = { objects: '家具・景観', excavation: '掘った空間', connections: '階段・梯子', walkable: '通行可能域', terrain: '地形', road: '街道', street: 'その他の道', tracks: '軌道', 'track-points': '軌道ポイント', directions: '行き先', stairs: '階段', site: '敷地', floors: '床', walls: '壁・塀', 'entrance-main': '出入り口（主）', 'entrance-secondary': '出入り口（副）' };
/** 対象チェックボックスを作成する。@param targets モードの対象 @param selected 選択済み @returns HTML */
export function eraserControls(targets: EraseTarget[], selected: Set<EraseTarget>): string {
  let html = '';
  for (const target of targets) html += `<label><input type="checkbox" data-erase-target="${target}" ${selected.has(target) ? 'checked' : ''}>${ERASE_NAMES[target]}</label>`;
  return html;
}
