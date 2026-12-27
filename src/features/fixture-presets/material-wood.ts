import { WOOD_COLORS, type WoodColor } from './model.ts';
import { grad, materialRandom } from './material-texture.ts';

// parts.svg の木部の原色ごとに、白木・赤茶・焦茶・墨黒の順で指定する。
// 障子などと共用する枠は木材を合成するときだけ着色し、金具の色は保持する。
const woodPaint: Record<string, readonly [string, string, string, string]> = {
  // 板目・縦枠・横枠・格子窓
  '#834b2b': ['#a97d52', '#60351e', '#241b16', '#0f0e0d'],
  '#cc915d': ['#f7e6c3', '#ad6d40', '#705c50', '#423f39'],
  '#bf8351': ['#efd7ac', '#a36539', '#604c41', '#35332e'],
  '#b97c4b': ['#e4c69a', '#93562f', '#523f36', '#292824'],
  '#764224': ['#996e44', '#67391c', '#281e19', '#13110f'],
  '#82412388': ['#b6865188', '#592a1488', '#24161099', '#050402b0'],
  '#754125': ['#a17951', '#572d17', '#241913', '#0b0a09'],
  '#bf8050': ['#e6c89a', '#a46137', '#5d4539', '#302f2b'],
  '#ce955e': ['#f9e9c9', '#bd7a4a', '#796154', '#504d46'],
  '#a3663a': ['#d8b888', '#874624', '#4e392f', '#25241f'],
  '#65371d': ['#916940', '#502615', '#25170f', '#100e0c'],
  '#d69a60': ['#f9e8c4', '#bf7e4e', '#8c7362', '#615d53'],
  '#a56537': ['#e1bf8d', '#8c4d26', '#523f36', '#302f2a'],
  '#744022': ['#a57c52', '#57280e', '#281b15', '#141311'],
  '#3e281d': ['#83603c', '#291409', '#1b120e', '#080705'],
  '#513222': ['#9c7548', '#492815', '#261b14', '#100f0d'],
  // 節のある縦板
  '#60351e': ['#ab8156', '#60351e', '#241b16', '#0f0e0d'],
  '#995b32': ['#e7c99e', '#995b32', '#513f35', '#292724'],
  '#aa7046': ['#f5e0bb', '#aa7046', '#685449', '#3a3834'],
  '#905630': ['#e5c495', '#905630', '#4f3d34', '#272523'],
  '#67391c': ['#ae8353', '#67391c', '#281e19', '#13110f'],
  '#311608': ['#906133', '#311608', '#1c120d', '#090706'],
  '#f5cd9b': ['#fff6d9', '#f5cd9b', '#ddc3a5', '#dfd4bd'],
  '#2f190f': ['#95673e', '#2f190f', '#170f0a', '#090807'],
  '#ffc18a': ['#fff3d9', '#ffc18a', '#c5a48c', '#b0a695'],
  '#492815': ['#966634', '#492815', '#21160f', '#0b0907'],
  '#381c10': ['#835d32', '#381c10', '#1b120d', '#070504'],
  '#ecb77c': ['#fff4cd', '#ecb77c', '#b28a6c', '#897d69'],
  '#2c180d': ['#b79163', '#2c180d', '#251b15', '#080604'],
  '#341c11': ['#876240', '#341c11', '#2b1e17', '#141210'],
};

/**
 * 木部の原色を一度だけ置き換え、色の重複による再変換を防ぐ。
 * @param content 参照する部品を含むSVG
 * @param color 木部の色
 * @returns 着色したSVG
 */
export function paintWood(content: string, color: WoodColor): string {
  const index = WOOD_COLORS.indexOf(color);
  return content.replace(
    /#[a-f0-9]{6}(?:[a-f0-9]{2})?\b/g,
    /**
     * 木部に使う色だけを選ぶ。
     * @param source 部品の色
     * @returns 対応する色
     */
    source => woodPaint[source]?.[index] ?? source,
  );
}

const panelColors = {
  白木: {
    face: ['#c7a375', '#f5e1ba', '#e9d0a4', '#bc9567'],
    bevel: ['#fff4de', '#957047', '#926941', '#fff1ce'],
    frame: ['#e7c89c', '#eed6ab', '#956e45', '#815b39'],
    growth: [0.51, 0.33, 0.16],
    fine: [1, 0.93, 0.76],
  },
  赤茶: {
    face: ['#743d23', '#a85e32', '#90502c', '#72361b'],
    bevel: ['#f4b772', '#361909', '#351706', '#efaa65'],
    frame: ['#95532d', '#9e582e', '#52270f', '#441b0a'],
    growth: [0.21, 0.05, 0.01],
    fine: [1, 0.77, 0.44],
  },
  焦茶: {
    face: ['#392a22', '#6a5447', '#564237', '#30231c'],
    bevel: ['#b08f75', '#1a120c', '#170f0c', '#9e7b63'],
    frame: ['#544035', '#5b473a', '#1b140f', '#19100b'],
    growth: [0.09, 0.06, 0.04],
    fine: [0.84, 0.72, 0.58],
  },
  墨黒: {
    face: ['#181714', '#3d3b36', '#2c2a26', '#151410'],
    bevel: ['#777166', '#080705', '#060504', '#686259'],
    frame: ['#292824', '#2d2c28', '#100e0b', '#0d0b07'],
    growth: [0.02, 0.02, 0.01],
    fine: [0.65, 0.63, 0.56],
  },
} as const;

/**
 * 一枚の鏡板と四辺の框に同じ木目を使い、面取りで凹みを描く。
 * @param color 木部の色
 * @param h 段の高さ
 * @returns SVG断片
 */
export function singlePanel(color: WoodColor, h: number): string {
  const { face, bevel: edges, frame, growth, fine } = panelColors[color];
  const depth = Math.min(h / 30, 1);
  const rim = Math.min(8, h * 0.18);
  const out = rim + 1.8 * depth;
  const inside = out + 3.4 * depth;
  let svg = `<defs><linearGradient id="oak"><stop stop-color="${face[0]}"/><stop offset=".39" stop-color="${face[1]}"/><stop offset=".83" stop-color="${face[2]}"/><stop offset="1" stop-color="${face[3]}"/></linearGradient>
  <filter id="growth" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency=".55 .032" numOctaves="4" seed="28"/>
  <feColorMatrix type="matrix" values="0 0 0 0 ${growth.join(' 0 0 0 0 ')} 1.8 0 0 0 -.58"/></filter>
  <filter id="fine" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="2 .116" numOctaves="2" seed="91"/>
  <feColorMatrix type="matrix" values="0 0 0 0 ${fine.join(' 0 0 0 0 ')} 1.45 0 0 0 -.59"/></filter>
  </defs>`;
  /**
   * 縦木目を描く。
   * @param w 木幅
   * @param l 長さ
   * @param color 塗り色
   * @returns 板
   */
  function surface(w: number, l: number, color: string): string {
    const r = `<rect width="${w}" height="${l}"`;
    return (
      r +
      ` fill="${color}"/>` +
      r +
      ' filter="url(#growth)" opacity=".34"/>' +
      r +
      ' filter="url(#fine)" opacity=".27"/>'
    );
  }
  /**
   * 面取り四辺の陰影を描く。
   * @param a 外側の距離
   * @param b 内側の距離
   * @param up 凸か
   * @returns 四辺の陰影
   */
  function bevel(a: number, b: number, up: boolean): string {
    const light = up ? edges[0] : edges[1];
    const dark = up ? edges[2] : edges[3];
    return `<path fill="${light}" d="M${a} ${h - a}V${a}H${120 - a}L${120 - b} ${b}H${b}V${h - b}Z"/>
      <path fill="${dark}" d="M${a} ${h - a}H${120 - a}V${a}L${120 - b} ${b}V${h - b}H${b}Z"/>`;
  }
  svg += surface(120, h, frame[0]);
  for (const y of [0, h - rim]) {
    svg += `<g transform="translate(${120 - rim} ${y}) rotate(90)">${surface(rim, 120 - 2 * rim, frame[1])}<rect width="${rim}" height="${120 - 2 * rim}" fill="none" stroke="${frame[2]}" stroke-width=".36"/></g>`;
  }
  svg += bevel(0, 0.62, true) + bevel(rim - 0.7, rim, true) + bevel(rim, out, false);
  svg += `<g transform="translate(${out} ${out})">${surface(120 - 2 * out, h - 2 * out, 'url(#oak)')}</g>
  <g opacity=".58">${bevel(out, inside, false)}</g>`;
  for (const v of [rim, out, inside]) {
    svg += `<rect x="${v}" y="${v}" width="${120 - 2 * v}" height="${h - 2 * v}" stroke="${frame[3]}" stroke-width=".5" fill="none"/>`;
  }
  return svg;
}

/**
 * 竹の節・繊維と、裏の横材を留める細い紐を描く。
 * @param h 高さ
 * @param amber 飴色か
 * @returns SVG断片
 */
export function bambooScreen(h: number, amber = false): string {
  const next = materialRandom(1727);
  const [edge, shade, mid, light, shine, trim, cord, rail] = amber
    ? ['#482514', '#824022', '#b46435', '#d3884d', '#ffcf8b', '#66371f', '#ba834f', '#935536']
    : ['#744722', '#ab7e46', '#d1a668', '#edce90', '#ffe2a1', '#95653e', '#bc8c52', '#b48650'];
  const n = 17;
  const step = 110 / n;
  const ys = [5 + (h - 10) * 0.245, 5 + (h - 10) * 0.755];
  let s = `<defs>
  <linearGradient id="b"><stop stop-color="${edge}"/><stop offset=".105" stop-color="${mid}"/><stop offset=".31" stop-color="${light}"/><stop offset=".59" stop-color="${mid}"/><stop offset=".92" stop-color="${shade}"/><stop offset="1" stop-color="${edge}"/></linearGradient>
  <linearGradient id="bar" x2="0" y2="1"><stop stop-color="${edge}"/><stop offset=".15" stop-color="${light}"/><stop offset=".72" stop-color="${rail}"/><stop offset="1" stop-color="${shade}"/></linearGradient>
  <linearGradient id="joint" x2="0" y2="1"><stop stop-color="${shade}" stop-opacity="0"/><stop offset=".41" stop-color="${shade}" stop-opacity=".43"/><stop offset=".48" stop-color="${shine}" stop-opacity=".5"/><stop offset=".55" stop-color="${edge}" stop-opacity=".64"/><stop offset="1" stop-color="${shade}" stop-opacity="0"/></linearGradient>
  <g id="knee"><path d="M-2.87 -2.5Q-2.82 -.6 -3.23 0Q-2.79 .6 -2.87 2.5H2.87Q2.79 .6 3.23 0Q2.82 -.6 2.87 -2.5Z" fill="url(#b)"/>
  <path d="M-3.23 0L-2.87 -2.5H2.87L3.23 0 2.87 2.5H-2.87Z" fill="url(#joint)"/>
  <path d="M-3.06 .12Q-.6 -.2 3.07 .13" stroke="${edge}" stroke-width=".13" opacity=".7" fill="none"/>
  <path d="M-2.6 0l.5 -.9 .22 .74 1.5 .12" fill="${edge}" opacity=".56"/></g>
  </defs><rect width="120" height="${h}" fill="#d8eaf0"/>`;
  for (const y of ys) {
    s += `<rect y="${y - 2.65}" width="120" height="5.3" fill="url(#bar)"/>`;
  }
  for (let i = 0; i < n; i++) {
    const x = 5 + step * (i + 0.5);
    const k = 0.98 + next() * 0.045;
    s += `<g transform="translate(${x} 0) scale(${k} 1)"><rect x="-2.47" width="5.76" height="${h}" fill="#3f2410" opacity=".27"/><rect x="-2.87" width="5.74" height="${h}" fill="url(#b)"/>`;
    const tint = next();
    s += `<rect x="-2.87" width="5.74" height="${h}" fill="${tint > 0.46 ? shine : edge}" opacity="${Math.abs(tint - 0.46) * 0.32}"/>`;
    for (let y = 7 + next() * 35; y < h - 6; y += 31 + next() * 17) {
      s += `<use href="#knee" transform="translate(0 ${y}) skewY(${next() * 8 - 4}) scale(${next() > 0.5 ? 1 : -1} 1)"/>`;
    }
    for (let j = 0; j < 30; j++) {
      const a = next() * 5.34 - 2.67;
      const b = next() * h - 26;
      s += `<path d="M${a} ${b}q${next() * 0.45 - 0.22} 13 ${next() * 0.26 - 0.13} ${29 + next() * 55}" fill="none" stroke="${j % 3 ? edge : shine}" opacity="${0.06 + next() * 0.2}" stroke-width="${0.055 + next() * 0.1}"/>`;
    }
    for (const y of ys) {
      const angle = 0.78 + next() * 0.62;
      const d = `M-2.93 ${y + angle}Q-.3 ${y + 0.25} 2.91 ${y - angle}`;
      s += `<g fill="none"><path d="${d}" transform="translate(0 .18)" stroke="${edge}" stroke-width=".68" opacity=".66"/><path d="${d}" stroke="${cord}" stroke-width=".56"/><path d="${d}" transform="translate(0 -.15)" stroke="${shine}" stroke-width=".18" opacity=".78"/></g>`;
    }
    s += '</g>';
  }
  s += `<path d="M2.5 0V${h}M117.5 0V${h}M0 2.5H120M0 ${h - 2.5}H120" stroke="${trim}" stroke-width="5"/><rect x="5" y="5" width="110" height="${h - 10}" stroke="#3e281d" stroke-width=".8" fill="none"/>`;
  return s;
}

/**
 * 竹と巻き紐を描く。
 * @param h 高さ
 * @returns 素材SVG
 */
export function komai(h: number): string {
  const n = 12;
  const inner = h - 10;
  const rows = 6 * Math.max(1, Math.round(h / 120));
  const dy = inner / (rows + 1);
  const w = 2.65;
  const thick = Math.min(2.8, dy * 0.47);
  let svg = `<defs>
  <linearGradient id="cane"><stop stop-color="#9f896b"/><stop offset=".1" stop-color="#cbb996"/><stop offset=".33" stop-color="#f7ebce"/><stop offset=".6" stop-color="#e4d7b8"/><stop offset=".92" stop-color="#b4a181"/><stop offset="1" stop-color="#89755d"/></linearGradient>
  <linearGradient id="rear" x2="0" y2="1"><stop stop-color="#b19a7c"/><stop offset=".18" stop-color="#dac8a8"/><stop offset=".7" stop-color="#c2ac89"/><stop offset="1" stop-color="#948165"/></linearGradient>
  <g id="node"><path d="M-1.54 .1 Q0 -.3 1.54 .18" fill="none" stroke="#80684b" stroke-width=".46"/><path d="M-1.56 -.34 Q0 -.71 1.56 -.33" fill="none" stroke="#f5e5c4" stroke-width=".45"/><path d="M-.7 -.48l.23 -1.1L.2 -.54" fill="#b39772"/></g>
  </defs><rect width="120" height="${h}" fill="#d8eaf0"/>`;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 1; i <= rows; i++) {
    const y = 5 + dy * i;
    ys.push(y);
    svg += `<rect x="0" y="${y - thick / 2 + 0.42}" width="120" height="${thick}" fill="#37240d" opacity=".16"/><rect y="${y - thick / 2}" width="120" height="${thick}" fill="url(#rear)"/><path d="M0 ${y - thick * 0.15}H120" stroke="#fff2c9" opacity=".38" stroke-width=".14"/>`;
  }
  for (let i = 1; i <= n; i++) {
    const x = 5 + (110 * i) / (n + 1);
    xs.push(x);
    const wi = w + 0.19 * Math.cos(i * 7);
    svg += `<g transform="translate(${x} 0)"><rect x="${-wi / 2 + 0.48}" width="${wi + 0.25}" height="${h}" fill="#513c24" opacity=".16"/><rect x="${-wi / 2}" width="${wi}" height="${h}" fill="url(#cane)"/><path d="M-.8 0Q-.3 ${h * 0.4} -.62 ${h}M.6 0V${h}" fill="none" stroke="#8e7355" stroke-width=".12" opacity=".36"/>`;
    for (let y = 7 + ((i * 17 + 4) % 23); y < h - 6; y += 24 + (i % 4)) {
      svg += `<use href="#node" transform="translate(0 ${y}) scale(${wi / 3})"/>`;
    }
    svg += '</g>';
  }
  /**
   * 細い紐に片側だけ陰をつける。
   * @param d 経路
   * @param size 紐幅
   * @returns 描画断片
   */
  function cord(d: string, size: number): string {
    return `<g stroke-linecap="round" fill="none"><path d="${d}" transform="translate(0 .18)" stroke="#766043" stroke-width="${size + 0.2}" opacity=".78"/><path d="${d}" stroke="#b39a70" stroke-width="${size}"/><path d="${d}" transform="translate(0 -.12)" stroke="#ebdab4" stroke-width="${size * 0.43}"/></g>`;
  }
  const lines = h === 30 ? [2] : [1, rows - 2];
  for (const i of lines) {
    const y = ys[i];
    const r = Math.min(1.9, dy * 0.38);
    for (const [j, x] of xs.entries()) {
      const left = j ? xs[j - 1] + w * 0.57 : 4;
      const right = x - w * 0.57;
      const slope = r * (0.82 + 0.16 * Math.sin(j * 13 + i));
      svg += cord(`M${left} ${y - slope * 0.7}Q${(left + right) / 2} ${y + 0.42} ${right} ${y + slope * 0.68}`, 0.54);
      svg += cord(`M${right - 0.27} ${y + slope}Q${x + 0.2} ${y + 0.22} ${x + w * 0.54} ${y - slope}`, 0.72);
      if ((j + i) % 4 === 1) {
        svg += cord(
          `M${right + 0.36} ${y + slope + 0.28}Q${x + 0.3} ${y + 0.81} ${x + w * 0.65} ${y - slope + 0.46}`,
          0.4,
        );
      }
    }
    svg += cord(`M${xs[n - 1] + w * 0.47} ${y - r * 0.69}L116 ${y + 0.4}`, 0.5);
  }
  for (const i of [2, 8]) {
    const x = (xs[i] + xs[i + 1]) / 2;
    svg += cord(`M${x} 5V${h - 5}`, 0.6);
    for (const y of ys) {
      svg += cord(`M${x - 1.15} ${y + thick * 0.55}q1.22 -.34 2.22 ${-thick * 1.09}`, 0.5);
    }
  }
  svg += `<path d="M2.5 0V${h}M117.5 0V${h}M0 2.5H120M0 ${h - 2.5}H120" stroke="#95653e" stroke-width="5"/><rect x="5" y="5" width="110" height="${inner}" stroke="#3e281d" stroke-width=".8" fill="none"/>`;
  return svg;
}

/**
 * 開口の前後に同幅の竪板を並べ、木目と奥行きを描く。
 * @param h 高さ
 * @returns SVG断片
 */
export function muso(h: number): string {
  const count = 5;
  const rand = materialRandom(721);

  const side = 6;
  const rim = Math.min(6.4, h * 0.16);
  const gap = h - 2 * rim;
  const b = 108 / (count * 2 - 1);
  let defs =
    grad('cut', 'x', [
      [0, '#2f150a', 0.91],
      [0.022, '#371c0d', 0.35],
      [0.045, '#ecab69', 0.25],
      [0.075, '#ffebac', 0.27],
      [0.12, '#ffdf9d', 0.07],
      [0.64, '#ffd9a0', 0],
      [0.92, '#4e1c0c', 0.13],
      [0.979, '#351208', 0.36],
      [1, '#301007', 0.93],
    ]) +
    grad('recess', 'x', [
      [0, '#231009', 0.78],
      [0.09, '#3d190e', 0.46],
      [0.23, '#663621', 0.06],
      [0.44, '#2a120b', 0.21],
      [0.72, '#1e0a05', 0.53],
      [1, '#1d0a04', 0.92],
    ]) +
    grad('cast', 'y', [
      [0, '#170b06', 0.93],
      [0.16, '#260e04', 0.68],
      [0.49, '#381e12', 0.24],
      [1, '#3e180e', 0],
    ]) +
    grad('rail', 'y', [
      [0, '#391d10', 0.67],
      [0.035, '#f9cd86', 0.47],
      [0.084, '#f2c78a', 0.18],
      [0.57, '#68391e', 0.07],
      [0.89, '#471806', 0.3],
      [0.95, '#eab986', 0.13],
      [1, '#1e0c03', 0.75],
    ]) +
    grad('cill', 'y', [
      [0, '#2e1109'],
      [0.24, '#77523e'],
      [0.79, '#c59670'],
      [1, '#ecc698'],
    ]) +
    grad('foot', 'y', [
      [0, '#220c06', 0],
      [0.85, '#210d05', 0.14],
      [1, '#210c05', 0.64],
    ]) +
    grad('air', 'y', [
      [0, '#7e949d'],
      [0.23, '#c4dce3'],
      [0.83, '#daebf0'],
      [1, '#b5cdd5'],
    ]) +
    grad('cool', 'y', [
      [0, '#4c1c0c', 0.24],
      [0.47, '#ebad6c', 0.02],
      [1, '#5d2317', 0.14],
    ]) +
    `<filter id="fiber" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="1.4 .1" numOctaves="3" seed="73" result="n"/>
  <feColorMatrix in="n" type="matrix" values="0 0 0 0 .11 0 0 0 0 .026 0 0 0 0 .01 1.46 0 0 0 -.56" result="dark"/>
  <feColorMatrix in="n" type="matrix" values="0 0 0 0 1 0 0 0 0 .81 0 0 0 0 .52 -1 0 0 0 .43" result="light"/>
  <feBlend in="light" in2="dark"/></filter>
  <filter id="pore" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="2.1" numOctaves="2" seed="45"/>
  <feColorMatrix type="matrix" values="0 0 0 0 .21 0 0 0 0 .064 0 0 0 0 .019 1.05 0 0 0 -.43"/></filter>`;
  /**
   * 木目に沿って細長い筋を作り、節の周りで曲げる。
   * @param id 板名
   * @param width 板幅
   * @param len 板長
   * @param col 地色
   * @param knot 節を入れるか
   * @returns 木目付き板
   */
  function timber(id: string, width: number, len: number, col: string, knot: boolean): string {
    const kx = width * (0.28 + rand() * 0.42);
    const ky = len * (0.28 + rand() * 0.49);
    const kw = width * 0.081;
    const phase = rand() * 6.28;
    const amp = width * (0.04 + rand() * 0.025);
    const box = `<rect width="${width}" height="${len}"`;
    defs += `<clipPath id="${id}">${box}/></clipPath>`;
    let m = `<g clip-path="url(#${id})">${box} fill="${col}"/>`;
    for (let j = 0; j < width * 2; j++) {
      const x = (rand() * 1.18 - 0.09) * width;
      const top = -len * 0.4 + rand() * len;
      const end = top + len * (0.24 + rand() * 1.27);
      const pts = Math.ceil((end - top) / 4);
      let d = '';
      for (let p = 0; p <= pts; p++) {
        const y = top + ((end - top) * p) / pts;
        const off = knot
          ? (x > kx ? 1 : -1) * kw * 1.56 * Math.exp(-Math.abs(x - kx) / (kw * 2.9) - (y - ky) ** 2 / (kw ** 2 * 19))
          : 0;
        const curve = amp * (Math.sin(y / 17 + phase + x / width) * 0.78 + 0.26 * Math.sin(y / 7 + phase));
        d += `${p ? 'L' : 'M'}${(x + curve + off + 0.046 * rand()).toFixed(2)} ${y.toFixed(2)}`;
      }
      const color = rand() > 0.47 ? '#541905' : '#ffd695';
      m += `<path d="${d}" fill="none" stroke="${color}" opacity="${0.046 + 0.17 * rand()}" stroke-width="${0.045 + rand() ** 3 * 0.6}"/>`;
    }
    if (knot) {
      const xx = kx + amp * (Math.sin(ky / 17 + phase + kx / width) * 0.78 + 0.26 * Math.sin(ky / 7 + phase));
      m += `<g transform="translate(${xx} ${ky}) scale(${kw}) rotate(5)" opacity=".56">
      <path d="M0 -6Q2.9 1 .12 7Q-2.65 -1 0 -6ZM0 -4Q-1.9 .2 .04 4.7Q1.63 1 0 -4Z" fill="#723318" fill-rule="evenodd" opacity=".43"/>
      <ellipse rx=".84" ry="2.14" fill="#783316"/><ellipse cy=".15" rx=".51" ry="1.41" fill="#441e10"/>
      <path d="M-.8 1Q-.23 3.9 .78 .5" stroke="#fcc189" fill="none" stroke-width=".19"/></g>`;
    }
    return m + box + ' filter="url(#fiber)" opacity=".59"/>' + box + ' filter="url(#pore)" opacity=".34"/></g>';
  }
  let s = `<rect width="120" height="${h}" fill="#30180d"/>
  <rect x="6" y="${rim}" width="108" height="${gap}" fill="url(#air)"/>`;
  const front = ['#bf7241', '#ad633a', '#bc774d', '#a95e34', '#b77043'];
  const shade = Math.min(gap * 0.33, 9);
  const slope = Math.min(1.6, gap * 0.05);
  for (let i = 0; i < count - 1; i++) {
    const x = side + (2 * i + 1.5) * b;
    s += `<g transform="translate(${x} ${rim})">
    ${timber('back' + i, b, gap, '#965433', false)}
    <rect width="${b * 0.5}" height="${gap}" fill="url(#recess)"/>
    <rect x="-.63" width=".68" height="${gap}" fill="#3e2015"/>
    <rect width="${b * 0.5}" height="${shade * 1.7}" fill="url(#cast)"/></g>`;
  }
  s += `<rect x="6" y="${h - rim - slope}" width="108" height="${slope}" fill="url(#cill)"/>`;
  for (let i = 0; i < count; i++) {
    const x = side + 2 * i * b;
    s += `<g transform="translate(${x} ${rim})">
    <rect x="${b - 0.08}" width=".68" height="${gap - 0.25}" fill="#462314"/>
    ${timber('front' + i, b, gap, front[i], i === 1 || i === count - 2)}
    <rect width="${b}" height="${gap}" fill="url(#cool)"/>
    <rect width="${b}" height="${gap}" fill="url(#cut)"/>
    <rect width="${b}" height="${shade}" fill="url(#cast)"/>
    <rect y="${gap - 3}" width="${b}" height="3" fill="url(#foot)"/></g>`;
  }
  for (const x of [0, 114]) {
    s += `<g transform="translate(${x} ${rim})">${timber('post' + x, side, h - rim, '#99582e', false)}
    <rect width="6" height="${h - rim}" fill="url(#cut)"/>
    <rect width="6" height="${shade * 0.58}" fill="url(#cast)"/></g>`;
  }
  for (const [y, w, x] of [
    [0, 120, 0],
    [h - rim, 108, 6],
  ]) {
    s += `<g transform="translate(${x} ${y})"><g transform="translate(${w} 0) rotate(90)">${timber('beam' + x, rim, w, x ? '#945732' : '#a56437', false)}</g>
    <rect width="${w}" height="${rim}" fill="url(#rail)"/>
    <path d="M0 ${rim - 0.19}H${w}" stroke="#351909" stroke-width=".38"/></g>`;
  }
  s += `<rect x=".18" y=".18" width="119.64" height="${h - 0.36}" stroke="#301304" stroke-width=".36" fill="none"/>`;
  return `<defs>${defs}</defs>${s}`;
}
