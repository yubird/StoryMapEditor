import type { MapDocument, CellKey } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';
import { allFloors } from '../floorplan/floors.ts';
import { activeTrackConnection, trackEndpoint } from '../track/geometry.ts';
import { distance, isRoad, projectPath, trackSignature } from './geometry.ts';
import type { TunnelSurface } from './model.ts';

/** 文書内に試用中の隧道があるか調べる。@param doc 地域文書 @returns 隧道があればtrue */
export function hasTunnels(doc: MapDocument): boolean { if (doc.tunnels?.length) return true; for (const facility of doc.facilities) if (facility.floorplan) for (const floor of allFloors(facility.floorplan)) if (floor.tunnels?.length) return true; return false; }
/** 道・軌道の消去で隧道を外し、隧道内への分岐追加を拒否する。@param before 編集前 @param after 編集後 @returns 操作を拒否する理由、問題なければundefined */
export function reconcileTunnels(before: TunnelSurface, after: TunnelSurface): string | undefined {
  if (!before.tunnels?.length) return;
  if (before.cols !== after.cols || before.rows !== after.rows) return '隧道の試用中は行列を変更できません。先に隧道を削除してください。';
  const keep = new Set<string>();
  for (const tunnel of before.tunnels) {
    if (!after.tunnels?.some(/** 明示的に削除した隧道を除く。@param item 隧道 @returns 同じIDか */ item => item.id === tunnel.id)) continue;
    if (tunnel.kind === 'road') {
      if (tunnel.cells.some(/** 消された道路セルを探す。@param value セル @returns 道路が失われたか */ value => !isRoad(after, value))) continue;
      const protectedCells = new Set(tunnel.cells);
      if (before.paint !== after.paint) for (const value in after.paint) {
        const at = value as CellKey; if (!isRoad(after, at) || isRoad(before, at)) continue;
        const p = cell(at);
        for (const [dx, dy] of [[0,-1],[-1,0],[1,0],[0,1]]) { const adjacent = key(p.x + dx, p.y + dy); if (!protectedCells.has(adjacent)) continue;
          const c = cell(adjacent), q = { x: c.x + .5, y: c.y + .5 };
          if (distance(q, tunnel.path[0]) <= tunnel.widths[0] / 2 + .6 || distance(q, tunnel.path.at(-1)!) <= tunnel.widths[1] / 2 + .6) continue;
          return '隧道区間に道の分岐を追加できません。先に隧道を削除してください。';
        }
      }
    } else {
      if (tunnel.tracks.some(/** 消去・形状変更された軌道を探す。@param entry 軌道署名 @returns 対象軌道が変わったか */ entry => { const line = after.trackLines?.find(/** 軌道を探す。@param line 軌道 @returns 一致するか */ line => line.id === entry.id); return !line || trackSignature(line) !== entry.signature; })) continue;
      const ids = new Set<string>(); for (const entry of tunnel.tracks) ids.add(entry.id);
      for (const line of after.trackLines ?? []) { if (before.trackLines?.some(/** 元からある軌道か調べる。@param old 編集前軌道 @returns 形状も一致するか */ old => old.id === line.id && trackSignature(old) === trackSignature(line))) continue;
        for (const edge of ['start', 'end'] as const) {
          const connection = activeTrackConnection(after, line, edge), p = trackEndpoint(after, line, edge);
          if (projectPath(tunnel.path, p).distance < .01 && distance(p, tunnel.path[0]) > .1 && distance(p, tunnel.path.at(-1)!) > .1 && (connection && 'trackId' in connection && ids.has(connection.trackId) || !connection && !ids.has(line.id))) return '隧道区間に軌道の分岐を追加できません。先に隧道を削除してください。';
        }
      }
    } keep.add(tunnel.id);
  }
  if (after.tunnels) { after.tunnels = after.tunnels.filter(/** 有効な隧道と新規追加を残す。@param item 隧道 @returns 残すか */ item => keep.has(item.id) || !before.tunnels!.some(/** 元の隧道を探す。@param old 隧道 @returns 同じIDか */ old => old.id === item.id)); if (!after.tunnels.length) delete after.tunnels; }
}
