import parts from '../../assets/fixture-materials/parts.svg?raw';
import fittings from '../../assets/fixture-materials/handles.svg?raw';
import {
  MATERIALS,
  type WoodColor,
  type WoodShape,
  type WoodMaterialId,
  HANDLES,
  type Handle,
  type MaterialId,
} from './model.ts';
import { bambooScreen, komai, muso, paintWood, singlePanel } from './material-wood.ts';
import { ironPlate, plaster, stainedGlass } from './material-finishes.ts';

const patterns = {
  // 地色、絵の濃度、ぼかし幅、地色を入れ始める高さの比率
  mountain: ['#e5eae4', 0.43, 1.4, 0.56],
  gold: ['#eedeb8', 0.49, 0.62, 0.08],
  bamboo: ['#e9edd9', 0.38, 1.05, 0.42],
  waves: ['#e1eae6', 0.36, 0.31, 0.57],
  plum: ['#f9e6df', 0.52, 0.32, 0.37],
  grass: ['#d4dfa7', 0.13, 4.4, 0.49],
  pink: ['#f3c9c0', 0.13, 4.4, 0.49],
} as const;
type Pattern = keyof typeof patterns;
type Hardware = 'studs' | 'strap';
type Part =
  | Pattern
  | Hardware
  | 'oiled'
  | 'boards'
  | 'horizontal'
  | 'bands'
  | 'peep'
  | 'paper'
  | 'screen'
  | 'heavy'
  | 'fine'
  | 'diamond'
  | 'window'
  | 'round'
  | 'lattice'
  | 'thin'
  | 'awning'
  | 'slat'
  | 'glass'
  | 'frost'
  | 'bars'
  | 'reeded'
  | 'wire'
  | 'grille'
  | 'mesh'
  | 'steady'
  | 'fade';
type Frame = 'wood' | 'dark' | 'black' | 'iron' | 'integral';
type LayeredAsset = [base: Part, frame: Frame, decoration?: Part[], cutout?: Part];
type Asset =
  LayeredAsset | { draw: (height: number, variant?: boolean) => string; minHeight?: number; variant?: boolean };
const woodAssets: Record<Exclude<WoodShape, 'panel'>, LayeredAsset> = {
  boards: ['boards', 'wood'],
  horizontal: ['horizontal', 'wood'],
  banded: ['boards', 'wood', ['bands']],
  peep: ['boards', 'wood', [], 'peep'],
  bandedPeep: ['boards', 'wood', ['bands'], 'peep'],
  studded: ['oiled', 'wood', ['studs']],
  strapped: ['oiled', 'wood', ['strap']],
};
const assets: Record<Exclude<MaterialId, WoodMaterialId>, Asset | null> = {
  shoji: ['paper', 'wood', ['screen']],
  'lattice-shoji': ['paper', 'wood', ['screen', 'heavy']],
  'shoji-horizontal': ['paper', 'wood', ['fine']],
  'shoji-glass': ['paper', 'wood', ['screen'], 'window'],
  'shoji-round': ['paper', 'wood', ['screen'], 'round'],
  'shoji-diamond': ['paper', 'wood', ['diamond']],
  fusuma: ['paper', 'black'],
  'fusuma-mountain': ['mountain', 'black'],
  'fusuma-gold': ['gold', 'black'],
  'fusuma-bamboo': ['bamboo', 'black'],
  'fusuma-wave': ['waves', 'black'],
  'fusuma-plum': ['plum', 'black'],
  'fusuma-grass': ['grass', 'black'],
  'fusuma-pink': ['pink', 'black'],
  lattice: ['lattice', 'wood'],
  'lattice-fine': ['thin', 'dark'],
  bamboo: { draw: bambooScreen, minHeight: 30 },
  'bamboo-amber': { draw: bambooScreen, minHeight: 30, variant: true },
  komai: { draw: komai, minHeight: 30 },
  'awning-board': ['awning', 'integral'],
  muso: { draw: muso },
  louver: ['slat', 'wood'],
  glass: ['glass', 'wood'],
  'frosted-glass': ['frost', 'wood'],
  'lattice-glass': ['glass', 'wood', ['bars']],
  'glass-reeded': ['reeded', 'wood'],
  'stained-glass': { draw: stainedGlass },
  'glass-wired': ['glass', 'iron', ['wire']],
  plaster: { draw: plaster, minHeight: 30 },
  'plaster-corners': { draw: plaster, minHeight: 30, variant: true },
  iron: { draw: ironPlate, minHeight: 30 },
  'iron-banded': { draw: ironPlate, minHeight: 30, variant: true },
  'iron-grille': ['grille', 'iron'],
  mesh: ['mesh', 'iron'],
  open: null,
  'beam-fade': ['fade', 'integral'],
  'beam-steady': ['steady', 'integral'],
};
const colors = { wood: 'url(#oak)', dark: '#513222', black: '#302c2a', iron: 'url(#steel)' };
const parser = new DOMParser();
const library = parser.parseFromString(parts, 'image/svg+xml');
const handles = parser.parseFromString(fittings, 'image/svg+xml');
const cache = new Map<string, string>();

/**
 * SVG断片を独立した画像にする。
 * @param box 描画範囲
 * @param content 定義と画像本体
 * @param aspect 枠との縦横比の合わせ方
 * @returns 画像URL
 */
function svgUrl(box: string, content: string, aspect = 'none'): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${box}" preserveAspectRatio="${aspect}">${content}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/**
 * 必要な部品とその参照先だけを独立した画像にする。
 * @param doc 部品集
 * @param box 表示範囲
 * @param content 合成内容
 * @param aspect 画像枠との縦横比の合わせ方
 * @param color 木材のときに指定する色
 * @returns 画像URL
 */
function imageUrl(doc: Document, box: string, content: string, aspect = 'none', color?: WoodColor): string {
  const used = new Set<string>();
  // 段の寸法に合わせて組み立てたマスクなどは既に画像内にある。
  for (const local of content.matchAll(/id="([\w-]+)"/g)) {
    used.add(local[1]);
  }
  /**
   * 参照先の定義を一度ずつ収集する。
   * @param markup 描画断片
   * @returns 定義
   */
  function dependencies(markup: string): string {
    let defs = '';
    for (const match of markup.matchAll(/(?:url\(#|href="#)([\w-]+)/g)) {
      const id = match[1];
      if (used.has(id)) {
        continue;
      }
      used.add(id);
      const node = doc.getElementById(id);
      if (!node) {
        throw new Error('建具の描画部品がありません。' + id);
      }
      const part = new XMLSerializer().serializeToString(node);
      defs += dependencies(part) + part;
    }
    return defs;
  }
  const svg = `<defs>${dependencies(content)}</defs>${content}`;
  return svgUrl(box, color ? paintWood(svg, color) : svg, aspect);
}

/**
 * 鋲と金具を板の高さに合わせて並べ、短い段では鋲の丸みを保って縮小する。
 * @param part 金具の種類
 * @param height 段の高さ
 * @param w 四方の枠幅
 * @returns 金具のSVG
 */
function woodHardware(part: Hardware, height: number, w: number): string {
  const inner = height - 2 * w;
  const scale = Math.min(1, inner / 50);
  let content = '';
  for (const row of [32, 148]) {
    const y = w + (inner * row) / 180;
    if (part === 'strap') {
      content += `<use xlink:href="#part-strap" transform="translate(0 ${y}) scale(1 ${scale})"/>`;
    }
    const size = part === 'studs' ? 0.82 : 1;
    for (let i = 0; i < 8; i++) {
      content += `<use xlink:href="#oak-stud" transform="translate(${w + ((120 - 2 * w) * (i + 0.5)) / 8} ${y}) scale(${size * scale})"/>`;
    }
  }
  return content;
}

/**
 * 不透明な和紙に地色と絵のにじみを重ねる。金砂子は対角、ほかは下部に向けて濃くする。
 * @param pattern 柄
 * @param h 高さ
 * @returns 黒縁を除く襖紙
 */
function tintedPaper(pattern: Pattern, h: number): string {
  const [ink, alpha, blur, start] = patterns[pattern];
  const plain = pattern === 'grass' || pattern === 'pink';
  const gold = pattern === 'gold';
  const art = plain
    ? `<ellipse cx="22" cy="101" rx="42" ry="7" fill="${ink}"/><ellipse cx="88" cy="115" rx="72" ry="11" fill="#fffdf0"/>`
    : `<use xlink:href="#part-${pattern}"/>`;
  const artHeight = gold || plain ? h : Math.min(h, 120);
  const stops = gold
    ? '<stop stop-color="white" stop-opacity="0"/><stop offset=".47" stop-color="white"/><stop offset=".54" stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/>'
    : `<stop offset="${start - 0.08}" stop-color="white" stop-opacity="0"/><stop offset=".94" stop-color="white"/>`;
  return `<defs>
    <linearGradient id="tint" x2="0" y2="1"><stop offset="${start}" stop-color="${ink}" stop-opacity="0"/>
      <stop offset="1" stop-color="${ink}" stop-opacity="${plain ? 0.87 : 0.57}"/></linearGradient>
    <filter id="wash" x="-30%" y="-40%" width="160%" height="180%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${blur}"/></filter>
    <linearGradient id="mist" x2="${gold ? 0.9 : 0}" y2="1">${stops}</linearGradient>
    <mask id="fading" maskUnits="userSpaceOnUse" width="120" height="${h}" x="0" y="0"><rect width="120" height="${h}" fill="url(#mist)"/></mask>
    </defs>
    <rect width="120" height="${h}" fill="#fff9ec"/><rect width="120" height="${h}" fill="url(#tint)"/>
    <g opacity="${alpha}" mask="url(#fading)"><g filter="url(#wash)">
      <g transform="translate(0 ${h - artHeight}) scale(1 ${artHeight / 120})">${art}</g>
    </g></g>
    <rect width="120" height="${h}" fill="url(#fiber)" opacity=".135"/>`;
}

/**
 * 部品ごとの伸縮と基準位置を適用する。
 * @param part 部品名
 * @param height 段の高さ
 * @param frameWidth 上下の枠幅
 * @returns 描画するSVG
 */
function layer(part: Part, height: number, frameWidth: number): string {
  if (part === 'studs' || part === 'strap') {
    return woodHardware(part, height, frameWidth);
  }
  if (Object.hasOwn(patterns, part)) {
    return tintedPaper(part as Pattern, height);
  }
  const use = `<use xlink:href="#part-${part}"/>`;
  // 下枠に掛けた棒の先端までを段内に収める。
  if (part === 'awning') {
    return `<g transform="scale(1 ${height / 82})">${use}</g>`;
  }
  const inner = height - 2 * frameWidth;
  if (part === 'oiled') {
    return `<g transform="translate(${frameWidth} ${frameWidth}) scale(${(120 - 2 * frameWidth) / 120} ${inner / 120})">${use}</g>`;
  }
  if (part === 'screen' || part === 'fine' || part === 'heavy') {
    // 格子付き障子の太い横桟と中央の組子をそろえるため、通常の障子は偶数に分割する。
    const rows = part === 'fine' ? Math.round(inner / 8) : 2 * Math.round(inner / 28);
    let content = `<g transform="scale(1 ${height / 120})">${use}</g>`;
    const divisions = part === 'heavy' ? Math.min(2, rows) : rows;
    for (let i = 1; i < divisions; i++) {
      const y = frameWidth + (inner * i) / divisions;
      content += `<use xlink:href="#part-${part}-rail" y="${y}"/>`;
    }
    return content;
  }
  if (part === 'bands' || part === 'peep') {
    // 帯鉄は影を含めて高さ11。窓枠は上下の帯から内寸の5％以上離す。
    const thickness = Math.min(9, inner * 0.08);
    const margin = inner * 0.08;
    if (part === 'bands') {
      const upper = frameWidth + margin;
      const lower = height - upper - thickness;
      return `<g transform="translate(0 ${upper}) scale(1 ${thickness / 11})">${use}</g>
        <g transform="translate(0 ${lower}) scale(1 ${thickness / 11})">${use}</g>`;
    }
    const clearance = margin + thickness + inner * 0.05;
    const scale = Math.min(1, (inner - 2 * clearance) / 40);
    const center = frameWidth + Math.max(inner * 0.31, clearance + 20 * scale);
    return `<g transform="translate(60 ${center}) scale(${scale}) translate(-60 -49)">${use}</g>`;
  }
  if (part === 'lattice' || part === 'grille' || part === 'bars') {
    const repeats = Math.max(1, Math.round(height / 120));
    const rows = (part === 'bars' ? 3 : 2) * repeats;
    const posts = `<g transform="scale(1 ${height / 120})">${use}</g>`;
    let rails = '';
    for (let i = 1; i <= rows; i++) {
      const y = frameWidth + (inner * i) / (rows + 1);
      rails += `<use xlink:href="#part-${part}-rail" transform="translate(0 ${y}) scale(1 ${height / (120 * repeats)})"/>`;
    }
    return part === 'lattice' ? `<rect width="120" height="${height}" fill="#d8eaf0"/>${rails}${posts}` : posts + rails;
  }
  if (['thin', 'slat', 'horizontal', 'diamond', 'wire', 'mesh'].includes(part)) {
    const count = Math.max(1, Math.round(height / 120));
    let rows = '';
    for (let i = 0; i < count; i++) {
      rows += `<g transform="translate(0 ${i * 120})">${use}</g>`;
    }
    return `<g transform="scale(1 ${height / (count * 120)})">${rows}</g>`;
  }
  if (part === 'window' || part === 'round') {
    const scale = Math.min(1, (height - 4) / (part === 'round' ? 84 : 56));
    const center = height / 2;
    return `<g transform="translate(60 ${center}) scale(${scale}) translate(-60 -60)">${use}</g>`;
  }
  return `<g transform="scale(1 ${height / 120})">${use}</g>`;
}

/**
 * 木材は形状ごとに部品を共有し、標準の木板だけは白木の板目と他色の節付き縦板を使い分ける。
 * @param id 素材ID
 * @returns 描画方法と部品の構成
 */
function materialAsset(id: MaterialId): Asset | null {
  const item = MATERIALS[id];
  if (item.category !== '木材') {
    return assets[id as keyof typeof assets];
  }
  if (item.shape === 'panel') {
    return { draw: singlePanel.bind(null, item.color) };
  }
  if (item.shape === 'boards' && item.color !== '白木') {
    return ['oiled', 'wood'];
  }
  return woodAssets[item.shape];
}

/**
 * 正面図の左右の枠幅を返す。
 * @param id 素材ID
 * @param height 段の高さcm
 * @returns 幅120の正面図での片側の枠幅
 */
export function materialFrameWidth(id: MaterialId, height: number): number {
  const asset = materialAsset(id);
  if (!asset) {
    return 0;
  }
  if ('draw' in asset) {
    const item = MATERIALS[id];
    if (item.category === '木材' && item.shape === 'panel') {
      return Math.min(8, height * 0.18);
    }
    if (id === 'muso') {
      return 6;
    }
    return asset.minHeight ? 5 : Math.min(5, height / 5);
  }
  const frame = asset[1];
  if (asset[0] === 'awning') {
    return 0.75;
  }
  // 光線の枠はSVG部品内の幅320に対して左右各9。
  if (frame === 'integral') {
    return (120 * 9) / 320;
  }
  return Math.min(frame === 'black' ? 3 : 5, height / 5);
}

/**
 * 完成アセットを段の実寸に合わせて合成する。
 * @param id 完成アセット
 * @param height 高さcm
 * @returns 画像URL、開放なら空文字
 */
export function materialImage(id: MaterialId, height: number): string {
  const asset = materialAsset(id);
  if (!asset) {
    return '';
  }
  const key = id + ':' + height;
  const saved = cache.get(key);
  if (saved) {
    return saved;
  }
  // 短い段では横幅を維持し、上下の枠と装飾を含む全体を高さに収める。
  let url: string;
  if ('draw' in asset) {
    const h = Math.max(height, asset.minHeight ?? 0);
    // 木目や擦れの座標に長い小数が連続するため、画像化前に小数第3位までに収める。
    const content = asset.draw(h, asset.variant).replace(/(\.\d{3})\d+/g, '$1');
    url = svgUrl('0 0 120 ' + h, content);
  } else {
    url = layeredImage(id, height, asset);
  }
  if (cache.size >= 128) {
    cache.delete(cache.keys().next().value!);
  }
  cache.set(key, url);
  return url;
}

/**
 * 素材の部品を枠の内側で合成する。
 * @param id 素材ID
 * @param height 段の高さ
 * @param asset 部品の構成
 * @returns 画像URL
 */
function layeredImage(id: MaterialId, height: number, [base, frame, decoration = [], cutout]: LayeredAsset): string {
  const w = materialFrameWidth(id, height);
  let content = layer(base, height, w);
  for (const part of decoration) {
    content += layer(part, height, w);
  }
  if (cutout) {
    content += layer(cutout, height, w);
  }
  if (frame !== 'integral') {
    const side = colors[frame];
    const rail = frame === 'wood' ? 'url(#rail)' : side;
    content += `<path fill="${side}" d="M0 0h${w}v${height}H0ZM120 0h-${w}v${height}h${w}Z"/>
      <rect width="120" height="${w}" fill="${rail}"/><rect y="${height - w}" width="120" height="${w}" fill="${rail}"/>
      <rect x="${w}" y="${w}" width="${120 - 2 * w}" height="${height - 2 * w}" fill="none" stroke="#3e281d" stroke-width=".8"/>`;
  }
  const item = MATERIALS[id];
  return imageUrl(library, '0 0 120 ' + height, content, 'none', item.category === '木材' ? item.color : undefined);
}

/**
 * 取っ手を台座込みで作る。
 * @param id 取っ手
 * @returns 画像URL
 */
export function handleImage(id: Handle['id']): string {
  const saved = cache.get(id);
  if (saved) {
    return saved;
  }
  const { width, height } = HANDLES[id];
  const deep = id === 'deep-inset' || id === 'recessed-pull';
  const box = deep
    ? `${-width * 5} ${-height * 5} ${width * 10} ${height * 10}`
    : id === 'wood-pull'
      ? '0 0 40 240'
      : id === 'lever'
        ? '-65 -31 130 62'
        : height <= 9
          ? '-44 -44 88 88'
          : '-40 -63 80 126';
  // 木製棒引手と大型の掘り込み引手は正方形の見本でも実寸の比率を保つ。
  const url = imageUrl(
    handles,
    box,
    `<use xlink:href="#${id}"/>`,
    deep || id === 'wood-pull' ? 'xMidYMid meet' : 'none',
  );
  cache.set(id, url);
  return url;
}
