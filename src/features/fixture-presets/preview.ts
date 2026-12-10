import { pressButton, themedButton } from '../../components/themed-button.ts';
import fitIcon from '../../assets/tabler/arrow-bar-to-up-dashed.svg?raw';
import fixedIcon from '../../assets/tabler/arrow-move-up-x.svg?raw';
import wood from '../../assets/fixture-materials/木板.svg?url';
import shoji from '../../assets/fixture-materials/障子.svg?url';
import fusuma from '../../assets/fixture-materials/襖紙.svg?url';
import lattice from '../../assets/fixture-materials/格子.svg?url';
import latticeShoji from '../../assets/fixture-materials/格子付き障子.svg?url';
import bamboo from '../../assets/fixture-materials/竹組み.svg?url';
import komai from '../../assets/fixture-materials/小舞（下地窓）.svg?url';
import ironGrille from '../../assets/fixture-materials/鉄格子.svg?url';
import stainedGlass from '../../assets/fixture-materials/ステンドグラス.svg?url';
import iron from '../../assets/fixture-materials/鉄板.svg?url';
import plaster from '../../assets/fixture-materials/土・漆喰.svg?url';
import muso from '../../assets/fixture-materials/無双板.svg?url';
import glass from '../../assets/fixture-materials/ガラス.svg?url';
import frostedGlass from '../../assets/fixture-materials/すりガラス.svg?url';
import mesh from '../../assets/fixture-materials/網.svg?url';
import latticeGlass from '../../assets/fixture-materials/格子付きガラス.svg?url';
import { MATERIALS, presetDisplayName, type Preset, validateConfiguration, type Configuration, type FixtureKind, type MaterialId } from './model.ts';

/** 開放は開口背景をそのまま見せるため画像を重ねない。 */
export const MATERIAL_IMAGES: Record<MaterialId, string | null> = { 'iron-grille': ironGrille, 'stained-glass': stainedGlass, wood, shoji, fusuma, lattice, 'lattice-shoji': latticeShoji, bamboo, komai, iron, plaster, muso, glass, 'frosted-glass': frostedGlass, mesh, 'lattice-glass': latticeGlass, open: null };
const SVG = 'http://www.w3.org/2000/svg';

/** 一覧で天井高への追従状態を確認できる選択ボタンを作る。@param preset 表示する建具 @param selected 選択中か @param select 選択操作 @returns プリセット名と状態アイコンのボタン */
export function fixturePresetButton(preset: Preset, selected: boolean, select: () => void): ReturnType<typeof themedButton> {
  const name = presetDisplayName(preset);
  const fits = preset.configuration.fitToCeiling !== false;
  const description = `天井高に合わせる：${fits ? 'ON' : 'OFF'}`;
  const button = themedButton(name, select);
  button.className = 'fixture-preset-name';
  button.title = `${name}（${description}）`;
  button.insertAdjacentHTML('afterbegin', fits ? fitIcon : fixedIcon);
  const icon = button.querySelector('svg')!;
  icon.setAttribute('slot', 'start');
  icon.setAttribute('aria-hidden', 'true');
  pressButton(button, selected);
  void button.updateComplete.then(/** 操作対象に状態の説明を渡す。@param なし @returns なし */ () => {
    button.button?.setAttribute('aria-description', description);
  });
  return button;
}

/** SVG要素を作り、属性を設定する。@param tag 要素名 @param attributes 属性 @returns SVG要素 */
function element<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number>): SVGElementTagNameMap[K] {
  const result = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) result.setAttribute(key, String(value));
  return result;
}

/** 建具の正面図を作る。寸法はcmに対応し、幅は編集用の固定幅とする。@param kind 戸または窓 @param config 開口と素材 @param options 設置先天井高、壁のみの表示、プリセット比較表示の指定 @returns アクセシブルなSVG */
export function fixturePreview(kind: FixtureKind, config: Configuration, options: { ceiling?: number; wallOnly?: boolean; comparison?: boolean } = {}): SVGSVGElement {
  const { ceiling = 220, wallOnly = false, comparison = false } = options;
  validateConfiguration(kind, config, 300);
  const width = 120, x = 40, top = ceiling - config.sillHeightCm - config.openingHeightCm;
  const extent = config.fitToCeiling === false ? 300 : ceiling;
  const bandHeight = comparison ? 26 : 14;
  const ceilingLabel = comparison ? (config.fitToCeiling === false ? '天井（非追従）' : '天井（追従）') : '天井';
  const svg = element('svg', { viewBox: `0 ${ceiling - extent - bandHeight} 200 ${extent + 2 * bandHeight}`, role: 'img', 'aria-label': `${kind === 'door' ? '戸' : '窓'}の正面図` });
  svg.classList.add('fixture-preset-preview');
  if (comparison) svg.setAttribute('aria-description', ceilingLabel);
  svg.append(element('rect', { x: 0, y: 0, width: 200, height: ceiling, fill: '#d8d3c6' }));
  if (wallOnly) { addBoundaries(svg, ceiling, bandHeight, ceilingLabel); return svg; }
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
  svg.append(element('line', { x1: 0, y1: ceiling - 1, x2: 200, y2: ceiling - 1, stroke: '#695b4b', 'stroke-width': 2 }));
  addBoundaries(svg, ceiling, bandHeight, ceilingLabel);
  return svg;
}

/** 壁の上下に天井と床の帯を表示する。@param ceiling 天井高 @param svg 表示先 @param bandHeight 帯の高さ @param ceilingLabel 天井帯に表示する文字列 @returns なし */
function addBoundaries(svg: SVGSVGElement, ceiling: number, bandHeight: number, ceilingLabel: string): void {
  for (const [name, y, label] of [['ceiling', -bandHeight, ceilingLabel], ['floor', ceiling, '床']] as const) {
    svg.append(element('rect', { x: 0, y, width: 200, height: bandHeight, fill: '#eeeae1', stroke: '#695b4b', 'stroke-width': 1, 'data-boundary': name }));
    const text = element('text', { x: 100, y: y + bandHeight / 2, 'dominant-baseline': 'central', 'text-anchor': 'middle', 'font-size': Math.round(bandHeight * 0.7), fill: '#51483e', 'pointer-events': 'none' }); text.textContent = label; svg.append(text);
  }
}
