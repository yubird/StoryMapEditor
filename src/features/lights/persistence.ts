import { validateUserPresetCount } from '../../models/presets.ts';
import { ceilingHeight } from '../fixture-presets/model.ts';
import type { Edge } from '../../models/map.ts';
import { point } from '../../utils/grid.ts';
import { standard, watts, type Light, type Preset, type Setting } from './model.ts';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const surfaceNames = { ground: '地面・床', wall: '壁・塀', ceiling: '天井' } as const;

/**
 * 不正な光源データを拒否する。
 * @param なし
 * @returns 正常復帰しない
 */
function invalid(): never {
  throw new Error('光源の保存データが不正です。');
}
/**
 * 保存項目を検査する。
 * @param value JSON値
 * @returns 項目の辞書
 */
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    invalid();
  }
  return value as Record<string, unknown>;
}
/**
 * 重複しないUUIDを読む。
 * @param value 識別子
 * @param used 登録済みID
 * @returns 検証済みID
 */
function identifier(value: unknown, used: Set<string>): string {
  if (typeof value !== 'string' || !uuid.test(value) || used.has(value)) {
    invalid();
  }
  used.add(value);
  return value;
}
/**
 * 設置設定を復元する。
 * @param value 保存値
 * @returns 検証済み設定
 */
function readSettings(value: unknown): Setting {
  const { name, surface, watts: power, heightCm } = record(value);
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 300 ||
    typeof power !== 'number' ||
    !watts.includes(power)
  ) {
    invalid();
  }
  if (surface !== 'wall' && surface !== 'ceiling' && surface !== 'ground') {
    invalid();
  }
  const setting: Setting = { name, surface: surfaceNames[surface], watts: power };
  if ('fitToCeiling' in record(value)) {
    invalid();
  }
  if (surface === 'ceiling') {
    setting.height = ceilingHeight(heightCm);
  } else {
    if (
      typeof heightCm !== 'number' ||
      heightCm % 10 !== 0 ||
      heightCm < 10 ||
      heightCm > (surface === 'wall' ? 180 : 1000)
    ) {
      invalid();
    }
    setting.height = heightCm;
  }
  return setting;
}
/**
 * 設置設定を保存用に変換する。
 * @param setting 設定
 * @returns 保存値
 */
function saveSettings(setting: Setting) {
  return {
    name: setting.name,
    surface: setting.surface === '壁・塀' ? 'wall' : setting.surface === '天井' ? 'ceiling' : 'ground',
    watts: setting.watts,
    heightCm: setting.surface === '天井' ? (setting.height ?? 220) : setting.height,
  };
}
/**
 * 作品の追加プリセットを標準と合わせて復元する。
 * @param value ファイルの内容
 * @returns 表示用一覧
 */
export function readLightPresets(value: unknown): Preset[] {
  const { presets } = record(value);
  const ids = new Set<string>();
  if (!Array.isArray(presets)) {
    invalid();
  }
  validateUserPresetCount(presets.length, '光源プリセット');
  const result = [{ ...standard }];
  for (const item of presets) {
    const raw = record(item);
    const setting = readSettings(raw.settings);
    if (setting.surface === '天井' && setting.height !== 220) {
      invalid();
    }
    result.push({ id: identifier(raw.id, ids), ...setting });
  }
  return result;
}
/**
 * 作品が持つ追加分だけを書き出す。
 * @param values 標準を含む一覧
 * @returns 保存用データ
 */
export function saveLightPresets(values: Preset[] = []) {
  const presets = [];
  for (const item of values) {
    if (item.id !== standard.id) {
      presets.push({ id: item.id, settings: saveSettings(item) });
    }
  }
  readLightPresets({ presets });
  return { presets };
}
/**
 * 図面の配置情報に変換する。
 * @param light 配置光源
 * @param division 分割数
 * @returns 保存値
 */
export function saveLight(light: Light, division: number) {
  const base = { id: light.id, position: point(light.cell.x, light.cell.y, division), settings: saveSettings(light) };
  if (light.surface !== '壁・塀') {
    return base;
  }
  const faces = light.edges.map(
    /**
     * 取付面を保存する。
     * @param edge 辺
     * @returns 取付面
     */
    edge => ({ edge, inset: light.insets[edge] }),
  );
  const axis = ['left', 'right'].includes(light.edges[0]) ? 'y' : 'x';
  return {
    ...base,
    mount: { faces, ...(light.capCenter ? { endOffset: light.capCenter[axis] - light.cell[axis] } : {}) },
  };
}
/**
 * 分割セル座標と壁面の取付位置を復元する。
 * @param value 光源配列
 * @param grid 図面寸法
 * @returns 配置光源
 */
export function readLights(value: unknown, grid: Record<string, unknown>): Light[] {
  if (!Array.isArray(value)) {
    invalid();
  }
  const ids = new Set<string>();
  const result: Light[] = [];
  const n = Number(grid.division);
  for (const item of value) {
    const raw = record(item);
    const p = record(raw.position);
    const setting = readSettings(raw.settings);
    for (const [coord, limit] of [
      ['X', grid.cols],
      ['Y', grid.rows],
      ['SX', n],
      ['SY', n],
    ] as const) {
      const v = p[coord];
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v >= Number(limit)) {
        invalid();
      }
    }
    const cell = { x: Number(p.X) * n + Number(p.SX), y: Number(p.Y) * n + Number(p.SY) };
    const light: Light = { ...setting, id: identifier(raw.id, ids), cell, edges: [], insets: {} };
    if (setting.surface === '壁・塀') {
      const { faces, endOffset } = record(raw.mount);
      if (!Array.isArray(faces) || !faces.length || faces.length > 2) {
        invalid();
      }
      const axes = new Set<string>();
      for (const face of faces) {
        const { edge, inset } = record(face);
        if (
          (edge !== 'top' && edge !== 'bottom' && edge !== 'left' && edge !== 'right') ||
          (inset !== 0 && inset !== 0.375)
        ) {
          invalid();
        }
        const axis = edge === 'left' || edge === 'right' ? 'x' : 'y';
        if (axes.has(axis)) {
          invalid();
        }
        axes.add(axis);
        light.edges.push(edge);
        light.insets[edge] = inset;
      }
      if (endOffset !== undefined) {
        const edge: Edge = light.edges[0];
        if (
          faces.length !== 1 ||
          light.insets[edge] !== 0 ||
          typeof endOffset !== 'number' ||
          !Number.isFinite(endOffset) ||
          endOffset < 0 ||
          endOffset > 1
        ) {
          invalid();
        }
        light.capCenter = axes.has('x')
          ? { x: cell.x + Number(edge === 'right'), y: cell.y + endOffset }
          : { x: cell.x + endOffset, y: cell.y + Number(edge === 'bottom') };
      }
    } else if (raw.mount !== undefined) {
      invalid();
    }
    result.push(light);
  }
  return result;
}
