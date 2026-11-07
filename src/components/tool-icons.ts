import { COMMANDS } from '../models/commands.ts';
import { ToolTooltip } from './tool-tooltip.ts';

const assets = import.meta.glob<string>('../assets/tabler/*.svg', { query: '?raw', import: 'default', eager: true });
const badges: Record<string, string> = { fill: '埋', road: '主', street: '副', 'track-double': '2', 'track-point': '×', direction: '◯' };
const icons: Record<string, string> = {
  tunnel: 'building-arch', measure: 'ruler-2', route: 'route', select: 'pointer', erase: 'eraser', room: 'square-dashed', cut: 'scissors', 'plan-connect': 'link', 'track-connect': 'link',
  road: 'road', street: 'road', water: 'droplet', forest: 'trees', earth: 'grain', gravel: 'grain', furniture: 'layout-grid', landscape: 'plant', stone: 'wall',
  direction: 'route', 'track-point': 'track', track: 'track', 'track-double': 'track', stairs: 'terrain-step', facility: 'building-community', station: 'train',
  dig: 'shovel', fill: 'shovel', ladder: 'ladder', 'level-stairs': 'stairs', site: 'border-outer', 'floor-wood': 'texture', 'floor-tatami': 'border-all', 'floor-earth': 'grain', 'floor-stone': 'wall', walkable: 'walk',
  wall: 'border-outer', fence: 'fence', door: 'door', window: 'window',
  name: 'square-dashed', 'name-brush': 'brush', 'make-name': 'tag', 'clear-range': 'x', 'plan-make-name': 'tag', 'plan-clear-range': 'x',
};
/** パレットのボタンを名称付きのTablerアイコンへ置き換える。@param なし @returns なし */
export function decorateTools(): void {
  const tooltip = new ToolTooltip();
  for (const command of COMMANDS) {
    const button = document.querySelector<HTMLButtonElement>(`.header-actions [data-action="${command.id}"]`);
    if (!button) continue;
    button.innerHTML = assets[`../assets/tabler/${command.icon}.svg`]; button.setAttribute('aria-label', command.name);
    button.dataset.tooltip = command.name; button.dataset.tooltipDetail = command.shortcut; button.classList.add('icon-tool'); tooltip.attach(button);
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('#map-tools button, #plan-tools button')) {
    if (button.dataset.iconReady) continue;
    const name = button.textContent!.trim(), tool = button.dataset.tool ?? button.dataset.planTool ?? button.dataset.action ?? '', icon = assets[`../assets/tabler/${icons[tool] ?? 'square'}.svg`];
    const swatch = button.querySelector('.swatch')?.cloneNode(true);
    button.setAttribute('aria-label', name); button.dataset.tooltip = name; tooltip.attach(button);
    button.replaceChildren(); if (icon) button.innerHTML = icon;
    if (swatch) button.append(swatch);
    if (badges[tool]) { const badge = document.createElement('span'); badge.className = 'tool-badge'; badge.textContent = badges[tool]; if (tool === 'road' || tool === 'street') badge.classList.add('road-badge'); badge.setAttribute('aria-hidden', 'true'); button.append(badge); button.classList.add('has-tool-badge'); }
    button.classList.add('icon-tool'); button.dataset.iconReady = 'true';
  }
}
