import type { Cell, CellKey } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';
import { trackPath, trackEndpoint, activeTrackConnection } from '../track/geometry.ts';
import type { TrackSegment } from '../track/model.ts';
import type { Tunnel, TunnelSurface } from './model.ts';
import { roadTunnelPath } from './road-path.ts';

/** 2点の距離を測る。@param a 始点 @param b 終点 @returns 分割セル単位の距離 */
export function distance(a: Cell, b: Cell): number { return Math.hypot(a.x - b.x, a.y - b.y); }
/** ポリラインへ投影する。@param path 中央経路 @param p 対象位置 @returns 最近点、累積距離と接線 */
export function projectPath(path: readonly Cell[], p: Cell): { point: Cell; distance: number; along: number; tangent: Cell } {
  let best = Infinity, along = 0, total = 0, point = path[0], tangent = { x: 1, y: 0 };
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], length = distance(a, b); if (length < 1e-8) continue;
    const dx = (b.x - a.x) / length, dy = (b.y - a.y) / length, t = Math.max(0, Math.min(length, (p.x - a.x) * dx + (p.y - a.y) * dy)), q = { x: a.x + dx * t, y: a.y + dy * t }, d = distance(q, p);
    if (d < best) { best = d; point = q; along = total + t; tangent = { x: dx, y: dy }; } total += length;
  }
  return { point, distance: best, along, tangent };
}
/** 道路か判定する。@param surface 編集面 @param value セル @returns 道路ならtrue */
export function isRoad(surface: TunnelSurface, value: CellKey): boolean { return surface.paint[value] === 'road' || surface.paint[value] === 'street'; }
/** 軌道の形と接続を比較する署名を返す。@param line 軌道 @returns 比較文字列 */
export function trackSignature(line: TrackSegment): string { return JSON.stringify({ id: line.id, start: line.start, end: line.end, ...(line.startConnection ? { startConnection: line.startConnection } : {}), ...(line.endConnection ? { endConnection: line.endConnection } : {}) }); }
/** クリック位置に最も近い軌道上の位置を取得する。@param surface 編集面 @param at ポインタ @param tolerance 許容距離 @returns 軌道上の点とID */
export function tunnelTrackPoint(surface: TunnelSurface, at: Cell, tolerance: number): { point: Cell; id: string } | undefined {
  let best = tolerance, result: { point: Cell; id: string } | undefined;
  for (const line of surface.trackLines ?? []) { const p = projectPath(trackPath(surface, line), at); if (p.distance <= best) { best = p.distance; result = { point: p.point, id: line.id }; } } return result;
}
/** 道の進行方向と直交する幅を測る。@param surface 編集面 @param p 中央位置 @param tangent 進行方向 @returns 中央位置と幅 */
export function roadSection(surface: TunnelSurface, p: Cell, tangent: Cell): { center: Cell; width: number } {
  const normal = { x: -tangent.y, y: tangent.x }; let left = 0, right = 0;
  for (const sign of [-1, 1]) {
    let extent = 0;
    for (let d = .125; d <= 128; d += .125) { if (!isRoad(surface, key(Math.floor(p.x + normal.x * d * sign), Math.floor(p.y + normal.y * d * sign)))) break; extent = d; }
    if (sign < 0) left = extent; else right = extent;
  }
  return { center: { x: p.x + normal.x * (right - left) / 2, y: p.y + normal.y * (right - left) / 2 }, width: Math.max(.5, left + right + .125) };
}
/** 道路から入口・出口を結ぶ隧道範囲を推定する。@param surface 編集面 @param start 入口 @param end 出口 @returns 隧道候補、連続しなければnull */
export function roadTunnel(surface: TunnelSurface, start: Cell, end: Cell): Tunnel | null {
  const roads = new Set<CellKey>(); for (const value in surface.paint) if (isRoad(surface, value as CellKey)) roads.add(value as CellKey);
  const route = roadTunnelPath(roads, key(Math.floor(start.x), Math.floor(start.y)), key(Math.floor(end.x), Math.floor(end.y))); if (!route) return null;
  const path: Cell[] = [];
  for (let i = 0; i < route.length; i++) {
    const a = route[Math.max(0, i - 2)], b = route[Math.min(route.length - 1, i + 2)], length = distance(a, b) || 1;
    const section = roadSection(surface, route[i], { x: (b.x - a.x) / length, y: (b.y - a.y) / length });
    path.push(section.center);
  }
  // 局所平均でセル境界の揺れを抑える。坑口位置を保ち、道路から出る候補は採用しない。
  for (let pass = 0; pass < 8; pass++) { const previous = path.slice(); for (let i = 1; i < path.length - 1; i++) { const p = { x: (previous[i - 1].x + previous[i].x * 2 + previous[i + 1].x) / 4, y: (previous[i - 1].y + previous[i].y * 2 + previous[i + 1].y) / 4 }; if (isRoad(surface, key(Math.floor(p.x), Math.floor(p.y)))) path[i] = p; } }
  const first = projectPath(path, path[0]).tangent, last = projectPath(path, path[path.length - 1]).tangent, widths: [number, number] = [roadSection(surface, path[0], first).width, roadSection(surface, path[path.length - 1], last).width];
  if (pathLength(path) < .1) return null;
  const cells = roadTunnelCells(surface, path, widths);
  return makeTunnel(surface, 'road', path, widths, cells, []);
}
/** ガイド区間に対応する道セルを取得する。@param surface 編集面 @param path 中央経路 @param widths 両端の道路幅 @returns 区間内の道路セル */
export function roadTunnelCells(surface: TunnelSurface, path: Cell[], widths: [number, number]): CellKey[] {
  const length = pathLength(path); if (length < .1) return [];
  const first = projectPath(path, path[0]).tangent, last = projectPath(path, path[path.length - 1]).tangent, cells: CellKey[] = [];
  for (const value in surface.paint) { const road = value as CellKey; if (!isRoad(surface, road)) continue; const c = cell(road), p = { x: c.x + .5, y: c.y + .5 }, q = projectPath(path, p), width = widths[0] + (widths[1] - widths[0]) * q.along / length;
    if (q.distance > Math.max(width / 2, .75)) continue;
    if (q.along < 1e-6 && (p.x - path[0].x) * first.x + (p.y - path[0].y) * first.y < -.5) continue;
    if (q.along > length - 1e-6 && (p.x - path.at(-1)!.x) * last.x + (p.y - path.at(-1)!.y) * last.y > .5) continue;
    cells.push(road);
  } return cells;
}
/** ポリラインの長さを返す。@param path 中央経路 @returns 分割セル単位の長さ */
export function pathLength(path: readonly Cell[]): number { let result = 0; for (let i = 1; i < path.length; i++) result += distance(path[i - 1], path[i]); return result; }
/** 隧道の初期属性を作る。@param surface 編集面 @param kind 道路か軌道か @param path 中央経路 @param widths 両端幅 @param cells 道路範囲 @param tracks 軌道の署名 @returns 隧道 */
function makeTunnel(surface: TunnelSurface, kind: Tunnel['kind'], path: Cell[], widths: [number, number], cells: CellKey[], tracks: Tunnel['tracks']): Tunnel {
  return { id: crypto.randomUUID(), kind, path, widths, cells, tracks, name: '', subtitle: '', fontSize: surface.cellMeters === 8 ? 12 : 10, writing: 'horizontal' };
}
/** 明示的な接続だけをたどって軌道の隧道候補を求める。@param surface 編集面 @param start 入口 @param end 出口 @returns 隧道候補、接続しなければnull */
export function trackTunnel(surface: TunnelSurface, start: { point: Cell; id: string }, end: { point: Cell; id: string }): Tunnel | null {
  const lines = surface.trackLines ?? []; if (!lines.some(/** 入口の軌道を確認する。@param line 軌道 @returns 一致するか */ line => line.id === start.id) || !lines.some(/** 出口の軌道を確認する。@param line 軌道 @returns 一致するか */ line => line.id === end.id)) return null; const nodes: { point: Cell; id: string; along: number }[] = [], graphs: { to: number; cost: number; id: string }[][] = [];
  for (const line of lines) {
    const path = trackPath(surface, line);
    for (const p of path) add(line.id, p);
    if (line.id === start.id) add(line.id, start.point); if (line.id === end.id) add(line.id, end.point);
  }
  for (const line of lines) for (const edge of ['start', 'end'] as const) { const connection = activeTrackConnection(surface, line, edge); if (connection && 'trackId' in connection) add(connection.trackId, trackEndpoint(surface, line, edge)); }
  for (const line of lines) {
    const indices: number[] = []; for (let i = 0; i < nodes.length; i++) if (nodes[i].id === line.id) indices.push(i);
    indices.sort(/** 線上の順序で並べる。@param a 一方の点 @param b 他方の点 @returns 順序 */ (a, b) => nodes[a].along - nodes[b].along);
    for (let i = 1; i < indices.length; i++) connect(indices[i - 1], indices[i], line.id);
  }
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    if (nodes[i].id === nodes[j].id || distance(nodes[i].point, nodes[j].point) > 1e-6) continue;
    const a = lines.find(/** 接続元線を探す。@param line 軌道 @returns 対象か */ line => line.id === nodes[i].id)!, b = lines.find(/** 接続先線を探す。@param line 軌道 @returns 対象か */ line => line.id === nodes[j].id)!;
    let connected = false;
    for (const [line, other] of [[a, b], [b, a]]) for (const edge of ['start', 'end'] as const) { const c = activeTrackConnection(surface, line, edge); if (distance(trackEndpoint(surface, line, edge), nodes[i].point) < 1e-6 && (c && 'trackId' in c && c.trackId === other.id || distance(trackEndpoint(surface, other, 'start'), nodes[i].point) < 1e-6 || distance(trackEndpoint(surface, other, 'end'), nodes[i].point) < 1e-6)) connected = true; }
    if (connected) connect(i, j, '');
  }
  const from = add(start.id, start.point), to = add(end.id, end.point); if (from === to) return null;
  const costs = new Map<number, number>([[from, 0]]), previous = new Map<number, { at: number; id: string }>(), done = new Set<number>();
  while (true) { let current = -1, best = Infinity; for (const [i, cost] of costs) if (!done.has(i) && cost < best) { current = i; best = cost; } if (current < 0 || current === to) break; done.add(current);
    for (const edge of graphs[current]) if (best + edge.cost < (costs.get(edge.to) ?? Infinity)) { costs.set(edge.to, best + edge.cost); previous.set(edge.to, { at: current, id: edge.id }); }
  }
  if (!previous.has(to)) return null;
  const path: Cell[] = [], ids = new Set<string>(); let at = to; path.push(nodes[at].point);
  while (at !== from) { const prior = previous.get(at)!; if (prior.id) ids.add(prior.id); at = prior.at; if (distance(path[path.length - 1], nodes[at].point) > 1e-8) path.push(nodes[at].point); }
  path.reverse(); if (pathLength(path) < .1) return null;
  const tracks: Tunnel['tracks'] = []; for (const line of lines) if (ids.has(line.id)) tracks.push({ id: line.id, signature: trackSignature(line) });
  return makeTunnel(surface, 'track', roundedTrackPath(surface, path), [.25, .25], [], tracks);
  /** 線上の点を登録する。@param id 軌道ID @param p 点 @returns 点番号 */
  function add(id: string, p: Cell): number { const existing = nodes.findIndex(/** 同一点を探す。@param n 登録点 @returns 一致するか */ n => n.id === id && distance(n.point, p) < 1e-6); if (existing >= 0) return existing; const line = lines.find(/** 所属線を探す。@param line 軌道 @returns 対象か */ line => line.id === id)!; nodes.push({ id, point: p, along: projectPath(trackPath(surface, line), p).along }); graphs.push([]); return nodes.length - 1; }
  /** 二点を相互接続する。@param a 点番号 @param b 点番号 @param id 所属軌道 @returns なし */
  function connect(a: number, b: number, id: string): void { const cost = distance(nodes[a].point, nodes[b].point); graphs[a].push({ to: b, cost, id }); graphs[b].push({ to: a, cost, id }); }
}

/** 描画時に丸める二線の接続角を中央経路にも反映する。@param surface 軌道編集面 @param path 選択経路 @returns 角を丸めた経路 */
function roundedTrackPath(surface: TunnelSurface, path: Cell[]): Cell[] {
  const result: Cell[] = [path[0]];
  for (let i=1;i<path.length-1;i++) { const at=path[i], a=path[i-1], b=path[i+1]; let count=0, asset=false;
    for(const line of surface.trackLines??[])for(const end of ['start','end'] as const)if(distance(trackEndpoint(surface,line,end),at)<1e-6){count++;const c=activeTrackConnection(surface,line,end);if(c&&!('trackId' in c))asset=true;}
    const al=distance(a,at),bl=distance(b,at),cross=(a.x-at.x)*(b.y-at.y)-(a.y-at.y)*(b.x-at.x);
    if(count!==2||asset||Math.abs(cross)<1e-8||al<1e-8||bl<1e-8){result.push(at);continue;}
    const trim=Math.min(.75,al/3,bl/3),from={x:at.x+(a.x-at.x)*trim/al,y:at.y+(a.y-at.y)*trim/al},to={x:at.x+(b.x-at.x)*trim/bl,y:at.y+(b.y-at.y)*trim/bl};result.push(from);
    for(let j=1;j<=12;j++){const t=j/12,u=1-t;result.push({x:u*u*from.x+2*u*t*at.x+t*t*to.x,y:u*u*from.y+2*u*t*at.y+t*t*to.y});}
  }result.push(path[path.length-1]);return result;
}
