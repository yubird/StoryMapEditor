import wood from '../../assets/fixture-materials/木板.svg?url';
import shoji from '../../assets/fixture-materials/障子.svg?url';
import fusuma from '../../assets/fixture-materials/襖紙.svg?url';
import lattice from '../../assets/fixture-materials/格子.svg?url';
import latticeShoji from '../../assets/fixture-materials/格子付き障子.svg?url';
import bamboo from '../../assets/fixture-materials/竹組み.svg?url';
import komai from '../../assets/fixture-materials/小舞（下地窓）.svg?url';
import iron from '../../assets/fixture-materials/鉄板.svg?url';
import plaster from '../../assets/fixture-materials/土・漆喰.svg?url';
import muso from '../../assets/fixture-materials/無双板.svg?url';
import glass from '../../assets/fixture-materials/ガラス.svg?url';
import frostedGlass from '../../assets/fixture-materials/すりガラス.svg?url';
import mesh from '../../assets/fixture-materials/網.svg?url';
import latticeGlass from '../../assets/fixture-materials/格子付きガラス.svg?url';
import { MATERIALS, validateConfiguration, type Configuration, type FixtureKind, type MaterialId } from './model.ts';

/** 開放は開口背景をそのまま見せるため画像を重ねない。 */
export const MATERIAL_IMAGES: Record<MaterialId, string | null> = { wood, shoji, fusuma, lattice, 'lattice-shoji': latticeShoji, bamboo, komai, iron, plaster, muso, glass, 'frosted-glass': frostedGlass, mesh, 'lattice-glass': latticeGlass, open: null };
const SVG = 'http://www.w3.org/2000/svg';

/** SVG要素を作り、属性を設定する。@param tag 要素名 @param attributes 属性 @returns SVG要素 */
function element<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number>): SVGElementTagNameMap[K] {
  const result = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) result.setAttribute(key, String(value));
  return result;
}

/** 建具の正面図を作る。寸法はcmに対応し、幅は編集用の固定幅とする。@param kind 戸または窓 @param config 開口と素材 @param wallOnly 開口を設ける前の壁だけを表示するか @returns アクセシブルなSVG */
export function fixturePreview(kind: FixtureKind, config: Configuration, wallOnly = false): SVGSVGElement {
  validateConfiguration(kind, config);
  const width = 120, x = 40, top = 220 - config.sillHeightCm - config.openingHeightCm;
  const svg = element('svg', { viewBox: '0 -14 200 248', role: 'img', 'aria-label': `${kind === 'door' ? '戸' : '窓'}の正面図` });
  svg.classList.add('fixture-preset-preview');
  svg.append(element('rect', { x: 0, y: 0, width: 200, height: 220, fill: '#d8d3c6' }));
  if (wallOnly) { addBoundaries(svg); return svg; }
  svg.append(element('rect', { x, y: top, width, height: config.openingHeightCm, fill: '#d8eaf0' }));
  if (config.treatment === 'materials') {
    let y = top;
    for (const [index, segment] of config.segments.entries()) {
      const url = MATERIAL_IMAGES[segment.materialId];
      if (url) {
        const image = element('image', { x, y, width, height: segment.heightCm, href: url, preserveAspectRatio: 'none', 'data-segment': index });
        const title = element('title', {}); title.textContent = `${MATERIALS[segment.materialId].name} ${segment.heightCm}cm`; image.append(title); svg.append(image);
      }
      if (index > 0) svg.append(element('line', { x1: x, y1: y, x2: x + width, y2: y, stroke: '#695b4b', 'stroke-width': 2 }));
      y += segment.heightCm;
    }
  }
  svg.append(element('rect', { x, y: top, width, height: config.openingHeightCm, fill: 'none', stroke: '#695b4b', 'stroke-width': 5 }));
  svg.append(element('line', { x1: 0, y1: 219, x2: 200, y2: 219, stroke: '#695b4b', 'stroke-width': 2 }));
  addBoundaries(svg);
  return svg;
}

/** 壁の上下に天井と床の帯を表示する。@param svg 表示先 @returns なし */
function addBoundaries(svg: SVGSVGElement): void {
  for (const [name, y, label] of [['ceiling', -14, '天井'], ['floor', 220, '床']] as const) {
    svg.append(element('rect', { x: 0, y, width: 200, height: 14, fill: '#eeeae1', stroke: '#695b4b', 'stroke-width': 1, 'data-boundary': name }));
    const text = element('text', { x: 100, y: y + 10, 'text-anchor': 'middle', 'font-size': 10, fill: '#51483e', 'pointer-events': 'none' }); text.textContent = label; svg.append(text);
  }
}
