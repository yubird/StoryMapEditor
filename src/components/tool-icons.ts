import { COMMANDS } from '../models/commands.ts';
import { ToolTooltip } from './tool-tooltip.ts';

let sharedTooltip: ToolTooltip | undefined;
const assets = { ...import.meta.glob<string>('../assets/tabler/*.svg', { query: '?raw', import: 'default', eager: true }), ...import.meta.glob<string>('../assets/*.svg', { query: '?raw', import: 'default', eager: true }) };
const badges: Record<string, string> = { fill: '埋', road: '主', street: '副', 'track-double': '2', 'track-point': '×',  };
const icons: Record<string, string> = {
  region: 'map', landmark: 'flag-2', tunnel: 'building-tunnel', comment: 'message-circle', 'comment-tool': 'message-circle', measure: 'ruler-2', route: 'route', select: 'pointer', erase: 'eraser', room: 'home-check', cut: 'scissors', 'plan-connect': 'topology-ring-3', 'track-connect': 'ai-gateway',
  road: 'road', street: 'road', water: 'droplet', forest: 'trees', earth: 'grain', gravel: 'grain', furniture: 'sofa', landscape: 'plant', stone: 'border-outer',
  direction: 'arrow-move-up', 'track-point': 'track', track: 'track', 'track-double': 'track', stairs: 'baseline-density-small', facility: 'building', station: 'train',
  dig: 'squares', fill: 'squares-selected', ladder: 'ladder', 'level-stairs': 'stairs', site: 'box-margin', 'floor-wood': 'background', 'floor-tatami': 'layout-grid', 'floor-earth': 'grain', 'floor-stone': 'grid-4x4', walkable: 'walk',
  wall: 'wall', fence: 'fence', door: 'door', window: 'window',
  name: 'square-dashed', 'name-brush': 'brush', 'name-make': 'tag', 'name-clear': 'square-dashed-x', 'make-name': 'tag', 'clear-range': 'square-dashed-x', 'plan-make-name': 'tag', 'plan-clear-range': 'square-dashed-x',
};
/** パレットのボタンを名称付きのTablerアイコンへ置き換える。@param なし @returns なし */
export function decorateTools(): void {
  const tooltip = sharedTooltip ??= new ToolTooltip();
  for (const command of COMMANDS) {
    const button = document.querySelector<HTMLButtonElement>(`.header-actions [data-action="${command.id}"]`);
    if (!button) continue;
    button.innerHTML = assets[`../assets/tabler/${command.icon}.svg`]; button.setAttribute('aria-label', command.name);
    button.dataset.tooltip = command.name; button.dataset.tooltipDetail = command.shortcut; button.classList.add('icon-tool'); tooltip.attach(button);
  }
  decorateToolPalette(document);
  decorateHeaderTools(document.querySelector('.shell .header')!);
}

/** 画面上部の共通操作をアイコンと説明付きにする。@param root 対象ヘッダー @returns なし */
export function decorateHeaderTools(root: ParentNode): void {
  const tooltip = sharedTooltip ??= new ToolTooltip();
  for (const [selector, icon] of [['[data-action=palette], [data-world-command=palette]', 'palette'], ['[data-action=fixture-presets], [data-world-command=fixture-presets]', 'home-2'], ['[data-action=scenario-settings], [data-world-command=scenario]', 'book'], ['[data-action=comments-list], [data-world-command=comments-list]', 'message']]) {
    const button = root.querySelector<HTMLButtonElement>(selector); if (!button || button.dataset.iconReady) continue;
    const name = button.textContent!.trim(); button.dataset.icon = icon; button.dataset.iconReady = 'true'; button.dataset.tooltip = name; button.setAttribute('aria-label', name); button.innerHTML = assets[`../assets/tabler/${icon}.svg`]; button.classList.add('icon-tool'); tooltip.attach(button);
  }
}

/** 地域・間取り・ワールドのツールを共通アイコンと説明にする。@param root ツールを含む画面 @returns なし */
export function decorateToolPalette(root: ParentNode): void {
  const tooltip = sharedTooltip ??= new ToolTooltip();
  for (const button of root.querySelectorAll<HTMLButtonElement>('#map-tools button, #plan-tools button, .world-tools [data-world-tool], .world-tools [data-world-command]')) {
    if (button.dataset.iconReady) continue;
    const name = button.textContent!.trim(), tool = button.dataset.tool ?? button.dataset.planTool ?? button.dataset.worldTool ?? button.dataset.worldCommand ?? button.dataset.action ?? '', iconName = icons[tool] ?? 'square', icon = assets[`../assets/${iconName}.svg`] ?? assets[`../assets/tabler/${iconName}.svg`];
    const swatch = button.querySelector('.swatch')?.cloneNode(true);
    button.dataset.icon = iconName; button.setAttribute('aria-label', name); button.dataset.tooltip = name; tooltip.attach(button);
    button.replaceChildren(); if (icon) button.innerHTML = icon;
    if (tool === 'gravel') button.querySelector('svg')?.setAttribute('stroke-width', '1');
    if (swatch) button.append(swatch);
    if (badges[tool]) { const badge = document.createElement('span'); badge.className = 'tool-badge'; badge.textContent = badges[tool]; if (tool === 'road' || tool === 'street') badge.classList.add('road-badge'); badge.setAttribute('aria-hidden', 'true'); button.append(badge); button.classList.add('has-tool-badge'); }
    button.classList.add('icon-tool'); button.dataset.iconReady = 'true';
  }
}
