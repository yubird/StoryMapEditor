import type { GridPoint } from '../../models/map.ts';

/** セル中央の端点を別の軌道または施設・駅の外周へ接続する情報。 */
export type TrackConnection = { trackId: string } | { stationId: string } | { facilityId: string };
/** 分割セル中央同士を結ぶ軌道。接続中だけ描画上の端点を補正する。 */
export interface TrackSegment {
  id: string;
  start: GridPoint;
  end: GridPoint;
  startConnection?: TrackConnection;
  endConnection?: TrackConnection;
}
/** 地域と間取りで共有する軌道編集面。 */
export interface TrackSurface {
  cellMeters?: number;
  tunnels?: import('../tunnel/model.ts').Tunnel[];
  cols: number;
  rows: number;
  division: number;
  trackLines?: TrackSegment[];
  facilities?: import('../../models/map.ts').Facility[];
  stations?: import('../../models/map.ts').Facility[];
}
