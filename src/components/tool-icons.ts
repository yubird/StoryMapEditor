/**
 * @file ツールパレットとヘッダーのアイコンや補助バッジを表示する。
 * @see [モード一覧](../../docs/specs/L4/ui.modes.md)
 */
import curvedRoad from '../assets/road-curved.svg?raw';
import { COMMANDS } from '../models/commands.ts';
import { ToolTooltip } from './tool-tooltip.ts';
import { labelButton, upgradeButton, type EditorButton } from './themed-button.ts';

const assets = import.meta.glob<string>('../assets/tabler/*.svg', { query: '?raw', import: 'default', eager: true });
const badges: Record<string, string> = {
  dig: '掘',
  fill: '埋',
  'track-double': '2',
  'track-point': '×',
};
const icons: Record<string, string> = {
  region: 'map',
  landmark: 'flag-2',
  tunnel: 'building-tunnel',
  comment: 'message-circle',
  'comment-tool': 'message-circle',
  measure: 'ruler-2',
  pointing: 'hand-click',
  route: 'route',
  'set-route': 'arrow-fork',
  select: 'pointer',
  erase: 'eraser',
  room: 'home-check',
  cut: 'scissors',
  'plan-connect': 'topology-ring-3',
  'track-connect': 'ai-gateway',
  road: 'road',
  street: 'road-curved',
  water: 'droplet',
  grass: 'leaf',
  forest: 'trees',
  mountain: 'mountain',
  earth: 'grain',
  gravel: 'grain',
  furniture: 'sofa',
  landscape: 'plant',
  stone: 'border-outer',
  direction: 'arrow-move-up',
  'track-point': 'track',
  track: 'track',
  'track-double': 'track',
  stairs: 'baseline-density-small',
  facility: 'building',
  station: 'train',
  dig: 'shovel',
  fill: 'shovel',
  ladder: 'ladder',
  'level-stairs': 'stairs',
  site: 'box-margin',
  'floor-wood': 'background',
  'floor-tatami': 'layout-grid',
  'floor-earth': 'grain',
  'floor-stone': 'grid-4x4',
  wall: 'wall',
  pillar: 'square',
  fence: 'fence',
  door: 'door',
  window: 'window',
  light: 'brightness-up',
  'name-place': 'tag',
};

/**
 * パレットと選択フィルターの共通アイコンに線幅とバッジを反映する。
 * @param target アイコンの表示先
 * @param tool ツールID
 * @returns なし
 */
export function renderToolIcon(target: HTMLElement, tool: string): void {
  const iconName = icons[tool] ?? 'square';
  target.dataset.icon = iconName;
  target.innerHTML = iconName === 'road-curved' ? curvedRoad : (assets[`../assets/tabler/${iconName}.svg`] ?? '');
  if (tool === 'gravel') {
    target.querySelector('svg')?.setAttribute('stroke-width', '1');
  }
  if (tool === 'floor-earth') {
    // 地形の「土」と区別できるように、同じ粒模様を床材の枠に収める。
    const svg = target.querySelector('svg')!;
    svg.setAttribute('viewBox', '-5 -5 34 34');
    svg.insertAdjacentHTML('afterbegin', '<rect x="-1" y="-1" width="26" height="26" rx="3" stroke-width="2.5"/>');
  }
  if (badges[tool]) {
    const badge = document.createElement('span');
    badge.className = 'tool-badge';
    badge.textContent = badges[tool];
    badge.setAttribute('aria-hidden', 'true');
    target.append(badge);
  }
}

/**
 * パレットのボタンを名称付きのアイコンへ置き換える。
 * @param なし
 * @returns なし
 */
export function decorateTools(): void {
  decorateToolPalette(document);
  labelZoomControls(document);
  decorateHeaderTools(document.querySelector('.shell .header')!);
}

/**
 * 画面上部の共通操作をアイコンと説明付きにする。
 * @param root 対象ヘッダー
 * @returns なし
 */
export function decorateHeaderTools(root: ParentNode): void {
  const tooltip = ToolTooltip.shared();
  for (const command of COMMANDS) {
    const original = root.querySelector<EditorButton>(
      `.header-actions [data-action="${command.id}"], .header-actions [data-world-command="${command.id}"]`,
    );
    if (!original) {
      continue;
    }
    const button = original instanceof HTMLButtonElement ? upgradeButton(original) : original;
    button.innerHTML = assets[`../assets/tabler/${command.icon}.svg`];
    labelButton(button, command.name);
    button.dataset.tooltip = command.name;
    if (command.shortcut) {
      button.dataset.shortcut = command.shortcut;
    }
    button.classList.add('icon-tool');
    tooltip.attach(button);
  }
}

/**
 * 地域・間取り・ワールドのツールを共通アイコンと説明にする。
 * @param root ツールを含む画面
 * @returns なし
 */
export function decorateToolPalette(root: ParentNode): void {
  const tooltip = ToolTooltip.shared();
  for (const original of root.querySelectorAll<EditorButton>(
    '#map-tools button, #plan-tools button, .world-tools [data-world-tool], .world-tools [data-world-command]',
  )) {
    if (original.dataset.iconReady) {
      continue;
    }
    const button = original instanceof HTMLButtonElement ? upgradeButton(original) : original;
    const name = button.textContent!.trim();
    const tool =
      button.dataset.paletteTool ??
      button.dataset.tool ??
      button.dataset.planTool ??
      button.dataset.worldTool ??
      button.dataset.worldCommand ??
      button.dataset.action ??
      '';
    labelButton(button, name);
    button.dataset.tooltip = name;
    tooltip.attach(button);
    renderToolIcon(button, tool);
    button.classList.add('icon-tool');
    button.dataset.iconReady = 'true';
  }
}

/**
 * ズーム用の記号ボタンへアクセシブル名を付ける。
 * @param root 操作を含む画面
 * @returns なし
 */
export function labelZoomControls(root: ParentNode): void {
  for (const button of root.querySelectorAll<ReturnType<typeof upgradeButton>>('wa-button[data-zoom-label]')) {
    labelButton(button, button.dataset.zoomLabel!);
  }
}
