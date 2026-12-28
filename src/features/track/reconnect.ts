/**
 * @file 地域の線路の未接続端を検出し、分岐と登録経路を保った再接続候補を作る。
 * @see [地域・間取りの線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import type { Cell, MapDocument } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';
import { connectTracks, trackCenter, trackSegmentError } from './geometry.ts';
import { buildTrackGraph } from './graph.ts';
import { closestTrackPoint, type TrackLine } from './line-geometry.ts';
import type { TrackSegment, TrackSurface } from './model.ts';
import { validateTrackLines } from './persistence.ts';

interface Candidate {
  line: TrackSegment;
  field: 'startConnection' | 'endConnection';
  target: TrackSegment;
  moves: boolean;
}

const epsilon = 1e-8;
const reconnectLimit = 0.5;

/**
 * 点が相手の線分途中にあり、枝線が並行しない場合だけ接続候補にする。
 * @param point 未接続端
 * @param far 反対端
 * @param target 相手の基本線
 * @param limit 分割セル単位の補正上限
 * @returns 接続候補か
 */
export function canReconnectTrackEnd(point: Cell, far: Cell, target: TrackLine, limit: number): boolean {
  const { start, end } = target;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.abs((far.x - point.x) * dy - (far.y - point.y) * dx) < epsilon) {
    return false;
  }
  const at = closestTrackPoint(target, point);
  if (!at || Math.hypot(at.x - point.x, at.y - point.y) > limit) {
    return false;
  }
  return Math.hypot(at.x - start.x, at.y - start.y) > epsilon && Math.hypot(at.x - end.x, at.y - end.y) > epsilon;
}

/**
 * 変更前の接続網から相手が一意な未接続端を選ぶ。通常の作図では変更した線路に関わる完全一致だけを扱う。
 * @param surface 線路の下書き
 * @param edited 作図・伸縮した線路IDの集合。一括再接続では省略
 * @returns 新たに接続した端点数
 */
export function repairTrackEnds(surface: TrackSurface, edited?: ReadonlySet<string>): number {
  const graph = buildTrackGraph(surface);
  const lines = new Map<string, TrackSegment>();
  const base = new Map<string, TrackLine>();
  for (const line of surface.trackLines ?? []) {
    lines.set(line.id, line);
    base.set(line.id, {
      start: trackCenter(line, 'start', surface.division),
      end: trackCenter(line, 'end', surface.division),
    });
  }
  const candidates: Candidate[] = [];
  const limit = edited ? epsilon : reconnectLimit;
  const changedLines: TrackLine[] = [];
  for (const id of edited ?? []) {
    const segment = base.get(id);
    if (segment) {
      changedLines.push(segment);
    }
  }
  for (const [id, marks] of graph.lines) {
    const line = lines.get(id)!;
    const first = marks[0];
    const last = marks[marks.length - 1];
    for (const mark of [first, last]) {
      const field = mark === first ? 'startConnection' : 'endConnection';
      if (line[field] || mark.node.degree !== 1) {
        continue;
      }
      const point = mark.node.point;
      const far = (mark === first ? last : first).node.point;
      if (edited && !edited.has(id)) {
        let touched = false;
        for (const segment of changedLines) {
          if (canReconnectTrackEnd(point, far, segment, limit)) {
            touched = true;
            break;
          }
        }
        if (!touched) {
          continue;
        }
      }
      let target: TrackSegment | undefined;
      for (const [other, segment] of base) {
        if (id === other || !canReconnectTrackEnd(point, far, segment, limit)) {
          continue;
        }
        if (target) {
          target = undefined;
          break;
        }
        target = lines.get(other);
      }
      if (target) {
        const projected = closestTrackPoint(base.get(target.id)!, point)!;
        candidates.push({ line, field, target, moves: projected.x !== point.x || projected.y !== point.y });
      }
    }
  }
  let count = 0;
  for (const { line, field, target, moves } of candidates) {
    const connection = { trackId: target.id };
    // 形状が変わる場合だけ、他の線や施設との衝突を候補ごとに調べる。
    if (!moves || !trackSegmentError(surface, { ...line, [field]: connection })) {
      line[field] = connection;
      count++;
    }
  }
  return count;
}

/**
 * 元の図面に触れず再接続と直線統合を試す。分岐・駅面と登録経路の参照を残す。
 * @param doc 編集前の地域
 * @returns 確定候補と処理件数
 */
export function regionReconnection(doc: MapDocument): {
  trackLines: TrackSegment[];
  connected: number;
  merged: number;
} {
  const draft = { ...doc, trackLines: structuredClone(doc.trackLines ?? []) };
  const connected = repairTrackEnds(draft);
  const graph = buildTrackGraph(draft);
  const fixed = new Set<string>();
  for (const route of doc.railRoutes ?? []) {
    for (const leg of route.legs) {
      for (const section of leg) {
        fixed.add(section.trackId);
        fixed.add(section.from.trackId);
        fixed.add(section.to.trackId);
      }
    }
  }
  const joins = new Set<string>();
  const blocked = new Set<string>();
  for (const node of graph.nodes.values()) {
    const k = key(node.point.x, node.point.y);
    if (node.degree !== 2 || node.stationId || node.facilityId || joins.has(k)) {
      blocked.add(k);
    } else {
      joins.add(k);
    }
  }
  for (const k of blocked) {
    joins.delete(k);
  }
  const merged = joins.size ? connectTracks(draft, { joins, fixed }) : 0;
  if (connected || merged) {
    validateTrackLines(draft);
  }
  return { trackLines: draft.trackLines, connected, merged };
}
