import { grad, materialRandom } from './material-texture.ts';

/**
 * 一定の菱形を繰り返すステンドグラスを作る。
 * @param h 建具高さ
 * @returns SVG断片
 */
export function stainedGlass(h: number): string {
  const colors = ['#e9eeee', '#b9e1ec', '#20adba', '#167d8d', '#f3c05a', '#285cb1', '#ffefd0'];
  const design = ['02104', '60135', '41020', '03206', '16042', '50210', '02603', '10420', '23061', '60402'];
  const tile = 'M0 -11L11 0 0 11 -11 0Z';
  const inset = Math.min(5, h / 5);
  const inner = h - 2 * inset;
  let s = `<defs>
  <clipPath id="opening"><rect x="5" y="${inset}" width="110" height="${inner}"/></clipPath>
  <linearGradient id="bloom" x1="0" y1="0" x2=".23" y2="1">
  <stop stop-color="#32505a" stop-opacity=".39"/><stop offset=".22" stop-color="#317790" stop-opacity=".12"/>
  <stop offset=".46" stop-color="#fffef3" stop-opacity=".045"/><stop offset=".72" stop-color="#fffbe6" stop-opacity=".2"/><stop offset="1" stop-color="#215666" stop-opacity=".31"/></linearGradient>
  <linearGradient id="lens" x1=".1" x2=".72" y2="1">
  <stop stop-color="#012841" stop-opacity=".28"/><stop offset=".24" stop-color="#fff" stop-opacity=".19"/><stop offset=".48" stop-color="#fff" stop-opacity="0"/><stop offset=".78" stop-color="#fff9cb" stop-opacity=".075"/><stop offset="1" stop-color="#152133" stop-opacity=".25"/></linearGradient>
  <linearGradient id="edge" x2="0" y2="1">
  <stop stop-color="#121924" stop-opacity=".47"/><stop offset=".31" stop-color="#133941" stop-opacity=".08"/><stop offset=".73" stop-color="#fffdeb" stop-opacity=".28"/><stop offset="1" stop-color="#fff" stop-opacity=".94"/></linearGradient>
  <linearGradient id="light" x2="0" y2="1">
  <stop stop-color="white" stop-opacity=".26"/><stop offset=".28" stop-color="white" stop-opacity=".62"/><stop offset=".7" stop-color="#fffffb" stop-opacity=".47"/><stop offset="1" stop-color="white" stop-opacity=".28"/></linearGradient>
  <linearGradient id="sides"><stop stop-color="#221b17" stop-opacity=".51"/><stop offset=".065" stop-color="#172022" stop-opacity="0"/><stop offset=".94" stop-color="#172022" stop-opacity="0"/><stop offset="1" stop-color="#221b17" stop-opacity=".5"/></linearGradient>
  <linearGradient id="shadows" x2="0" y2="1"><stop stop-color="#1c1715" stop-opacity=".6"/><stop offset="1" stop-color="#211c1a" stop-opacity="0"/></linearGradient>
  <filter id="ripple" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency=".18 .54" seed="46" numOctaves="3" result="waves"/>
  <feColorMatrix in="waves" type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 .99  3.6 0 0 0 -1.87" result="glow"/>
  <feColorMatrix in="waves" type="matrix" values="0 0 0 0 .08 0 0 0 0 .21 0 0 0 0 .3 -1.8 0 0 0 .83" result="dim"/>
  <feBlend in="glow" in2="dim" mode="normal"/></filter>
  <path id="pane" d="${tile}"/>
  <g id="lip"><path d="M-8.6 -.34L-3 -5.94Q-5.1 -2.5 -8.6 -.34" fill="#fff" opacity=".65"/><path d="${tile}" transform="scale(.922)" fill="none" stroke="url(#edge)" stroke-width=".86"/>
  <path d="M-8.6 1.1L-1 8.7Q-5 5.8 -8.6 1.1M.7 -9.15L6.1 -3.75Q3.4 -5.5 .7 -9.15" fill="#fff" opacity=".89"/></g>
  </defs>
  <rect width="120" height="${h}" fill="#513222"/>
  <g clip-path="url(#opening)">
  <rect width="120" height="${h}" fill="#333132"/>`;
  const rows = Math.ceil(inner / 22);
  let leads = '';
  let rims = '';
  for (let r = -rows; r <= rows; r++) {
    const y = h / 2 + r * 11;
    const odd = Math.abs(r) % 2;
    if (y + 11 <= inset || y - 11 >= h - inset) {
      continue;
    }
    for (let c = 0; c < 5 + odd; c++) {
      const x = 16 + c * 22 - odd * 11;
      const color = colors[Number(design[((r % 10) + 10) % 10][c % 5])];
      const loc = `x="${x}" y="${y}"`;
      s += `<use xlink:href="#pane" ${loc} fill="${color}"/><use xlink:href="#pane" ${loc} fill="url(#lens)" opacity="${0.4 + 0.19 * ((r + 20 + c) % 3)}"/>`;
      rims += `<use xlink:href="#lip" ${loc}/>`;
      leads += `M${x} ${y - 11}l11 11 -11 11 -11 -11Z`;
    }
  }
  s += `<rect width="120" height="${h}" fill="url(#bloom)"/>
  <rect width="120" height="${h}" filter="url(#ripple)" opacity=".23"/>
  ${rims}
  <g transform="translate(${h * 0.30043 - 22} 0) skewX(-31)">
  <path d="M-52 0h5v${h}h-5zM6 0h16v${h}H6zM26 0h2.6v${h}H26zM72 0h13v${h}h-13zM88 0h2.4v${h}h-2.4zM137 0h17v${h}h-17zM158 0h3v${h}h-3z" fill="url(#light)"/>
  </g>
  <path d="${leads}" fill="none" stroke="#342e29" stroke-linejoin="round" stroke-width=".99"/>
  <path d="${leads}" fill="none" stroke="#a99e87" stroke-width=".26" transform="translate(0 -.21)" opacity=".64"/>
  <rect x="5" y="${inset}" width="110" height="${inner}" fill="url(#sides)"/>
  <rect x="5" y="${inset}" width="110" height="${Math.min(8, inner * 0.26)}" fill="url(#shadows)"/>
  </g>
  <rect x="5" y="${inset}" width="110" height="${inner}" stroke="#2e211b" fill="none" stroke-width=".8"/>
  `;
  return s;
}

/**
 * 着色したノイズを塗り面に重ねる。
 * @param id 定義名
 * @param freq 基本周波数
 * @param count オクターブ数
 * @param slope 濃淡の差
 * @param shift 濃度の補正
 * @param rgb 色
 * @returns フィルター
 */
function texture(
  id: string,
  freq: string,
  count: number,
  slope: number,
  shift: number,
  rgb: [number, number, number],
): string {
  return `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="${count}" seed="${count * 23}" /><feColorMatrix type="matrix" values="0 0 0 0 ${rgb[0]} 0 0 0 0 ${rgb[1]} 0 0 0 0 ${rgb[2]} ${slope} 0 0 0 ${shift}"/></filter>`;
}

/**
 * 塗り面と隅金具のSVGを組む。
 * @param h 開口高
 * @param metal 隅金具の有無
 * @returns SVG断片
 */
export function plaster(h: number, metal = false): string {
  const rand = materialRandom(51662);
  const ih = h - 10;
  const full = `<rect width="120" height="${h}"`;
  const cap = `M0 0H15.7Q17 .25 17.5 1L19.4 1.17L21.4 2.44L19.4 3.7L17.4 3.88Q16.9 4.93 15.7 4.95H12.8Q11.35 5.05 11.4 6.5Q8.7 6.05 8.45 8.45Q6.05 8.7 6.5 11.4Q5.05 11.35 4.95 12.8V15.7Q4.93 16.9 3.88 17.4L3.7 19.4L2.44 21.4L1.17 19.4L1 17.5Q.25 17 0 15.7Z`;
  let s = `<defs>
  ${grad('chalk', 'y', [
    [0, '#aa9e8f'],
    [0.13, '#d7cebf'],
    [0.33, '#e6ded2'],
    [0.68, '#f6f5f4'],
    [0.86, '#f4f2ef'],
    [1, '#e0d6c7'],
  ])}
  ${grad('jamb', 'x', [
    [0, '#685d4f'],
    [0.1, '#b2a697'],
    [0.32, '#e6ddce'],
    [0.5, '#cec3b2'],
    [0.87, '#ad9f8d'],
    [1, '#7e7062'],
  ])}
  ${grad('head', 'y', [
    [0, '#d6cab8'],
    [0.23, '#bfb3a1'],
    [0.4, '#918474'],
    [0.9, '#796e62'],
    [1, '#4f443b'],
  ])}
  ${grad('sill', 'y', [
    [0, '#b4a693'],
    [0.24, '#e4d5bf'],
    [0.47, '#cdc1ad'],
    [0.55, '#b2a38f'],
    [1, '#908577'],
  ])}
  ${grad('sides', 'x', [
    [0, '#49382b', 0.56],
    [0.012, '#645140', 0.23],
    [0.048, '#7d6959', 0.06],
    [0.13, '#7c6857', 0],
    [0.85, '#645442', 0],
    [0.96, '#816c5a', 0.08],
    [0.988, '#695a4d', 0.27],
    [1, '#382b1c', 0.57],
  ])}
  ${grad('shade', 'y', [
    [0, '#221d17', 0.59],
    [0.12, '#2f261f', 0.32],
    [0.45, '#3e362f', 0.11],
    [1, '#55504b', 0],
  ])}
  ${grad('foot', 'y', [
    [0, '#91623e', 0],
    [0.6, '#a6754c', 0.08],
    [0.91, '#795235', 0.2],
    [1, '#523d29', 0.55],
  ])}
  ${texture('lime', '.044 .084', 5, 0.58, -0.2, [0.44, 0.366, 0.29])}
  ${texture('burnish', '.075 .245', 4, 0.81, -0.315, [1, 0.997, 0.985])}
  ${texture('sand', '1.5', 2, 0.83, -0.285, [0.24, 0.19, 0.15])}
  ${texture('dust', '.58 .91', 3, 2.4, -1.14, [0.45, 0.295, 0.16])}
  <clipPath id="face"><rect x="5" y="5" width="110" height="${ih}"/></clipPath>
  <radialGradient id="stain"><stop stop-color="#715339" stop-opacity=".21"/><stop offset="1" stop-color="#8a6950" stop-opacity="0"/></radialGradient>
  ${
    metal
      ? `<linearGradient id="blacksmith" x2=".75" y2=".84"><stop stop-color="#52483c"/><stop offset=".19" stop-color="#292624"/><stop offset=".42" stop-color="#4e4941"/><stop offset=".62" stop-color="#262322"/><stop offset="1" stop-color="#594635"/></linearGradient>
  <radialGradient id="stud" cx=".32" cy=".26" r=".72"><stop stop-color="#dbc69d"/><stop offset=".34" stop-color="#9c8660"/><stop offset=".8" stop-color="#47392b"/><stop offset="1" stop-color="#211b14"/></radialGradient>
  <path id="corner" d="${cap}"/>
  <g id="headpin"><circle cy=".17" r="1.07" fill="#1c1713"/><circle r=".92" fill="url(#stud)"/></g>`
      : ''
  }
  </defs>
  ${full} fill="url(#chalk)"/>
  <g clip-path="url(#face)">
  ${full} filter="url(#lime)" opacity=".52"/>
  ${full} filter="url(#burnish)" opacity=".57"/>
  `;
  for (let i = 0; i < h * 0.42; i++) {
    const x = rand() * 133 - 19;
    const y = rand() * ih + 5;
    const length = 8 + rand() * 32;
    s += `<path transform="translate(${x} ${y}) rotate(${rand() * 56 - 28})" d="M0 0q${length * 0.36} ${-rand() * 3} ${length} -.3q${-length * 0.45} ${rand() * 2 - 2.5} ${-length} .3" opacity="${0.018 + rand() * 0.048}" fill="${i % 4 ? '#fffeee' : '#967f65'}"/>`;
  }
  for (let i = 0; i < 55; i++) {
    const x = rand() * 109 + 5;
    const y = h - 5 - rand() ** 3 * ih;
    s += `<ellipse cx="${x}" cy="${y}" rx="${0.4 + rand() * 4}" ry="${0.3 + rand() * 2}" fill="url(#stain)" opacity="${rand() * 0.69}"/>`;
  }
  for (let i = 0; i < 410; i++) {
    const x = rand() * 110 + 5;
    const y = h - 5 - rand() ** 3 * ih;
    s += `<circle cx="${x}" cy="${y}" r="${0.046 + rand() ** 3 * 0.26}" fill="#67452d" opacity="${0.08 + rand() * 0.28}"/>`;
  }
  /**
   * 細いひびを短い折れ線で描く。
   * @param x 起点横位置
   * @param y 起点縦位置
   * @param dx 横の進み
   * @param dy 縦の進み
   * @param segments 長さ
   * @returns SVGのパス
   */
  function hairline(x: number, y: number, dx: number, dy: number, segments: number): string {
    let d = `M${x} ${y}`;
    for (let j = 0; j < segments; j++) {
      d += `l${dx + (rand() - 0.5) * 0.79} ${dy + (rand() - 0.5) * 0.64}`;
    }
    return `<path d="${d}" stroke="#79634e" fill="none" opacity=".32" stroke-width=".117"/>`;
  }
  s +=
    hairline(31, 5 + ih * 0.837, 0.57, -0.01, 73) +
    hairline(31, 5 + ih * 0.837, -0.49, -0.29, 20) +
    hairline(31, 5 + ih * 0.837, -0.3, 0.35, 22) +
    hairline(115, ih * 0.72, -0.6, 0.07, 42);
  s += `<rect x="5" y="5" width="110" height="${ih}" fill="url(#sides)"/>
  <rect x="5" y="5" width="110" height="${Math.min(24, ih * 0.28)}" fill="url(#shade)"/>
  <rect x="5" y="${h - 13}" width="110" height="8" fill="url(#foot)"/>
  <rect x="5" y="${h - 9}" width="110" height="4" filter="url(#dust)" opacity=".36"/>
  </g>
  <path d="M0 0L5 5V${h - 5}L0 ${h}Z" fill="url(#jamb)"/>
  <path transform="translate(120 0) scale(-1 1)" d="M0 0L5 5V${h - 5}L0 ${h}Z" fill="url(#jamb)"/>
  <path d="M0 0H120L115 5H5Z" fill="url(#head)"/>
  <path d="M0 ${h}H120L115 ${h - 5}H5Z" fill="url(#sill)"/>
  <rect x="5" y="5" width="110" height="${ih}" fill="none" stroke="#352b23" opacity=".72" stroke-width=".35"/>
  <path d="M0 0L5 5M120 0L115 5M0 ${h}l5 -5M120 ${h}l-5 -5" stroke="#574333" stroke-width=".26" opacity=".7"/>
  <rect x=".16" y=".16" width="119.68" height="${h - 0.32}" fill="none" stroke="#483e32" stroke-width=".32"/>
  ${full} filter="url(#sand)" opacity=".206"/>`;
  if (metal) {
    for (const [x, y, sx, sy] of [
      [6.1, 6.1, 1, 1],
      [113.9, 6.1, -1, 1],
      [6.1, h - 6.1, 1, -1],
      [113.9, h - 6.1, -1, -1],
    ]) {
      const z = Math.min(1, (ih - 3) / 64);
      s += `<g transform="translate(${x} ${y}) scale(${sx * z} ${sy * z})">
    <use xlink:href="#corner" x="${sx * 0.29}" y="${sy * 0.52}" fill="#453728" opacity=".46"/>
    <use xlink:href="#corner" fill="url(#blacksmith)" stroke="#1a1511" stroke-width=".31"/>
    <use xlink:href="#corner" fill="none" stroke="#b8905a" stroke-width=".23" transform="translate(.59 .59) scale(.873)" opacity=".73"/>
    <path d="M4 7L5.15 5.15L7 4L5.65 5.65Z" fill="#b0976e"/>
    </g>`;
      for (const [a, b] of [
        [2.5, 2.5],
        [14.6, 2.45],
        [2.45, 14.6],
      ]) {
        s += `<use xlink:href="#headpin" transform="translate(${x + sx * a * z} ${y + sy * b * z}) scale(${z})"/>`;
      }
    }
  }
  return s;
}

/**
 * 黒褐色の鉄板を横に継ぎ、補強入りは継ぎ目に帯鉄と鋲を重ねる。
 * @param h 高さ
 * @param banded 補強の有無
 * @returns SVG断片
 */
export function ironPlate(h: number, banded = false): string {
  const rows = Math.max(2, Math.round(h / 30));
  const step = (h - 10) / rows;
  const full = `<rect width="120" height="${h}"`;
  let svg = `<defs>
      <linearGradient id="iron" x2=".7" y2="1"><stop stop-color="#585455"/><stop offset="1" stop-color="#372f30"/></linearGradient>
      ${grad('joint', 'y', [
        [0, '#170f10', 0.5],
        [0.08, '#41241b', 0.11],
        [0.4, '#dbbaa1', 0],
        [0.92, '#391b13', 0.05],
        [1, '#2d1b16', 0.39],
      ])}
      ${texture('oxide', '.044 .042', 5, 3, -1.51, [0.56, 0.29, 0.16])}
      ${texture('scale', '.31 .24', 4, 2.2, -0.96, [0.065, 0.075, 0.09])}
      ${texture('streak', '1.1 .075', 3, 1.6, -0.74, [0.73, 0.52, 0.32])}
      ${texture('grain', '1.8', 2, 2.1, -0.89, [0.83, 0.75, 0.7])}
      ${
        banded
          ? grad('bar', 'y', [
              [0, '#171314'],
              [0.055, '#96816b'],
              [0.123, '#4a4340'],
              [0.22, '#352f2c'],
              [0.8, '#282526'],
              [0.93, '#362f2c'],
              [1, '#0e0b0c'],
            ]) +
            grad('shadow', 'y', [
              [0, '#090609', 0.9],
              [1, '#090609', 0],
            ]) +
            `<radialGradient id="head" cx=".34" cy=".28" r=".64">
          <stop stop-color="#b6a895"/><stop offset=".19" stop-color="#8e8376"/><stop offset=".51" stop-color="#524c48"/>
          <stop offset=".84" stop-color="#242021"/><stop offset="1" stop-color="#543c30"/>
        </radialGradient>
        <g id="rivet"><circle cx=".21" cy=".43" r="1.97" fill="#0d090a" opacity=".7"/>
          <circle r="1.57" fill="url(#head)" stroke="#171416" stroke-width=".26"/><circle cx="-.52" cy="-.69" r=".19" fill="#d4bf9b"/></g>`
          : ''
      }
    </defs>
    ${full} fill="url(#iron)"/>
    <rect x="2.5" y="2.5" width="115" height="${h - 5}" fill="none" stroke="#191315" stroke-width="5" opacity=".32"/>`;
  for (let i = 0; i < rows; i++) {
    const y = 5 + i * step;
    svg += `<rect x="5" y="${y}" width="110" height="${step}" fill="url(#joint)"/>
      <path d="M5 ${y}h110" stroke="#130f10" stroke-width=".54" opacity=".76"/>
      <path d="M5 ${y + 0.35}h110" stroke="#dfc29e" stroke-width=".14" opacity=".4"/>`;
  }
  svg += `<path d="M0 0l5 5h110l5 -5M0 ${h}l5 -5h110l5 5M5 5v${h - 10}M115 5v${h - 10}" fill="none" stroke="#180f10" stroke-width=".65"/>
    ${full} filter="url(#scale)" opacity=".64"/>
    ${full} filter="url(#oxide)" opacity=".49"/>
    ${full} filter="url(#streak)" opacity=".23"/>`;
  const random = materialRandom(719);
  // 錆と別に、帯鉄の下の鉄肌に縦方向の細い擦れを重ねる。
  let light = '';
  let dark = '';
  for (let i = 0; i < h * 4; i++) {
    const mark = `M${random() * 120} ${random() * h}l${random() * 0.35 - 0.17} ${random() ** 3 * 9 + 0.3}`;
    if (random() > 0.45) {
      light += mark;
    } else {
      dark += mark;
    }
  }
  svg += `<g fill="none" stroke-width=".12" opacity=".21">
    <path d="${light}" stroke="#f9dbaf"/><path d="${dark}" stroke="#110c09"/>
  </g>`;
  if (banded) {
    const upper = 5 + step * Math.round(rows / 3);
    for (const y of rows > 2 ? [upper, h - upper] : [h / 2]) {
      svg += `<rect x="5" y="${y + 3}" width="110" height="2.3" fill="url(#shadow)"/>
        <rect x="5" y="${y - 3.4}" width="110" height="6.8" fill="url(#bar)"/>`;
      for (let i = 0; i < 7; i++) {
        svg += `<use href="#rivet" x="${11 + (i * 98) / 6}" y="${y}"/>`;
      }
    }
  }
  return svg + full + ' filter="url(#grain)" opacity=".17"/>';
}
