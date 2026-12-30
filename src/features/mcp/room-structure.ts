/**
 * @file 部屋の構造や光源を場所の照会用にまとめる。
 * @see [場所の詳細](../../../docs/specs/L6/mcp/mcp.get-place.md)
 */
import type { Cell } from '../../models/map.ts';
import { key, position } from '../../utils/grid.ts';
import type { Light } from '../lights/model.ts';
import { FIXTURE_CEILING_HEIGHT_CM } from '../fixture-presets/model.ts';
import { fixtureOffsets, wallLength } from '../floorplan/document.ts';
import { shapeMembership } from '../canvas/shape-index.ts';
import type { Floorplan, PlanFixture } from '../floorplan/model.ts';
import { fixtureSummary } from './fixtures.ts';
import { bearing } from './bearing.ts';
import type { Place, PlaceData } from './places.ts';

/**
 * MCP照会用に設置時の数値と位置を返す。
 * @param light 配置光源
 * @param division 分割数
 * @returns 照会データ
 */
export function describeLight(light: Light, division: number) {
  return {
    id: light.id,
    presetName: light.name,
    surface: light.surface,
    position: { x: light.cell.x / division, y: light.cell.y / division },
    equivalentLedWatts: light.watts,
    heightCm: light.height ?? FIXTURE_CEILING_HEIGHT_CM,
    ...(light.surface === '天井' ? { heightIsReference: false } : {}),
  };
}

/**
 * 光源を床材と登録部屋に対応付ける。
 * @param light 配置光源
 * @param division 分割数
 * @param plan 所属階
 * @returns 設置設定と同じセルの所属情報
 */
export function lightLocation(light: Light, division: number, plan?: Floorplan) {
  const value = key(light.cell.x, light.cell.y);
  const room = plan?.rooms.find(
    /**
     * 設置側のセルが属する部屋を探す。
     * @param item 部屋
     * @returns 範囲に含むか
     */
    item => shapeMembership(item.cells).has(value),
  );
  return {
    ...describeLight(light, division),
    ...(plan && {
      registeredRoom: room ? { id: room.id, name: room.name } : null,
      floorMaterial: plan.floors[value] ?? null,
    }),
  };
}

interface Portion {
  wallId: string;
  kind: string;
  start: Cell;
  end: Cell;
  direction: string;
  sharedWith: string | null;
  lengthMeters: number;
}
/**
 * 指定した部屋に実際に掛かる壁・塀の区間と建具を集計する。
 * @param subject 登録部屋
 * @param data 現在階のスナップショット
 * @returns 接する壁・開口・隣室
 */
export function roomStructure(subject: Place, data: PlaceData) {
  const n = data.division;
  const roomsByCell = new Map<string, Place>();
  const own = new Set(subject.cells);
  for (const room of data.places) {
    if (room.kind === 'room' && room.id !== subject.id) {
      for (const value of room.cells ?? []) {
        roomsByCell.set(value, room);
      }
    }
  }
  const walls: Portion[] = [];
  const fixtures: ReturnType<typeof fixtureSummary>[] = [];
  const adjacent = new Map<string, { id: string; name: string }>();
  const lights = [];
  for (const light of data.lights ?? []) {
    if (own.has(key(light.cell.x, light.cell.y))) {
      lights.push(describeLight(light, n));
    }
  }
  const counts = { walls: 0, fences: 0, doors: 0, windows: 0, lights: lights.length };
  const byWall = new Map<string, PlanFixture[]>();
  for (const fixture of data.fixtures) {
    const list = byWall.get(fixture.parentId) ?? [];
    list.push(fixture);
    byWall.set(fixture.parentId, list);
  }
  for (const wall of data.walls) {
    const a = position(wall.start, n);
    const b = position(wall.end, n);
    const dx = Math.sign(b.x - a.x);
    const dy = Math.sign(b.y - a.y);
    /**
     * 親壁上のオフセットを基準セルに戻す。
     * @param offset 分割セル距離
     * @returns 図面座標
     */
    function at(offset: number): Cell {
      return { x: (a.x + dx * offset) / n, y: (a.y + dy * offset) / n };
    }
    const length = wallLength(wall, n);
    const runs: { from: number; to: number; direction: string; sharedWith: string | null }[] = [];
    for (let offset = 0; offset < length; offset++) {
      const x = a.x + dx * offset + Math.min(0, dx);
      const y = a.y + dy * offset + Math.min(0, dy);
      const first = key(x - (dy ? 1 : 0), y - (dx ? 1 : 0));
      const second = key(x, y);
      const before = own.has(first);
      const after = own.has(second);
      if (!before && !after) {
        continue;
      }
      const other = before === after ? undefined : roomsByCell.get(before ? second : first);
      if (other) {
        adjacent.set(other.id, { id: other.id, name: other.name });
      }
      const sign = before ? 1 : -1;
      const direction = before === after ? '室内' : bearing(dy ? sign : 0, dx ? sign : 0, data.north);
      const sharedWith = other?.id ?? null;
      const last = runs.at(-1);
      if (last && last.to === offset && last.direction === direction && last.sharedWith === sharedWith) {
        last.to++;
      } else {
        runs.push({ from: offset, to: offset + 1, direction, sharedWith });
      }
    }
    if (!runs.length) {
      continue;
    }
    counts[wall.kind === 'wall' ? 'walls' : 'fences']++;
    for (const run of runs) {
      walls.push({
        wallId: wall.id,
        kind: wall.kind,
        start: at(run.from),
        end: at(run.to),
        direction: run.direction,
        sharedWith: run.sharedWith,
        lengthMeters: (run.to - run.from) / n,
      });
    }
    for (const fixture of byWall.get(wall.id) ?? []) {
      const range = fixtureOffsets(fixture, n);
      const directions = new Set<string>();
      for (const run of runs) {
        if (range.start < run.to && range.end > run.from) {
          directions.add(run.direction);
        }
      }
      if (!directions.size) {
        continue;
      }
      counts[fixture.kind === 'door' ? 'doors' : 'windows']++;
      fixtures.push(fixtureSummary(fixture, at(range.start), at(range.end), [...directions]));
    }
  }
  return { counts, walls, fixtures, lights, adjacentRooms: [...adjacent.values()] };
}
