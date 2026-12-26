import { pressButton, themedButton } from '../../components/themed-button.ts';
import fitIcon from '../../assets/tabler/arrow-bar-to-up-dashed.svg?raw';
import fixedIcon from '../../assets/tabler/arrow-move-up-x.svg?raw';
import { materialImage, materialFrameWidth, handleImage } from './material-renderer.ts';
import {
  canMountHandle,
  HANDLES,
  handleCenter,
  MATERIALS,
  presetDisplayName,
  type Preset,
  validateConfiguration,
  type Configuration,
  type FixtureKind,
} from './model.ts';
const SVG = 'http://www.w3.org/2000/svg';
// 正面図での視認性だけを調整し、台座の設置判定には実寸を使う。
const HANDLE_PREVIEW_SCALE = 1.15;
const HANDLE_FRAME_GAP_RATIO = 0.02;

/**
 * 一覧で天井高への追従状態を確認できる選択ボタンを作る。
 * @param preset 表示する建具
 * @param selected 選択中か
 * @param select 選択操作
 * @returns プリセット名と状態アイコンのボタン
 */
export function fixturePresetButton(
  preset: Preset,
  selected: boolean,
  select: () => void,
): ReturnType<typeof themedButton> {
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
  void button.updateComplete.then(
    /**
     * 操作対象に状態の説明を渡す。
     * @param なし
     * @returns なし
     */
    () => {
      button.button?.setAttribute('aria-description', description);
    },
  );
  return button;
}

/**
 * SVG要素を作り、属性を設定する。
 * @param tag 要素名
 * @param attributes 属性
 * @returns SVG要素
 */
function element<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const result = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) {
    result.setAttribute(key, String(value));
  }
  return result;
}

const OPENING_FRAME_WIDTH = 5;
/** 正面図の左右に描く塀の高さ。設置条件と作品データには使わない。 */
const FENCE_PREVIEW_CM = 180;

/**
 * 壁と建具の間に、戸は三方、窓は四方の枠を描く。
 * @param svg 正面図
 * @param kind 戸または窓
 * @param x 開口左端
 * @param top 開口上端
 * @param width 開口幅
 * @param bottom 開口下端
 * @param ceiling 床のY座標
 * @param fence 塀の戸か
 * @returns なし
 */
function addOpeningFrame(
  svg: SVGSVGElement,
  kind: FixtureKind,
  x: number,
  top: number,
  width: number,
  bottom: number,
  ceiling: number,
  fence: boolean,
): void {
  const half = OPENING_FRAME_WIDTH / 2;
  const left = x - half;
  const right = x + width + half;
  // 天井や床に接する場合だけ横枠を開口側に寄せ、境界の表示帯に隠れないようにする。
  const head = top === 0 ? half : top - half;
  const foot = kind === 'door' ? bottom : bottom === ceiling ? bottom - half : bottom + half;
  const d = fence
    ? `M${left} ${foot}V${top}M${right} ${top}V${foot}`
    : `M${left} ${foot}V${head}H${right}V${foot}` + (kind === 'window' ? 'Z' : '');
  const frame = element('g', { 'data-opening-frame': kind, fill: 'none', 'pointer-events': 'none' });
  // 素材の縁との間に細い影を残し、外枠の手前側を明るくする。
  frame.append(
    element('path', { d, stroke: '#594b40', 'stroke-width': OPENING_FRAME_WIDTH }),
    element('path', { d, stroke: '#ad9174', 'stroke-width': OPENING_FRAME_WIDTH - 1.5 }),
    element('path', { d, stroke: '#dcc2a0', 'stroke-width': 0.8, transform: 'translate(-0.8 -0.7)' }),
  );
  svg.append(frame);
  svg.style.setProperty('--opening-right', `${(100 * (x + width + OPENING_FRAME_WIDTH)) / svg.viewBox.baseVal.width}%`);
}

/**
 * 建具の正面図を作る。寸法はcmに対応し、幅は編集用の固定幅とする。
 * @param kind 戸または窓
 * @param config 開口と素材
 * @param options 設置先天井高、プリセット比較表示の指定
 * @returns アクセシブルなSVG
 */
export function fixturePreview(
  kind: FixtureKind,
  config: Configuration,
  options: { ceiling?: number; comparison?: boolean; fence?: boolean } = {},
): SVGSVGElement {
  const { ceiling = 220, comparison = false } = options;
  const fence = kind === 'door' && options.fence === true;
  const { handle, ...dimensions } = config;
  validateConfiguration(kind, dimensions, 300);
  const width = 120;
  const x = 40;
  const top = ceiling - config.sillHeightCm - config.openingHeightCm;
  const extent =
    fence || config.fitToCeiling === false ? 300 : Math.max(ceiling, config.openingHeightCm + config.sillHeightCm);
  const bandHeight = comparison ? 26 : 14;
  const ceilingLabel = comparison ? (config.fitToCeiling === false ? '天井（非追従）' : '天井（追従）') : '天井';
  const svg = element('svg', {
    viewBox: `0 ${ceiling - extent - bandHeight} 200 ${extent + 2 * bandHeight}`,
    role: 'img',
    'aria-label': `${kind === 'door' ? '戸' : '窓'}の正面図`,
  });
  svg.classList.add('fixture-preset-preview');
  if (fence) {
    svg.setAttribute('aria-description', '塀の戸・上部開放');
    const edge = ceiling - FENCE_PREVIEW_CM;
    svg.append(element('rect', { x: 0, y: ceiling - extent, width: 200, height: extent, fill: '#d8eaf0' }));
    for (const start of [0, x + width]) {
      svg.append(
        element('rect', { 'data-fence': '', x: start, y: edge, width: x, height: FENCE_PREVIEW_CM, fill: '#d8d3c6' }),
        element('path', { d: `M${start} ${edge}h${x}`, stroke: '#776a5a', 'stroke-width': 5 }),
      );
    }
  } else {
    if (comparison) {
      svg.setAttribute('aria-description', ceilingLabel);
    }
    svg.append(element('rect', { x: 0, y: 0, width: 200, height: ceiling, fill: '#d8d3c6' }));
  }
  svg.append(element('rect', { x, y: top, width, height: config.openingHeightCm, fill: '#d8eaf0' }));
  const center = top + handleCenter(config.openingHeightCm);
  const fitting = handle && HANDLES[handle.id];
  const heightScale = fitting?.placement === 'frame' ? 1.1 : handle?.id === 'square' ? 1.3 : 1;
  const halfHeight = fitting ? (fitting.height * HANDLE_PREVIEW_SCALE * heightScale) / 2 : 0;
  let frameWidth = 0;
  if (config.treatment === 'materials') {
    let y = top;
    for (const [index, segment] of config.segments.entries()) {
      // 境界にかかるときは太い側の枠からも余白を取る。
      if (handle && y < center + halfHeight && y + segment.heightCm > center - halfHeight) {
        frameWidth = Math.max(frameWidth, materialFrameWidth(segment.materialId, segment.heightCm));
      }
      const url = materialImage(segment.materialId, segment.heightCm);
      if (url) {
        const image = element('image', {
          x,
          y,
          width,
          height: segment.heightCm,
          href: url,
          preserveAspectRatio: 'none',
          'data-segment': index,
        });
        const title = element('title', {});
        title.textContent = `${MATERIALS[segment.materialId].name} ${segment.heightCm}cm`;
        image.append(title);
        svg.append(image);
      }
      y += segment.heightCm;
    }
  }
  if (handle && fitting && canMountHandle(config, handle.id)) {
    const w = fitting.width * HANDLE_PREVIEW_SCALE * (fitting.placement === 'frame' ? 1.2 : 1);
    const transform = handle.side === 'left' ? `translate(${x + width} 0) scale(-1 1)` : `translate(${x} 0)`;
    let inset = frameWidth + width * HANDLE_FRAME_GAP_RATIO;
    if (fitting.placement === 'frame') {
      // 枠付けは台座を含めた縦枠の中心に置き、足りない幅を建具の内側だけに補う。
      const mountWidth = Math.max(frameWidth, w + 3.2);
      inset = (mountWidth - w) / 2;
      if (mountWidth > frameWidth) {
        svg.append(
          element('rect', {
            'data-fitting-base': handle.id,
            transform,
            x: width - mountWidth,
            y: center - halfHeight - 2.2,
            width: mountWidth,
            height: 2 * halfHeight + 4.4,
            rx: 1.1,
            fill: '#73482c',
            stroke: '#492e1c',
            'stroke-width': 0.45,
          }),
        );
      }
    }
    svg.append(
      element('image', {
        'data-fitting': handle.id,
        href: handleImage(handle.id),
        width: w,
        height: 2 * halfHeight,
        x: width - w - inset,
        y: center - halfHeight,
        transform,
      }),
    );
  }
  const floor = kind === 'door' ? `M0 ${ceiling - 1}H${x}M${x + width} ${ceiling - 1}H200` : `M0 ${ceiling - 1}H200`;
  svg.append(element('path', { d: floor, stroke: '#695b4b', 'stroke-width': 2 }));
  addOpeningFrame(svg, kind, x, top, width, ceiling - config.sillHeightCm, ceiling, fence);
  addBoundaries(svg, ceiling, bandHeight, fence ? null : ceilingLabel);
  return svg;
}

/**
 * 壁の上下に天井と床の帯を表示する。
 * @param svg 表示先
 * @param ceiling 天井高
 * @param bandHeight 帯の高さ
 * @param ceilingLabel 天井帯に表示する文字列。塀はnull
 * @returns なし
 */
function addBoundaries(svg: SVGSVGElement, ceiling: number, bandHeight: number, ceilingLabel: string | null): void {
  for (const [name, y, label] of [
    ['ceiling', -bandHeight, ceilingLabel],
    ['floor', ceiling, ceilingLabel === null ? '地面' : '床'],
  ] as const) {
    if (label === null) {
      continue;
    }
    svg.append(
      element('rect', {
        x: 0,
        y,
        width: 200,
        height: bandHeight,
        fill: '#eeeae1',
        stroke: '#695b4b',
        'stroke-width': 1,
        'data-boundary': name,
      }),
    );
    const text = element('text', {
      x: 100,
      y: y + bandHeight / 2,
      'dominant-baseline': 'central',
      'text-anchor': 'middle',
      'font-size': Math.round(bandHeight * 0.7),
      fill: '#51483e',
      'pointer-events': 'none',
    });
    text.textContent = label;
    svg.append(text);
  }
}
