import { PAINTS, TRACK_COLOR, STATION_COLOR } from '../models/map.ts';

/** 両編集モードで共通の地形パレットを作る。@param attribute 操作属性 @returns パレットHTML */
export function terrainPalette(attribute: 'tool' | 'plan-tool'): string {
  let buttons = ''; for (const [kind, info] of Object.entries(PAINTS)) buttons += `<button class="tool" data-${attribute}="${kind}"><span class="swatch" style="background:${info.color}"></span>${info.name}</button>`;
  return `<div class="section"><h3>地形ブラシ</h3>${buttons}<button class="tool" data-${attribute}="erase">塗りを消す</button></div>`;
}
/** 両編集モードで共通の軌道・駅パレットを作る。@param attribute 操作属性 @param prefix 要素ID接頭辞 @returns パレットHTML */
export function railwayPalette(attribute: 'tool' | 'plan-tool', prefix = ''): string {
  return `<div class="section rail-settings"><h3>軌道・駅</h3>
    <button class="tool" data-${attribute}="track"><span class="swatch" style="background:${TRACK_COLOR}"></span>単線を塗る</button>
    <button class="tool" data-${attribute}="track-double"><span class="swatch track-double-swatch"></span>複線を上塗り</button>
    <label>道との交差<select id="${prefix}track-crossing"><option value="pass">道を分断しない</option><option value="block">道を分断する</option></select></label>
    <button class="tool" data-${attribute}="track-erase">軌道を消す</button>
    <button class="tool" data-${attribute}="station" draggable="true" id="${prefix}station-palette"><span class="swatch" style="background:${STATION_COLOR}"></span>駅を置く／ドラッグ</button>
    <p class="hint">単線は無地。複線は既存の軌道に斜線を付け、道との交差設定を維持します。駅は軌道に一部でも重なる位置に配置。設置後は施設と同じ操作で形状・名称を編集します。</p></div>`;
}
