import free from '../../assets/tabler/brush.svg?raw';
import line from '../../assets/tabler/stroke-straight.svg?raw';
import pen from '../../assets/tabler/stroke-curved.svg?raw';
import fill from '../../assets/tabler/bucket-droplet.svg?raw';
import rectangle from '../../assets/tabler/square-dashed.svg?raw';
import erase from '../../assets/tabler/eraser.svg?raw';

export const BRUSH_MODES = {
  free: { label: 'フリー', icon: free },
  line: { label: '直線', icon: line },
  pen: { label: 'ペン曲線', icon: pen },
  fill: { label: '塗りつぶし', icon: fill },
  rectangle: { label: '矩形', icon: rectangle },
  erase: { label: '消しゴム', icon: erase },
} as const;

export type BrushMode = keyof typeof BRUSH_MODES;
export const SHAPE_MODES = ['free', 'line', 'pen', 'fill', 'erase'] as const;
export type ShapeMode = (typeof SHAPE_MODES)[number];
