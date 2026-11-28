import { PAINTS, TRACK_COLOR, STATION_COLOR, type Paint } from '../models/map.ts';

/** 地域・間取り・ワールドで共通の地形パレットを作る。@param attribute 操作属性 @param excluded 表示しない地形 @returns パレットHTML */
export function terrainPalette(attribute: 'tool' | 'plan-tool' | 'world-tool', excluded: readonly Paint[] = []): string {
  let buttons = ''; for (const [kind, info] of Object.entries(PAINTS)) { if (excluded.includes(kind as Paint)) continue; buttons += `<button class="tool" data-${attribute}="${kind}"><span class="swatch" style="background:${info.color}"></span>${info.name}</button>`; }
  return `<div class="section"><h3 class="section-heading">地形ブラシ</h3>${buttons}</div>`;
}
/** 両編集モードで共通の軌道パレットを作る。@param attribute 操作属性 @returns パレットHTML */
export function railwayPalette(attribute: 'tool' | 'plan-tool'): string {
  return `<div class="section"><h3 class="section-heading">軌道</h3>
    <button class="tool" data-${attribute}="track"><span class="swatch" style="background:${TRACK_COLOR}"></span>軌道を描く</button>
    <button data-action="track-connect">軌道を接続</button>
    </div>
    <div class="section"><h3 class="section-heading">隧道</h3><button class="tool" data-${attribute}="tunnel">隧道を設置</button></div>`;
}
/** ドラッグ配置要素を独立したグループにまとめる。@param attribute 操作属性 @param prefix 要素接頭辞 @returns 配置HTML */
export function placementPalette(attribute: 'tool' | 'plan-tool', prefix = ''): string {
  const facility = attribute === 'tool' ? `<button class="tool" data-tool="facility" draggable="true" id="facility-palette">施設を置く／ドラッグ</button>` : '';
  return `<div class="section"><h3 class="section-heading">配置</h3>${facility}<button class="tool" data-${attribute}="station" draggable="true" id="${prefix}station-palette"><span class="swatch" style="background:${STATION_COLOR}"></span>駅を置く／ドラッグ</button></div>`;
}
