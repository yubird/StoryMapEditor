import parts from '../../assets/fixture-materials/parts.svg?raw';
import fittings from '../../assets/fixture-materials/handles.svg?raw';
import { HANDLES, type Handle, type MaterialId } from './model.ts';

type Hardware = 'studs' | 'rivet' | 'strap' | 'hinges';
type Part = 'oiled' | 'aged' | Hardware | 'boards' | 'horizontal' | 'panels' | 'bands' | 'peep' | 'paper' | 'screen' | 'heavy' | 'fine'
  | 'diamond' | 'window' | 'round' | 'mountain' | 'gold' | 'bamboo' | 'waves-paper' | 'plum-paper' | 'waves' | 'plum' | 'grass' | 'pink'
  | 'lattice' | 'thin' | 'poles' | 'komai' | 'awning' | 'muso' | 'slat' | 'glass' | 'frost' | 'bars' | 'reeded'
  | 'stained' | 'wire' | 'plaster' | 'earth' | 'metal' | 'grille' | 'mesh' | 'steady' | 'fade';
type Frame = 'wood' | 'dark' | 'black' | 'iron' | 'clay' | 'white' | 'green' | 'integral';
type Asset = [base: Part, frame: Frame, decoration?: Part[], cutout?: Part];
const assets: Record<MaterialId, Asset | null> = {
  wood: ['boards','wood'], 'wood-horizontal': ['horizontal','wood'], 'wood-panel': ['panels','dark'],
  'wood-banded': ['boards','wood',['bands']], 'wood-peep': ['boards','wood',[],'peep'],
  'wood-banded-peep': ['boards','wood',['bands'],'peep'],
  'wood-oiled': ['oiled','integral'], 'wood-studded': ['oiled','integral',['studs']],
  'wood-riveted': ['oiled','integral',['rivet']], 'wood-aged': ['aged','integral',['rivet']],
  'wood-strapped': ['oiled','integral',['strap']], 'wood-hinged': ['oiled','integral',['hinges']],
  shoji: ['paper','wood',['screen']], 'lattice-shoji': ['paper','wood',['screen','heavy']],
  'shoji-horizontal': ['paper','wood',['fine']], 'shoji-glass': ['paper','wood',['screen'],'window'],
  'shoji-round': ['paper','wood',['screen'],'round'], 'shoji-diamond': ['paper','wood',['diamond']],
  fusuma: ['paper','black'], 'fusuma-mountain': ['paper','black',['mountain']],
  'fusuma-gold': ['gold','black'], 'fusuma-bamboo': ['paper','black',['bamboo']],
  'fusuma-wave': ['waves-paper','black',['waves']], 'fusuma-plum': ['plum-paper','black',['plum']],
  'fusuma-grass': ['grass','black'], 'fusuma-pink': ['pink','black'],
  lattice: ['lattice','wood'], 'lattice-fine': ['thin','dark'], bamboo: ['poles','green'],
  komai: ['komai','clay'], 'awning-board': ['awning','integral'], muso: ['muso','wood'], louver: ['slat','wood'],
  glass: ['glass','wood'], 'frosted-glass': ['frost','wood'], 'lattice-glass': ['glass','wood',['bars']],
  'glass-reeded': ['reeded','wood'], 'stained-glass': ['stained','dark'], 'glass-wired': ['glass','iron',['wire']],
  plaster: ['plaster','white'], earth: ['earth','clay'], iron: ['metal','iron'], 'iron-grille': ['grille','iron'],
  mesh: ['mesh','iron'], open: null, 'beam-fade': ['fade','integral'], 'beam-steady': ['steady','integral'],
};
const colors = { wood:'url(#oak)', dark:'#513222', black:'#302c2a', iron:'url(#steel)', clay:'#95653e', white:'#ccc4ae', green:'#686731' };
const parser = new DOMParser();
const library = parser.parseFromString(parts, 'image/svg+xml');
const handles = parser.parseFromString(fittings,'image/svg+xml');
const cache = new Map<string,string>();

/** 必要な部品とその参照先だけを独立した画像にする。@param doc 部品集 @param box 表示範囲 @param content 合成内容 @param aspect 画像枠との縦横比の合わせ方 @returns 画像URL */
function imageUrl(doc: Document, box: string, content: string, aspect = 'none'): string {
  const used = new Set<string>();
  /** 参照先の定義を一度ずつ収集する。@param markup 描画断片 @returns 定義 */
  function dependencies(markup: string): string {
    let defs = '';
    for (const match of markup.matchAll(/(?:url\(#|href="#)([\w-]+)/g)) {
      const id = match[1];
      if (used.has(id)) continue;
      used.add(id);
      const node = doc.getElementById(id);
      if (!node) throw new Error('建具の描画部品がありません。' + id);
      const part = new XMLSerializer().serializeToString(node);
      defs += dependencies(part) + part;
    }
    return defs;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${box}" preserveAspectRatio="${aspect}"><defs>${dependencies(content)}</defs>${content}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/** 鋲と金具を板の高さに合わせて並べ、短い段では鋲の丸みを保って縮小する。
 * @param part 金具の種類 @param height 段の高さ @returns 金具のSVG */
function woodHardware(part: Hardware, height: number): string {
  const rows = part === 'rivet' ? [14,62,116,166] : part === 'hinges' ? [30,150] : [32,148];
  const scale = Math.min(1, height / 50);
  let content = '';
  /** 丸頭の鋲を配置する。@param x 横位置 @param y 縦位置 @param size 鋲の相対径 @returns なし */
  function stud(x: number, y: number, size: number): void {
    content += `<use xlink:href="#oak-stud" transform="translate(${x} ${y}) scale(${size * scale})"/>`;
  }
  for (const row of rows) {
    const y = height * row / 180;
    if (part === 'strap' || part === 'hinges') {
      content += `<use xlink:href="#part-${part}" transform="translate(0 ${y}) scale(1 ${scale})"/>`;
    }
    if (part === 'hinges') {
      for (const x of [5,16,29,42,78,91,104,115]) stud(x, y, .72);
    } else {
      for (let i = 0; i < 8; i++) stud(i * 15 + 7.5, y, part === 'studs' ? .82 : 1);
    }
  }
  if (part === 'rivet') {
    for (const x of [4,116]) for (const row of [35,88,141]) stud(x, height * row / 180, .77);
  }
  return content;
}

/** 部品ごとの伸縮と基準位置を適用する。@param part 部品名 @param height 段の高さ @param frameWidth 上下の枠幅 @returns 描画するSVG */
function layer(part: Part, height: number, frameWidth: number): string {
  if (part === 'studs' || part === 'rivet' || part === 'strap' || part === 'hinges') return woodHardware(part, height);
  const use = `<use xlink:href="#part-${part}"/>`;
  // 下枠に掛けた棒の先端までを段内に収める。
  if (part === 'awning') return `<g transform="scale(1 ${height/82})">${use}</g>`;
  const inner = height - 2 * frameWidth;
  if (part === 'screen' || part === 'fine' || part === 'heavy') {
    // 格子付き障子の太い横桟と中央の組子をそろえるため、通常の障子は偶数に分割する。
    const rows = part === 'fine' ? Math.round(inner / 8) : 2 * Math.round(inner / 28);
    let content = `<g transform="scale(1 ${height/120})">${use}</g>`;
    const divisions = part === 'heavy' ? Math.min(2, rows) : rows;
    for (let i = 1; i < divisions; i++) {
      const y = frameWidth + inner * i / divisions;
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
      return `<g transform="translate(0 ${upper}) scale(1 ${thickness/11})">${use}</g>
        <g transform="translate(0 ${lower}) scale(1 ${thickness/11})">${use}</g>`;
    }
    const clearance = margin + thickness + inner * 0.05;
    const scale = Math.min(1, (inner - 2 * clearance) / 40);
    const center = frameWidth + Math.max(inner * 0.31, clearance + 20 * scale);
    return `<g transform="translate(60 ${center}) scale(${scale}) translate(-60 -49)">${use}</g>`;
  }
  if (['lattice','thin','grille','bars','komai','slat','horizontal','diamond','wire','mesh'].includes(part)) {
    const count = Math.max(1, Math.round(height / 120));
    let rows = '';
    for (let i=0; i<count; i++) rows += `<g transform="translate(0 ${i*120})">${use}</g>`;
    return `<g transform="scale(1 ${height/(count*120)})">${rows}</g>`;
  }
  if (['mountain','bamboo','plum','waves'].includes(part)) {
    return `<g transform="translate(0 ${height-120})">${use}</g>`;
  }
  if (part === 'window' || part === 'round') {
    const scale = Math.min(1, (height-4)/(part==='round'?84:56));
    const center = height/2;
    return `<g transform="translate(60 ${center}) scale(${scale}) translate(-60 -60)">${use}</g>`;
  }
  return `<g transform="scale(1 ${height/120})">${use}</g>`;
}

/** 正面図の左右の枠幅を返す。@param id 素材ID @param height 段の高さcm @returns 幅120の正面図での片側の枠幅 */
export function materialFrameWidth(id: MaterialId, height: number): number {
  const asset = assets[id];
  if (!asset) return 0;
  const frame = asset[1];
  if (asset[0] === 'awning') return .75;
  // オイル木板の両端は鋲を打つ余白として木肌を残す。
  if (asset[0] === 'oiled' || asset[0] === 'aged') return 5;
  // 光線の枠はSVG部品内の幅320に対して左右各9。
  if (frame === 'integral') return 120 * 9 / 320;
  return Math.min(frame === 'black' ? 3 : 5, height / 5);
}

/** 完成アセットを段の実寸に合わせて合成する。@param id 完成アセット @param height 高さcm @returns 画像URL、開放なら空文字 */
export function materialImage(id: MaterialId, height: number): string {
  const asset = assets[id];
  if (!asset) return '';
  const key = id + ':' + height;
  const saved = cache.get(key);
  if (saved) return saved;
  const [base,frame,decoration=[],cutout] = asset;
  const w = materialFrameWidth(id, height);
  let content = layer(base,height,w);
  for (const part of decoration) content += layer(part,height,w);
  if (cutout) content += layer(cutout,height,w);
  if (frame !== 'integral') {
    const side = colors[frame], rail = frame==='wood'?'url(#rail)':side;
    content += `<path fill="${side}" d="M0 0h${w}v${height}H0ZM120 0h-${w}v${height}h${w}Z"/>
      <rect width="120" height="${w}" fill="${rail}"/><rect y="${height-w}" width="120" height="${w}" fill="${rail}"/>
      <rect x="${w}" y="${w}" width="${120-2*w}" height="${height-2*w}" fill="none" stroke="#3e281d" stroke-width=".8"/>`;
  }
  const url = imageUrl(library, '0 0 120 ' + height, content);
  cache.set(key,url);
  return url;
}

/** 取っ手を台座込みで作る。@param id 取っ手 @returns 画像URL */
export function handleImage(id: Handle['id']): string {
  const saved = cache.get(id);
  if (saved) return saved;
  const { height } = HANDLES[id];
  const box = id === 'wood-pull' ? '0 0 40 240'
    : id === 'lever' ? '-65 -31 130 62'
    : height <= 9 ? '-44 -44 88 88' : '-40 -63 80 126';
  // 木製棒引手は正方形の見本でも細長い角材の比率を保つ。
  const url = imageUrl(handles,box,`<use xlink:href="#${id}"/>`,id === 'wood-pull' ? 'xMidYMid meet' : 'none');
  cache.set(id,url);
  return url;
}
