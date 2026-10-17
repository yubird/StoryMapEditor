import { PAINTS, TRACK_COLOR, STATION_COLOR } from '../models/map.ts';

/** 両編集モードで共通の地形パレットを作る。@param attribute 操作属性 @returns パレットHTML */
export function terrainPalette(attribute: 'tool' | 'plan-tool'): string {
  let buttons = ''; for (const [kind, info] of Object.entries(PAINTS)) buttons += `<button class="tool" data-${attribute}="${kind}"><span class="swatch" style="background:${info.color}"></span>${info.name}</button>`;
  return `<div class="section"><h3>地形ブラシ</h3>${buttons}</div>`;
}
/** 両編集モードで共通の軌道パレットを作る。@param attribute 操作属性 @returns パレットHTML */
export function railwayPalette(attribute: 'tool' | 'plan-tool'): string {
  return `<div class="section"><h3>軌道</h3>
    <button class="tool" data-${attribute}="track"><span class="swatch" style="background:${TRACK_COLOR}"></span>単線を塗る</button>
    <button class="tool" data-${attribute}="track-double"><span class="swatch track-double-swatch"></span>複線を上塗り</button>
    <button class="tool" data-${attribute}="track-point"><span class="swatch track-point-swatch"></span>ポイントを上塗り</button></div>`;
}
/** ドラッグ配置要素を独立したグループにまとめる。@param attribute 操作属性 @param prefix 要素接頭辞 @returns 配置HTML */
export function placementPalette(attribute: 'tool' | 'plan-tool', prefix = ''): string {
  const facility = attribute === 'tool' ? `<button class="tool" data-tool="facility" draggable="true" id="facility-palette">施設を置く／ドラッグ</button>` : '';
  return `<div class="section"><h3>配置</h3>${facility}<button class="tool" data-${attribute}="station" draggable="true" id="${prefix}station-palette"><span class="swatch" style="background:${STATION_COLOR}"></span>駅を置く／ドラッグ</button></div>`;
}
