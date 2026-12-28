/**
 * @file 線路の端点と明示分岐を共有接続点と区間に展開し、描画と駅間探索へ渡す。
 * @see [地域・間取りの線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import type { Cell, Facility } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';
import { activeTrackConnection, trackCenter, trackEndpoint, trackStations } from './geometry.ts';
import type { TrackSegment, TrackSurface } from './model.ts';

export interface TrackBoundary {
  trackId: string;
  end: 'start' | 'end';
}

/** 同じ接続点には複数の区間が出入りできる。駅構内の移動は含めない。 */
export interface TrackNode {
  id: string;
  point: Cell;
  stationId?: string;
  facilityId?: string;
  degree: number;
}

/** 分岐の参照元。駅・施設の外周への短い引き出しだけセル中央を経由する。 */
export interface TrackMark {
  node: TrackNode;
  boundary: TrackBoundary;
  center?: Cell;
  offset: number;
}

export interface TrackSpan {
  trackId: string;
  start: TrackMark;
  end: TrackMark;
}

export interface TrackGraph {
  nodes: Map<string, TrackNode>;
  lines: Map<string, TrackMark[]>;
  spans: TrackSpan[];
}

/**
 * 線路の並びを変えても接続点の採番と同距離探索の順序を変えない。
 * @param a 一方の線路
 * @param b 他方の線路
 * @returns ID順
 */
function compareTracks(a: TrackSegment, b: TrackSegment): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * 分岐を並べて同じ線路上の同一点を共有する。参照名は復元のため残す。
 * @param marks 始終端と分岐の一覧
 * @param aliases 同一点に集まった分岐の代表
 * @returns なし
 */
function orderMarks(marks: TrackMark[], aliases: Map<TrackNode, TrackNode>): void {
  marks.sort(
    /**
     * 始点からの位置で並べる。
     * @param a 一方の接続点
     * @param b 他方の接続点
     * @returns 始点側からの順
     */
    (a, b) => a.offset - b.offset,
  );
  for (let i = 1; i < marks.length; i++) {
    const a = marks[i - 1].node;
    const b = marks[i].node;
    // 駅面は分岐が載るセル中央と別の点。施設の復元前も区別する。
    if (marks[i - 1].center || marks[i].center) {
      continue;
    }
    if (a !== b && a.point.x === b.point.x && a.point.y === b.point.y) {
      const first = representative(aliases, a);
      const second = representative(aliases, b);
      if (first !== second) {
        aliases.set(second, first);
      }
    }
  }
}

/**
 * 分岐が複数の線路で共有される場合に同じ接続点を返す。
 * @param aliases 同じ接続点の対応
 * @param node 端点
 * @returns 代表の接続点
 */
function representative(aliases: Map<TrackNode, TrackNode>, node: TrackNode): TrackNode {
  let root = node;
  while (aliases.has(root)) {
    root = aliases.get(root)!;
  }
  if (root !== node) {
    aliases.set(node, root);
  }
  return root;
}

/**
 * 旧線分の参照から接続網を構築する。未接続端と線分途中の接近を読み込み時に補正しない。
 * @param surface 線路を含む図面
 * @returns 接続点、元線路ごとの境界と区間
 */
export function buildTrackGraph(surface: TrackSurface): TrackGraph {
  const lines = new Map<string, TrackMark[]>();
  const nodes = new Map<string, TrackNode>();
  const spans: TrackSpan[] = [];
  const tracks = new Map<string, TrackSegment>();
  const assets = new Map<string, Facility>();
  const free = new Map<string, TrackNode>();
  const aliases = new Map<TrackNode, TrackNode>();
  if (!surface.trackLines?.length) {
    return { nodes, lines, spans };
  }
  for (const asset of trackStations(surface)) {
    assets.set(asset.id, asset);
  }
  for (const line of [...surface.trackLines].sort(compareTracks)) {
    tracks.set(line.id, line);
    lines.set(line.id, []);
  }
  for (const line of tracks.values()) {
    for (const end of ['start', 'end'] as const) {
      const stored = line[end === 'start' ? 'startConnection' : 'endConnection'];
      const target = stored && 'trackId' in stored ? tracks.get(stored.trackId) : undefined;
      const asset =
        stored && !('trackId' in stored)
          ? assets.get('stationId' in stored ? stored.stationId : stored.facilityId)
          : undefined;
      const local = {
        cols: surface.cols,
        rows: surface.rows,
        division: surface.division,
        trackLines: target ? [target] : [],
        facilities: asset ? [asset] : [],
      };
      const connection = activeTrackConnection(local, line, end);
      const point = trackEndpoint(local, line, end);
      const boundary = { trackId: line.id, end };
      let node: TrackNode = { id: line.id + ':' + end, point, degree: 0 };
      let center: Cell | undefined;
      if (!stored) {
        const id = key(point.x, point.y);
        node = free.get(id) ?? node;
        free.set(id, node);
      } else if (connection && 'trackId' in connection && target) {
        const a = trackCenter(target, 'start', surface.division);
        const b = trackCenter(target, 'end', surface.division);
        const offset = Math.hypot(point.x - a.x, point.y - a.y) / Math.hypot(b.x - a.x, b.y - a.y);
        lines.get(target.id)!.push({ node, boundary, offset });
      } else if (!('trackId' in stored)) {
        if (connection) {
          Object.assign(node, connection);
        }
        center = trackCenter(line, end, surface.division);
      }
      lines.get(line.id)!.push({ node, boundary, offset: end === 'start' ? -1 : 2, center });
    }
  }
  for (const marks of lines.values()) {
    orderMarks(marks, aliases);
  }
  for (const [trackId, marks] of lines) {
    let start: TrackMark | undefined;
    for (const mark of marks) {
      mark.node = representative(aliases, mark.node);
      nodes.set(mark.node.id, mark.node);
      if (start && start.node !== mark.node) {
        start.node.degree++;
        mark.node.degree++;
        spans.push({ trackId, start, end: mark });
      }
      start = mark;
    }
  }
  return { nodes, lines, spans };
}
