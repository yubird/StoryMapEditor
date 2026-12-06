import type { Edge } from '../../models/map.ts';

export const NORTH_DIRECTIONS: Record<Edge, { name: string; arrow: string }> = {
  top: { name: '上', arrow: '↑' },
  right: { name: '右', arrow: '→' },
  bottom: { name: '下', arrow: '↓' },
  left: { name: '左', arrow: '←' },
};
