import type { TrackSurface } from '../track/model.ts';
export type { EndpointTunnel as Tunnel } from './endpoints.ts';

/** 分割座標を持つ地域または間取り。 */
export interface TunnelSurface extends TrackSurface {
  cellMeters: number;
}
