/**
 * @file 階の壁と寸法に照らして配置済み建具を検証する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import type { Division, GridPoint } from '../../models/map.ts';
import type { PlanWall } from '../floorplan/model.ts';
import { position } from '../../utils/grid.ts';
import { parseFixtureSettings, type PresetFixture } from './fixture.ts';

/** 各階にある建具一覧を検証するための親壁と寸法。 */
export interface FixtureFloorContext {
  cols: number;
  rows: number;
  division: Division;
  walls: readonly PlanWall[];
}

/**
 * 建具の保存値をオブジェクトとして取得する。
 * @param value 保存値
 * @returns オブジェクト
 */
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('建具データが不正です。');
  }
  return value as Record<string, unknown>;
}

/**
 * 親に相対の分割座標を検証する。
 * @param value 保存座標
 * @param floor 間取り寸法
 * @returns 座標
 */
function readPoint(value: unknown, floor: FixtureFloorContext): GridPoint {
  const point = object(value);
  const { X, Y, SX, SY } = point;
  if (
    ![X, Y, SX, SY].every(Number.isInteger) ||
    (X as number) < -floor.cols ||
    (X as number) > floor.cols ||
    (Y as number) < -floor.rows ||
    (Y as number) > floor.rows ||
    (SX as number) < 0 ||
    (SX as number) >= floor.division ||
    (SY as number) < 0 ||
    (SY as number) >= floor.division
  ) {
    throw new Error('建具の座標が不正です。');
  }
  const result = { X: X as number, Y: Y as number, SX: SX as number, SY: SY as number };
  const at = position(result, floor.division);
  if (at.x > floor.cols * floor.division || at.y > floor.rows * floor.division) {
    throw new Error('建具の座標が範囲外です。');
  }
  return result;
}

/**
 * 配置済みの建具を読み込み、種類・状態・親・座標・重複を検証する。
 * @param value 保存された建具一覧
 * @param floor 親壁と図面寸法
 * @param windowTopLimit 保存形式に応じた窓上端の上限
 * @returns 独立した建具一覧
 */
export function parseFloorFixtures(
  value: unknown,
  floor: FixtureFloorContext,
  windowTopLimit?: number,
): PresetFixture[] {
  if (!Array.isArray(value) || value.length > 100000) {
    throw new Error('建具一覧が不正です。');
  }
  const ids = new Set(
    floor.walls.map(
      /**
       * 壁IDを取得する。
       * @param wall 壁
       * @returns ID
       */
      wall => wall.id,
    ),
  );
  const occupied = new Map<string, Array<{ start: number; end: number }>>();
  const result: PresetFixture[] = [];
  for (const item of value) {
    const raw = object(item);
    const settings = parseFixtureSettings(raw, windowTopLimit);
    for (const key of [
      'fixtureVersion',
      'material',
      'materialId',
      'transparency',
      'waistHeightCm',
      'sillHeightCm',
      'openingHeightCm',
    ]) {
      if (key in raw) {
        throw new Error('建具に旧形式の項目は指定できません。');
      }
    }
    if (
      typeof raw.id !== 'string' ||
      !raw.id ||
      raw.id.length > 300 ||
      ids.has(raw.id) ||
      typeof raw.parentId !== 'string' ||
      !raw.parentId ||
      raw.parentId.length > 300
    ) {
      throw new Error('建具のIDまたは親が不正です。');
    }
    const wall = floor.walls.find(
      /**
       * 親壁を探す。
       * @param item 壁
       * @returns 一致するか
       */
      item => item.id === raw.parentId,
    );
    if (!wall || (settings.kind === 'window' && wall.kind !== 'wall')) {
      throw new Error('建具の親が不正です。');
    }
    const start = readPoint(raw.start, floor);
    const end = readPoint(raw.end, floor);
    const a = position(wall.start, floor.division);
    const b = position(wall.end, floor.division);
    const p = position(start, floor.division);
    const q = position(end, floor.division);
    const dx = Math.sign(b.x - a.x);
    const dy = Math.sign(b.y - a.y);
    const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const first = Math.abs(p.x) + Math.abs(p.y);
    const last = Math.abs(q.x) + Math.abs(q.y);
    if (
      (!dx && !dy) ||
      (dx && dy) ||
      p.x !== dx * first ||
      p.y !== dy * first ||
      q.x !== dx * last ||
      q.y !== dy * last ||
      first >= last ||
      last > length
    ) {
      throw new Error('建具が親壁の範囲外です。');
    }
    const ranges = occupied.get(wall.id) ?? [];
    if (
      ranges.some(
        /**
         * 既存建具との重なりを調べる。
         * @param range 配置済み範囲
         * @returns 重なるか
         */
        range => first < range.end && last > range.start,
      )
    ) {
      throw new Error('建具が重複しています。');
    }
    result.push({ id: raw.id, parentId: raw.parentId, start, end, ...settings });
    ids.add(raw.id);
    ranges.push({ start: first, end: last });
    occupied.set(wall.id, ranges);
  }
  return result;
}
