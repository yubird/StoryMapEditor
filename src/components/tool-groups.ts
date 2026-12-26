/**
 * @file 各モードのツールパレットの並びと利用条件を定める。
 * @see [モード一覧](../../docs/specs/L4/ui.modes.md)
 */
import { FLOOR_MATERIALS } from '../features/floorplan/model.ts';
import { PAINTS, STATION_COLOR, TRACK_COLOR, type Paint } from '../models/map.ts';
import type { EditorButton } from './themed-button.ts';

type ToolPaletteMode = 'world' | 'region' | 'floorplan';
type ToolPaletteState = 'unopened' | `${ToolPaletteMode}-edit`;
type Availability = 'hidden' | 'disabled' | 'enabled';

export interface ToolPaletteContext {
  state: ToolPaletteState;
  level?: number;
  hasConnectionFloor?: boolean;
  hasComments?: boolean;
  locked?: boolean;
  excluded?: ReadonlySet<string>;
}

interface PaletteTool {
  id: string;
  label: string;
  modes: readonly ToolPaletteMode[];
  action?: string;
  color?: string;
  draggable?: boolean;
  floor?: 'ground' | 'basement' | 'above-ground';
  requiresFloor?: boolean;
  requiresComments?: boolean;
}

const all = ['world', 'region', 'floorplan'] as const;
const local = ['region', 'floorplan'] as const;
const world = ['world'] as const;
const region = ['region'] as const;
const plan = ['floorplan'] as const;

const states: Record<ToolPaletteState, { mode: ToolPaletteMode; disabled?: boolean }> = {
  unopened: { mode: 'region', disabled: true },
  'world-edit': { mode: 'world' },
  'region-edit': { mode: 'region' },
  'floorplan-edit': { mode: 'floorplan' },
};

/**
 * 地形の名前と色を使うパレット項目を作る。
 * @param id 地形
 * @param modes 掲載する図面
 * @returns ツール定義
 */
function terrain(id: Paint, modes: readonly ToolPaletteMode[]): PaletteTool {
  return { id, label: PAINTS[id].name, modes, color: PAINTS[id].color, floor: 'ground' };
}

const groups: readonly [string, readonly PaletteTool[]][] = [
  [
    '操作',
    [
      { id: 'select', label: '選択', modes: all },
      { id: 'erase', label: '消しゴム', modes: all },
      { id: 'measure', label: '計測', modes: all, action: 'measure' },
      { id: 'pointing', label: 'ポインティング', modes: all, action: 'pointing' },
      { id: 'cut', label: 'カット', modes: plan },
    ],
  ],
  [
    '地形',
    [
      terrain('water', all),
      terrain('forest', all),
      terrain('mountain', ['world', 'region']),
      terrain('earth', all),
      terrain('gravel', all),
      terrain('stone', local),
    ],
  ],
  [
    '通行',
    [
      terrain('road', local),
      terrain('street', local),
      { id: 'track', label: '線路', modes: local, color: TRACK_COLOR, floor: 'ground' },
      { id: 'stairs', label: '段差', modes: local, floor: 'ground' },
      { id: 'station', label: '駅', modes: local, color: STATION_COLOR, draggable: true, floor: 'ground' },
      { id: 'tunnel', label: 'トンネル', modes: ['region'] },
      { id: 'set-route', label: 'ルート設定', modes: ['world', 'region'] },
      { id: 'route', label: 'ルート探索', modes: ['world', 'region'] },
      { id: 'track-connect', label: '線路の再接続', modes: local, action: 'track-connect', floor: 'ground' },
    ],
  ],
  [
    '建築',
    [
      { id: 'site', label: '敷地', modes: plan, floor: 'ground' },
      { id: 'wall', label: '壁', modes: plan },
      { id: 'fence', label: '塀', modes: plan, floor: 'ground' },
      { id: 'plan-connect', label: '塀・壁の再接続', modes: plan, action: 'plan-connect' },
      { id: 'door', label: '戸', modes: plan },
      { id: 'window', label: '窓', modes: plan, floor: 'above-ground' },
      { id: 'level-stairs', label: '階段', modes: plan, floor: 'above-ground', requiresFloor: true },
      { id: 'ladder', label: '梯子', modes: plan, floor: 'above-ground', requiresFloor: true },
      { id: 'room', label: '部屋', modes: plan },
      { id: 'dig', label: '掘る', modes: plan, floor: 'basement' },
      { id: 'fill', label: '埋める', modes: plan, floor: 'basement' },
    ],
  ],
  [
    '床材',
    Object.entries(FLOOR_MATERIALS).map(
      /**
       * 床材の名前と色を使う。
       * @param entry 床材の定義
       * @returns ツール定義
       */
      ([id, material]) => ({
        id: `floor-${id}`,
        label: material.name,
        modes: plan,
        color: material.color,
      }),
    ),
  ],
  [
    '設置物',
    [
      { id: 'comment', label: 'コメント', modes: all, action: 'comment-tool', requiresComments: true },
      { id: 'landmark', label: '目印', modes: world },
      { id: 'region', label: '地域', modes: world },
      { id: 'direction', label: '行き先', modes: region },
      { id: 'facility', label: '施設', modes: region, draggable: true },
      { id: 'furniture', label: '家具', modes: plan, draggable: true },
      { id: 'landscape', label: '景観', modes: plan, draggable: true, floor: 'ground' },
      { id: 'light', label: '光源', modes: local, action: 'light' },
      { id: 'name-place', label: '名称範囲', modes: all },
    ],
  ],
];

const tools = new Map<string, PaletteTool>();
for (const [, entries] of groups) {
  for (const tool of entries) {
    tools.set(tool.id, tool);
  }
}

/**
 * 作品・図面・階の状態に応じてツールの表示と操作可否を取得する。
 * @param context 現在の画面
 * @param mode パレットの図面
 * @param id ツールID
 * @returns ツール状態
 */
export function getToolAvailability(context: ToolPaletteContext, mode: string, id: string): Availability {
  const state = states[context.state];
  const tool = tools.get(id);
  if (!tool || state.mode !== mode || !tool.modes.includes(state.mode)) {
    return 'hidden';
  }
  if (tool.requiresComments && mode !== 'world' && !context.hasComments) {
    return 'hidden';
  }
  if (mode === 'floorplan' && tool.floor) {
    const level = context.level ?? 1;
    if (
      (tool.floor === 'ground' && level !== 1) ||
      (tool.floor === 'basement' && level !== 0) ||
      (tool.floor === 'above-ground' && level === 0)
    ) {
      return 'hidden';
    }
  }
  const blocked = context.excluded?.has(id) && (id !== 'wall' || context.excluded.has('pillar'));
  return state.disabled || blocked || context.locked || (tool.requiresFloor && !context.hasConnectionFloor)
    ? 'disabled'
    : 'enabled';
}

/**
 * 定義されたツールを共通の順序で組み立てる。
 * @param root パレットの入れ物
 * @param mode 対象図面
 * @returns なし
 */
export function mountToolPalette(root: HTMLElement, mode: ToolPaletteMode): void {
  root.dataset.toolPalette = mode;
  for (const [title, entries] of groups) {
    const section = document.createElement('div');
    const heading = document.createElement('h3');
    section.className = 'section';
    heading.className = 'section-heading';
    heading.textContent = title;
    section.append(heading);
    for (const tool of entries) {
      if (!tool.modes.includes(mode)) {
        continue;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tool';
      button.dataset.paletteTool = tool.id;
      if (mode === 'world') {
        button.dataset.worldTool = tool.id;
      } else if (tool.action) {
        button.dataset.action = tool.action;
      } else if (mode === 'region') {
        button.dataset.tool = tool.id;
      } else {
        button.dataset.planTool = tool.id;
      }
      if (tool.draggable) {
        button.draggable = true;
        button.id = `${mode === 'floorplan' ? 'plan-' : ''}${tool.id}-palette`;
      }
      if (tool.color) {
        const swatch = document.createElement('span');
        swatch.className = 'swatch';
        swatch.style.background = tool.color;
        button.append(swatch);
      }
      button.append(tool.label);
      section.append(button);
    }
    if (section.childElementCount === 1) {
      continue;
    }
    if (!root.childElementCount) {
      section.classList.add('ui-surface');
    }
    root.append(section);
  }
}

/**
 * 画面の状態から、パレットに表示するボタンと無効表示を更新する。
 * @param root パレット
 * @param context 現在の画面
 * @returns なし
 */
export function updateToolPalette(root: HTMLElement, context: ToolPaletteContext): void {
  for (const section of root.children) {
    let visible = false;
    for (const button of section.querySelectorAll<EditorButton>('button, wa-button')) {
      const state = getToolAvailability(context, root.dataset.toolPalette!, button.dataset.paletteTool ?? '');
      button.hidden = state === 'hidden';
      button.disabled = state !== 'enabled';
      visible ||= !button.hidden;
    }
    (section as HTMLElement).hidden = !visible;
  }
}

/**
 * パレット上の操作が現在の画面で許可されるか調べる。
 * @param root パレット
 * @param button 操作ボタン
 * @param context 現在の画面
 * @returns 操作可能か
 */
export function canUsePaletteTool(root: HTMLElement, button: HTMLElement, context: ToolPaletteContext): boolean {
  return getToolAvailability(context, root.dataset.toolPalette!, button.dataset.paletteTool ?? '') === 'enabled';
}

/**
 * パレットの並びと色を保って全図面の選択対象を取り出す。
 * @param なし
 * @returns グループと選択項目
 */
export function selectionFilterGroups() {
  const result: [string, PaletteTool[]][] = [];
  for (const [title, items] of groups) {
    if (title === '操作') {
      continue;
    }
    const entries: PaletteTool[] = [];
    for (const item of items) {
      if (['route', 'track-connect', 'plan-connect', 'dig', 'fill', 'light'].includes(item.id)) {
        continue;
      }
      entries.push(item.id === 'set-route' ? { ...item, label: '設定ルート' } : item);
      if (item.id === 'wall') {
        entries.push({ id: 'pillar', label: '柱', modes: plan });
      }
    }
    if (entries.length) {
      result.push([title, entries]);
    }
  }
  return result;
}
