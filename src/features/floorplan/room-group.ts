/**
 * @file 部屋群の移動、複製、反転と関連要素の位置を扱う。
 * @see [部屋群の配置判定とモデル更新](../../../docs/specs/L3/model.move-room.md)
 */
import { cloneDrawing } from '../../models/tile-layer.ts';
import { placeRoomLights } from '../lights/model.ts';
import type { Cell, CellKey, GridPoint } from '../../models/map.ts';
import type { Floorplan } from './model.ts';
import { cell, key, point, position, bounds } from '../../utils/grid.ts';
import { roomContents, roomMatches, selectRoomCells, validateRoomPlacement } from './rooms.ts';
import { roomLabelPosition } from './room-label.ts';
import { objectLabelPosition, validateObjects } from '../placed-assets/objects.ts';
import { validatePillars } from './pillars.ts';
import { mergeRoomWalls } from './room-merge.ts';
import { connectionCells } from './levels.ts';

export interface MirrorAxis {
  axis: 'x' | 'y';
  value: number;
}
/**
 * 部屋群の内容を抽出し、反転と平行移動を施す。
 * @param source 元間取り
 * @param ids 部屋ID群
 * @param delta 平行移動
 * @param mirror 反転軸
 * @param copy コピーか
 * @param shared 選択外との共有壁を残すか
 * @returns 元に残す内容と配置内容
 */
export function roomGroupContents(
  source: Floorplan,
  ids: string[],
  delta: Cell,
  mirror: MirrorAxis | null,
  copy: boolean,
  shared: boolean,
) {
  const rooms = source.rooms.filter(
    /**
     * 選択部屋か調べる。
     * @param room 部屋
     * @returns 選択対象か
     */
    room => ids.includes(room.id),
  );
  if (
    !rooms.length ||
    rooms.length !== new Set(ids).size ||
    rooms.some(
      /**
       * 境界を検証する。
       * @param room 部屋
       * @returns 不正か
       */
      room => !roomMatches(source, room),
    )
  ) {
    throw new Error('部屋の境界が変更されています。「部屋を設定」で再設定してください。');
  }
  const cells = [
    ...new Set(
      rooms.flatMap(
        /**
         * 範囲を取り出す。
         * @param room 部屋
         * @returns セル
         */
        room => room.cells,
      ),
    ),
  ];
  const selected = new Set(cells);
  const selection = selectRoomCells(source, cells)!;
  for (const connection of source.connections ?? []) {
    if (
      connectionCells(connection, source.division).some(
        /**
         * 接続が範囲に触れるか調べる。
         * @param at セル
         * @returns 範囲内か
         */
        at => selected.has(at),
      )
    ) {
      throw new Error('階段・梯子を含む部屋群は移動・コピーできません。');
    }
  }
  const contents = roomContents(source, selection, { x: 0, y: 0 }, shared, copy);
  const moving = contents.moving;
  const n = source.division;
  /**
   * 点を反転して移す。
   * @param at 元位置
   * @param cellSize セルまたは矩形の幅
   * @returns 変換位置
   */
  function transform(at: Cell, cellSize = 0): Cell {
    return {
      x: (mirror?.axis === 'x' ? 2 * mirror.value - at.x - cellSize : at.x) + delta.x,
      y: (mirror?.axis === 'y' ? 2 * mirror.value - at.y - cellSize : at.y) + delta.y,
    };
  }
  /**
   * セル集合を変換する。
   * @param values 元セル
   * @returns 変換セル
   */
  function transformCells(values: CellKey[]): CellKey[] {
    return values.map(
      /**
       * セルを変換する。
       * @param value 元セル
       * @returns 変換キー
       */
      value => {
        const at = transform(cell(value), 1);
        return key(at.x, at.y);
      },
    );
  }
  /**
   * 保存座標を変換する。
   * @param value 元座標
   * @returns 変換座標
   */
  function transformPoint(value: GridPoint): GridPoint {
    const at = transform(position(value, n));
    return point(at.x, at.y, n);
  }
  moving.floors = Object.fromEntries(
    Object.entries(moving.floors).map(
      /**
       * 床を変換する。
       * @param entry セルと素材
       * @returns 変換床
       */
      ([value, material]) => [transformCells([value as CellKey])[0], material],
    ),
  );
  for (const light of moving.lights ?? []) {
    light.cell = transform(light.cell, 1);
    if (light.capCenter) {
      light.capCenter = transform(light.capCenter);
    }
    if (mirror) {
      const reflected =
        mirror.axis === 'x'
          ? ({ left: 'right', right: 'left', top: 'top', bottom: 'bottom' } as const)
          : ({ left: 'left', right: 'right', top: 'bottom', bottom: 'top' } as const);
      const insets = light.insets;
      light.insets = {};
      light.edges = light.edges.map(
        /**
         * 吸着面を反転する。
         * @param edge 元の辺
         * @returns 配置先の辺
         */
        edge => {
          const opposite = reflected[edge];
          light.insets[opposite] = insets[edge];
          return opposite;
        },
      );
    }
  }
  for (const wall of moving.walls) {
    wall.start = transformPoint(wall.start);
    wall.end = transformPoint(wall.end);
  }
  for (const fixture of moving.fixtures) {
    for (const end of ['start', 'end'] as const) {
      const at = position(fixture[end], n);
      fixture[end] = point(mirror?.axis === 'x' ? -at.x : at.x, mirror?.axis === 'y' ? -at.y : at.y, n);
    }
  }
  for (const object of moving.objects) {
    const origin = position(object.origin, n);
    const label = transform(objectLabelPosition(object, n));
    const reflected = object.cells.map(
      /**
       * 家具の相対形状を反転する。
       * @param value セル
       * @returns 反転セル
       */
      value => {
        const at = cell(value);
        return key(mirror?.axis === 'x' ? -at.x - 1 : at.x, mirror?.axis === 'y' ? -at.y - 1 : at.y);
      },
    );
    const b = bounds(reflected);
    const base = transform(origin);
    object.cells = reflected.map(
      /**
       * 原点を正規化する。
       * @param value セル
       * @returns 正規化セル
       */
      value => {
        const at = cell(value);
        return key(at.x - b.x, at.y - b.y);
      },
    );
    // 切り上げた余白は反転後も右・下に来るよう、原点を実寸の端に合わせる。
    const x = base.x + b.x + (mirror?.axis === 'x' ? (object.rectTrim?.right ?? 0) : 0);
    const y = base.y + b.y + (mirror?.axis === 'y' ? (object.rectTrim?.bottom ?? 0) : 0);
    object.origin = point(x, y, n);
    object.label = point(label.x - x, label.y - y, n);
  }
  for (const pillar of moving.pillars ?? []) {
    const at = transform(position(pillar.origin, n));
    pillar.origin = point(
      at.x - (mirror?.axis === 'x' ? pillar.width : 0),
      at.y - (mirror?.axis === 'y' ? pillar.height : 0),
      n,
    );
  }
  moving.rooms = rooms.map(
    /**
     * 部屋登録を変換する。
     * @param room 元部屋
     * @returns 配置部屋
     */
    room => {
      const at = transform(roomLabelPosition(room, n));
      return {
        ...structuredClone(room),
        id: copy ? crypto.randomUUID() : room.id,
        name: room.name,
        cells: transformCells(room.cells),
        label: point(at.x, at.y, n),
      };
    },
  );
  moving.labels = [];
  const labelIds = new Set<string>();
  for (const label of source.labels ?? []) {
    const count = label.cells.filter(
      /**
       * 範囲内を数える。
       * @param at セル
       * @returns 範囲内か
       */
      at => selected.has(at),
    ).length;
    if (!count) {
      continue;
    }
    if (count !== label.cells.length) {
      throw new Error('部屋群の境界をまたぐ名称範囲があります。先に範囲を調整してください。');
    }
    labelIds.add(label.id);
    moving.labels.push({
      ...cloneDrawing(label),
      id: copy ? crypto.randomUUID() : label.id,
      cells: transformCells(label.cells),
      label: transformPoint(label.label),
    });
  }
  if (!copy && source.labels) {
    contents.stationary.labels = source.labels.filter(
      /**
       * 同伴しない名称を残す。
       * @param label 名称
       * @returns 残すか
       */
      label => !labelIds.has(label.id),
    );
  }
  return { ...contents, cells: transformCells(cells) };
}
/**
 * 部屋群を一括配置し全体を検証する。
 * @param source 元間取り
 * @param ids 選択ID
 * @param delta 移動量
 * @param mirror 反転軸
 * @param copy コピーか
 * @param shared 外部共有壁を残すか
 * @param merge 壁を統合するか
 * @param root 全階の参照元
 * @returns 配置結果と解除部屋名
 */
export function placeRoomGroup(
  source: Floorplan,
  ids: string[],
  delta: Cell,
  mirror: MirrorAxis | null,
  copy: boolean,
  shared: boolean,
  merge: boolean,
  root?: Floorplan,
): { plan: Floorplan; released: string[] } {
  const { stationary, moving, cells } = roomGroupContents(source, ids, delta, mirror, copy, shared);
  validateRoomPlacement(source, { cells, portions: [] }, { x: 0, y: 0 }, stationary, moving, merge);
  for (const label of moving.labels ?? []) {
    const at = position(label.label, source.division);
    if (at.x < 0 || at.y < 0 || at.x >= source.cols * source.division || at.y >= source.rows * source.division) {
      throw new Error('名称の表示位置が描画領域外になります。');
    }
  }
  for (const room of moving.rooms) {
    const at = position(room.label!, source.division);
    if (at.x < 0 || at.y < 0 || at.x >= source.cols * source.division || at.y >= source.rows * source.division) {
      throw new Error('部屋の文字位置が描画領域外になります。');
    }
  }
  Object.assign(stationary.floors, moving.floors);
  stationary.walls.push(...moving.walls);
  stationary.fixtures.push(...moving.fixtures);
  stationary.objects.push(...moving.objects);
  if (source.pillars) {
    stationary.pillars = [...(stationary.pillars ?? []), ...(moving.pillars ?? [])];
  }
  if (source.labels) {
    stationary.labels = [...(stationary.labels ?? []), ...(moving.labels ?? [])];
  }
  const wallIds = new Set(
    moving.walls.map(
      /**
       * 壁IDを取る。
       * @param wall 壁
       * @returns ID
       */
      wall => wall.id,
    ),
  );
  const plan = merge ? mergeRoomWalls(stationary, wallIds) : stationary;
  validateObjects(plan);
  validatePillars(plan);
  const released: string[] = [];
  plan.rooms = [];
  for (const room of source.rooms) {
    if (!copy && ids.includes(room.id)) {
      continue;
    }
    if (roomMatches(source, room) && !roomMatches(plan, room)) {
      released.push(room.name);
    } else {
      plan.rooms.push(structuredClone(room));
    }
  }
  for (const room of moving.rooms) {
    if (!roomMatches(plan, room)) {
      throw new Error('移動先で部屋の閉塞範囲を維持できません。');
    }
    for (const other of plan.rooms) {
      if (
        other.cells.some(
          /**
           * 部屋重複を調べる。
           * @param at セル
           * @returns 重複か
           */
          at => room.cells.includes(at),
        )
      ) {
        throw new Error('移動先が登録済み部屋と重なります。');
      }
    }
    plan.rooms.push(room);
  }
  placeRoomLights(plan, moving.lights, root);
  return { plan, released };
}
