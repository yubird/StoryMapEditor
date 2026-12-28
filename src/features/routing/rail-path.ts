/**
 * @file 地域の線路を接続点で分け、指定した駅間で走行距離が最短の区間列を求める。
 * @see [地域・間取りの線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import type { Cell, MapDocument } from '../../models/map.ts';
import { buildTrackGraph, type TrackBoundary, type TrackMark, type TrackNode } from '../track/graph.ts';
import { push, pop } from './frontier.ts';
import { lengthOf } from './network.ts';

/** points は描画・距離算出用の分割セル座標で、作品への保存対象外。 */
export interface RailSection {
  trackId: string;
  from: TrackBoundary;
  to: TrackBoundary;
  points: Cell[];
}
/** 通過駅も含め、隣り合う駅の接続面間に1組ずつ区間列を持つ。 */
export interface RailPath {
  stationIds: string[];
  legs: RailSection[][];
}

interface Vertex {
  point: Cell;
  stationId?: string;
  edges: Edge[];
}
interface Edge {
  to: Vertex;
  distance: number;
  section?: RailSection;
}
type Mark = TrackMark & { vertex: Vertex };
type Candidate = { vertex: Vertex; estimate: number; previous?: Candidate; section?: RailSection };

/**
 * 走行方向に合わせて線路の端点と描画順を反転する。
 * @param section 線路の一区間
 * @returns 復路の区間
 */
function reverseSection(section: RailSection): RailSection {
  return { trackId: section.trackId, from: section.to, to: section.from, points: [...section.points].reverse() };
}

/**
 * 探索・復元で共通の線路上の通過点を順に加える。
 * @param points 始点までの描画座標
 * @param a 始点
 * @param b 終点
 * @returns なし
 */
function appendPoints(points: Cell[], a: Mark, b: Mark): void {
  if (a.center) {
    points.push(a.center);
  }
  if (b.center) {
    points.push(b.center);
  }
  points.push(b.vertex.point);
}

/**
 * 線路上の隣接する接続点を結ぶ。駅面・施設面に出るときだけ端のセル中央を経由する。
 * @param trackId 線路ID
 * @param a 始点側の接続点
 * @param b 終点側の接続点
 * @returns なし
 */
function linkTrack(trackId: string, a: Mark, b: Mark): void {
  const points = [a.vertex.point];
  appendPoints(points, a, b);
  let distance = 0;
  for (let i = 1; i < points.length; i++) {
    distance += lengthOf(points[i - 1], points[i]);
  }
  const section = { trackId, from: a.boundary, to: b.boundary, points };
  a.vertex.edges.push({ to: b.vertex, distance, section });
  b.vertex.edges.push({ to: a.vertex, distance, section: reverseSection(section) });
}

/**
 * 駅の接続面を登録し、同一駅の他の接続面との間に構内走行用の辺を張る。
 * @param ports 駅別の接続面
 * @param id 駅ID
 * @param vertex 追加する接続面
 * @returns なし
 */
function linkStation(ports: Map<string, Vertex[]>, id: string, vertex: Vertex): void {
  const group = ports.get(id) ?? [];
  vertex.stationId = id;
  for (const other of group) {
    const distance = lengthOf(vertex.point, other.point);
    vertex.edges.push({ to: other, distance });
    other.edges.push({ to: vertex, distance });
  }
  group.push(vertex);
  ports.set(id, group);
}

/**
 * 駅・線路の配置を固定した作成・再編集の間だけ使う接続網を作る。
 * @param doc 地域
 * @param cuts 線路別に端点と分岐を記録する先
 * @returns 駅ごとの出発候補
 */
function buildPorts(doc: MapDocument, cuts: Map<string, Mark[]>): Map<string, Vertex[]> {
  const graph = buildTrackGraph(doc);
  const ports = new Map<string, Vertex[]>();
  const vertices = new Map<TrackNode, Vertex>();
  for (const asset of doc.facilities) {
    if (asset.kind === 'station') {
      ports.set(asset.id, []);
    }
  }
  for (const node of graph.nodes.values()) {
    const vertex: Vertex = { point: node.point, edges: [] };
    vertices.set(node, vertex);
    if (node.stationId) {
      linkStation(ports, node.stationId, vertex);
    }
  }
  const mapped = new Map<TrackMark, Mark>();
  for (const [id, marks] of graph.lines) {
    const routeMarks: Mark[] = [];
    for (const mark of marks) {
      const routeMark = { ...mark, vertex: vertices.get(mark.node)! };
      mapped.set(mark, routeMark);
      routeMarks.push(routeMark);
    }
    cuts.set(id, routeMarks);
  }
  for (const span of graph.spans) {
    linkTrack(span.trackId, mapped.get(span.start)!, mapped.get(span.end)!);
  }
  return ports;
}

/**
 * 構内走行で駅間を区切り、途中で乗り入れなかった分岐を区間の参照から除く。
 * @param goal 到着した接続面の探索履歴
 * @param reverse 指定方向と探索方向が逆か
 * @returns 指定順での駅と線路
 */
function restore(goal: Candidate, reverse: boolean): RailPath {
  const steps: Candidate[] = [];
  let start = goal;
  while (start.previous) {
    steps.push(start);
    start = start.previous;
  }
  if (!reverse) {
    steps.reverse();
  }
  const stationIds = [(reverse ? goal : start).vertex.stationId!];
  const legs: RailSection[][] = [[]];
  for (const step of steps) {
    if (!step.section) {
      stationIds.push(step.vertex.stationId!);
      legs.push([]);
      continue;
    }
    const leg = legs.at(-1)!;
    const last = leg.at(-1);
    const section = reverse ? reverseSection(step.section) : step.section;
    if (last?.trackId === section.trackId) {
      last.to = section.to;
      last.points.push(...section.points.slice(1));
    } else if (step.estimate > step.previous!.estimate) {
      leg.push({ ...section, points: [...section.points] });
    }
  }
  stationIds.push((reverse ? start : goal).vertex.stationId!);
  return { stationIds, legs };
}

/**
 * 自線の端点または接続した分岐の端点を照合する。
 * @param marks 線路上の全接続点
 * @param boundary 保存された端点
 * @returns 走行順を決める位置
 */
function markIndex(marks: Mark[], boundary: TrackBoundary): number {
  for (const [index, mark] of marks.entries()) {
    if (mark.boundary.trackId === boundary?.trackId && mark.boundary.end === boundary.end) {
      return index;
    }
  }
  throw new Error('軌道ルートの端点または分岐が不正です。');
}

/** 線路編集が始まると破棄する、地域内の駅間経路の問い合わせ先。 */
export class RailNetwork {
  private readonly cuts = new Map<string, Mark[]>();
  private readonly ports: Map<string, Vertex[]>;

  /**
   * 駅と線路の接続を一度だけ調べる。
   * @param doc 地域
   * @returns 駅間の接続網
   */
  constructor(doc: MapDocument) {
    this.ports = buildPorts(doc, this.cuts);
  }

  /**
   * 保存された区間を順にたどり、現在の分岐・接続面から描画座標を復元する。
   * @param from 出発駅
   * @param to 到着駅
   * @param leg 保存された線路と両端の参照
   * @returns 走行順の区間列
   */
  restoreLeg(from: string, to: string, leg: Omit<RailSection, 'points'>[]): RailSection[] {
    const sections: RailSection[] = [];
    let previous: Vertex | undefined;
    const issue = '軌道ルートの駅と線路がつながっていません。';
    for (const section of leg) {
      const marks = this.cuts.get(section.trackId);
      if (!marks) {
        throw new Error('軌道ルートの線路が見つかりません。');
      }
      const start = markIndex(marks, section.from);
      const end = markIndex(marks, section.to);
      if (marks[start].vertex === marks[end].vertex) {
        throw new Error(issue);
      }
      const first = marks[start].vertex;
      if (previous ? previous !== first : first.stationId !== from) {
        throw new Error(issue);
      }
      const points = [first.point];
      const step = Math.sign(end - start);
      for (let i = start; i !== end; i += step) {
        const a = marks[i];
        const b = marks[i + step];
        if (a.vertex !== b.vertex) {
          appendPoints(points, a, b);
        }
      }
      sections.push({ ...section, points });
      previous = marks[end].vertex;
    }
    if (from === to || previous?.stationId !== to) {
      throw new Error(issue);
    }
    return sections;
  }

  /**
   * 線路未接続の駅も開始候補とし、一般施設を除外する。
   * @param id 配置物ID
   * @returns 駅なら真
   */
  hasStation(id: string): boolean {
    return this.ports.has(id);
  }

  /**
   * 駅IDの順に探索し、逆向きの指定でも同じ経路を返す。
   * @param from 出発駅ID
   * @param to 到着駅ID
   * @returns 最短経路。同駅・未接続なら未定義
   */
  path(from: string, to: string): RailPath | undefined {
    const reverse = from > to;
    const start = this.ports.get(reverse ? to : from);
    const goal = reverse ? from : to;
    if (from === to || !start?.length || !this.ports.get(goal)?.length) {
      return undefined;
    }
    const best = new Map<Vertex, number>();
    const heap: Candidate[] = [];
    for (const vertex of start) {
      best.set(vertex, 0);
      push(heap, { vertex, estimate: 0 });
    }
    while (heap.length) {
      const current = pop(heap);
      if (best.get(current.vertex)! < current.estimate) {
        continue;
      }
      if (current.vertex.stationId === goal) {
        return restore(current, reverse);
      }
      for (const edge of current.vertex.edges) {
        // 構内は任意の接続面同士が直結しており、続けて構内を走る必要はない。
        if (!edge.section && !current.section) {
          continue;
        }
        const estimate = current.estimate + edge.distance;
        if (estimate >= (best.get(edge.to) ?? Infinity)) {
          continue;
        }
        best.set(edge.to, estimate);
        push(heap, { vertex: edge.to, estimate, previous: current, section: edge.section });
      }
    }
    return undefined;
  }
}

/**
 * 連続乗車時の走行距離を、途中駅の到着面と出発面を結ぶ直線も含めて求める。
 * @param doc 地域の縮尺
 * @param legs 隣接駅ごとの線路
 * @returns 距離（m）
 */
export function railMeters(doc: Pick<MapDocument, 'cellMeters' | 'division'>, legs: RailSection[][]): number {
  let distance = 0;
  let previous: Cell | undefined;
  for (const leg of legs) {
    for (const section of leg) {
      for (const point of section.points) {
        if (previous) {
          distance += lengthOf(previous, point);
        }
        previous = point;
      }
    }
  }
  return (distance * doc.cellMeters) / doc.division;
}
