/**
 * @file 作品の地域ごとに共有接続点と線路上の通過順を保存し、編集・検証用に復元する。
 * @see [線路の保存](../../../docs/specs/L1/io.package-file.md)
 */
import type { GridPoint } from '../../models/map.ts';
import { buildTrackGraph, type TrackGraph, type TrackBoundary, type TrackMark } from './graph.ts';
import type { TrackSegment, TrackSurface } from './model.ts';
import { parseTrackLines } from './persistence.ts';

type Data = Record<string, unknown>;
interface NodeData {
  id: string;
  cell: GridPoint;
  stationId?: string;
  facilityId?: string;
}
interface LineData {
  id: string;
  nodes: string[];
  startOn?: string;
  endOn?: string;
  startCell?: GridPoint;
  endCell?: GridPoint;
}
interface NetworkData {
  nodes: NodeData[];
  lines: LineData[];
}

/**
 * 未定義の項目や配列を拒否する。
 * @param raw 入力
 * @param fields 許可する項目。省略時は対象外の項目も保つ
 * @returns 保存オブジェクト
 */
function object(raw: unknown, fields?: string[]): Data {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('線路の接続網が不正です。');
  }
  if (fields) {
    for (const name of Object.keys(raw)) {
      if (!fields.includes(name)) {
        throw new Error('線路の接続網に未定義の項目があります。');
      }
    }
  }
  return raw as Data;
}

/**
 * 指定した地域の範囲で、端点セルと線路IDを検査する。
 * @param info 地域の基本情報
 * @param value 編集用線分
 * @returns 検証した線分と接続網
 */
function network(info: Data, value: unknown) {
  const { cols, rows, division } = info;
  if (typeof cols !== 'number' || typeof rows !== 'number' || division !== 4) {
    throw new Error('地域の線路の寸法が不正です。');
  }
  const surface: TrackSurface = { cols, rows, division };
  const lines = parseTrackLines(value, surface);
  surface.trackLines = lines;
  return { lines, graph: buildTrackGraph(surface) };
}

/**
 * 端点セルの相違を調べる。斜線の同一点へ異なるセルから投影される場合がある。
 * @param a 代表のセル
 * @param b 線分の編集セル
 * @returns 相違の有無
 */
function differs(a: GridPoint, b: GridPoint): boolean {
  return a.X !== b.X || a.Y !== b.Y || a.SX !== b.SX || a.SY !== b.SY;
}

/**
 * 編集時の線分順を保ち、隣接する2点を一区間として記録する。
 * @param lines 元の線分
 * @param graph 共有点と分岐
 * @returns 作品用の接続網
 */
function encode(lines: TrackSegment[], graph: TrackGraph): NetworkData {
  const nodes = new Map<string, NodeData>();
  const result: LineData[] = [];
  for (const line of lines) {
    const marks = graph.lines.get(line.id)!;
    const entry: LineData = { id: line.id, nodes: [] };
    for (const mark of marks) {
      if (entry.nodes.at(-1) !== mark.node.id) {
        entry.nodes.push(mark.node.id);
      }
    }
    if (entry.nodes.length < 2) {
      throw new Error('線路の区間の長さがありません。');
    }
    for (const end of ['start', 'end'] as const) {
      const id = (end === 'start' ? marks[0] : marks[marks.length - 1]).node.id;
      const connection = line[end === 'start' ? 'startConnection' : 'endConnection'];
      const cell = line[end];
      const saved = nodes.get(id);
      if (!saved) {
        nodes.set(id, { id, cell, ...(connection && !('trackId' in connection) ? connection : {}) });
      } else if (differs(saved.cell, cell)) {
        entry[end === 'start' ? 'startCell' : 'endCell'] = cell;
      }
      if (connection && 'trackId' in connection) {
        entry[end === 'start' ? 'startOn' : 'endOn'] = connection.trackId;
      }
    }
    result.push(entry);
  }
  return { nodes: [...nodes.values()], lines: result };
}

/**
 * 共有点に基づいて編集用の線分を復元し、孤立点と分岐順の矛盾を拒否する。
 * @param info 地域の基本情報
 * @param value 接続網の保存値
 * @returns 編集用の線分と経路の参照先
 */
function decode(info: Data, value: unknown) {
  const raw = object(value, ['nodes', 'lines']);
  if (
    !Array.isArray(raw.nodes) ||
    !Array.isArray(raw.lines) ||
    raw.nodes.length > 200000 ||
    raw.lines.length > 100000
  ) {
    throw new Error('線路の接続点または区間の一覧が不正です。');
  }
  const nodes = new Map<string, Data>();
  for (const item of raw.nodes) {
    const node = object(item, ['id', 'cell', 'stationId', 'facilityId']);
    if (
      typeof node.id !== 'string' ||
      nodes.has(node.id) ||
      !node.cell ||
      ('stationId' in node && 'facilityId' in node)
    ) {
      throw new Error('線路の接続点が不正または重複しています。');
    }
    nodes.set(node.id, node);
  }
  const inputs: Data[] = [];
  const paths: string[][] = [];
  let total = 0;
  for (const item of raw.lines) {
    const line = object(item, ['id', 'nodes', 'startOn', 'endOn', 'startCell', 'endCell']);
    if (!Array.isArray(line.nodes) || line.nodes.length < 2 || (total += line.nodes.length) > 400000) {
      throw new Error('線路の区間が不正です。');
    }
    const path = line.nodes;
    paths.push(path);
    const input: Data = { id: line.id };
    for (const end of ['start', 'end'] as const) {
      const node = nodes.get(end === 'start' ? path[0] : path.at(-1));
      if (!node) {
        throw new Error('線路の接続点が見つかりません。');
      }
      const on = line[end === 'start' ? 'startOn' : 'endOn'];
      const field = end === 'start' ? 'startCell' : 'endCell';
      input[end] = field in line ? line[field] : node.cell;
      if (on !== undefined && ('stationId' in node || 'facilityId' in node)) {
        throw new Error('線路の端点の接続が重複しています。');
      }
      if (on !== undefined) {
        input[end + 'Connection'] = { trackId: on };
      } else if ('stationId' in node) {
        input[end + 'Connection'] = { stationId: node.stationId };
      } else if ('facilityId' in node) {
        input[end + 'Connection'] = { facilityId: node.facilityId };
      }
    }
    inputs.push(input);
  }
  const result = network(info, inputs);
  const expected = encode(result.lines, result.graph);
  if (expected.nodes.length !== nodes.size) {
    throw new Error('線路の接続点が余分です。');
  }
  for (const [i, line] of expected.lines.entries()) {
    const path = paths[i];
    if (line.nodes.length !== path.length) {
      throw new Error('線路の分岐数が一致しません。');
    }
    for (const [j, id] of line.nodes.entries()) {
      if (path[j] !== id) {
        throw new Error('線路の接続点または分岐順が一致しません。');
      }
    }
    for (const field of ['startCell', 'endCell'] as const) {
      if (field in raw.lines[i] !== !!line[field]) {
        throw new Error('線路の端点セルが不正です。');
      }
    }
  }
  return result;
}

/**
 * 走行する線路上の接続点IDと、編集用の端点参照を相互変換する。
 * @param graph 接続網
 * @param routes 軌道ルート一覧
 * @param saving 保存方向か
 * @returns 参照を変換したルート
 */
function routeReferences(graph: TrackGraph, routes: unknown, saving: boolean): Data[] {
  if (!Array.isArray(routes)) {
    throw new Error('軌道ルート一覧が不正です。');
  }
  const output: Data[] = [];
  for (const raw of routes) {
    const route = object(raw);
    if (!Array.isArray(route.legs)) {
      throw new Error('軌道ルートの区間が不正です。');
    }
    const legs: Data[][] = [];
    for (const leg of route.legs) {
      if (!Array.isArray(leg)) {
        throw new Error('軌道ルートの区間が不正です。');
      }
      const sections: Data[] = [];
      for (const item of leg) {
        const section = object(item);
        const marks = typeof section.trackId === 'string' ? graph.lines.get(section.trackId) : undefined;
        if (!marks) {
          throw new Error('軌道ルートの線路が見つかりません。');
        }
        sections.push({
          ...section,
          from: reference(marks, section.from, saving),
          to: reference(marks, section.to, saving),
        });
      }
      legs.push(sections);
    }
    output.push({ ...route, legs });
  }
  return output;
}

/**
 * 線路上に存在する境界だけを変換する。
 * @param marks 線路上の通過順
 * @param value 接続点IDまたは編集用の両端の参照
 * @param saving 保存方向か
 * @returns 反対形式の境界
 */
function reference(marks: TrackMark[], value: unknown, saving: boolean): string | TrackBoundary {
  const ref = saving ? object(value) : undefined;
  for (const { boundary, node } of marks) {
    if (ref ? boundary.trackId === ref.trackId && boundary.end === ref.end : node.id === value) {
      return saving ? node.id : boundary;
    }
  }
  throw new Error('軌道ルートの接続点が不正です。');
}

/**
 * 保存用コピーの地域だけを共有接続点に変換する。
 * @param region タイル分離前後の地域JSON
 * @returns なし
 */
export function writeRegionGraph(region: Data): void {
  const drawing = object(region.drawingData);
  if ('trackGraph' in drawing) {
    throw new Error('線路の接続網が重複しています。');
  }
  const { lines, graph } = network(object(region.mapInfo), drawing.trackLines);
  drawing.trackGraph = encode(lines, graph);
  delete drawing.trackLines;
  if ('railRoutes' in drawing) {
    drawing.railRoutes = routeReferences(graph, drawing.railRoutes, true);
  }
}

/**
 * 作品から読み取った地域のコピーで接続網を検証し、地域単体の内部表現へ戻す。
 * @param region 地域JSON
 * @returns なし
 */
export function restoreRegionGraph(region: Data): void {
  const drawing = object(region.drawingData);
  if ('trackLines' in drawing) {
    throw new Error('この保存形式では地域の線路に共有接続点が必要です。');
  }
  const { lines, graph } = decode(object(region.mapInfo), drawing.trackGraph);
  delete drawing.trackGraph;
  drawing.trackLines = lines;
  if ('railRoutes' in drawing) {
    drawing.railRoutes = routeReferences(graph, drawing.railRoutes, false);
  }
}

/**
 * 未表示地域の線路を変更せず履歴上のルートを保存用に変換する。
 * @param region 保存対象地域
 * @param routes 履歴上のルート
 * @returns 作品用の軌道ルート
 */
export function regionRouteReferences(region: Data, routes: unknown): Data[] {
  const { graph } = decode(object(region.mapInfo), object(region.drawingData).trackGraph);
  return routeReferences(graph, routes, true);
}
