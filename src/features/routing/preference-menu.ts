/**
 * @file 地域図の経由地入力を止めずに移動手段ごとの優先候補を表示する。
 * @see [ルート探索](../../../docs/specs/L5/editor.route-search.md)
 */
import { themedButton } from '../../components/themed-button.ts';
import { focusToolCanvas } from '../../components/tool-tooltip.ts';

/**
 * 地点番号と水平・垂直方向の次の地点を避け、図面の端では反対側に出す。
 * @param menu 候補一覧
 * @param canvas 地域図
 * @param event 地点を選んだ位置
 * @returns なし
 */
function positionMenu(menu: HTMLElement, canvas: HTMLCanvasElement, event: PointerEvent): void {
  const rect = canvas.getBoundingClientRect();
  const right = Math.min(window.innerWidth, rect.right) - 6;
  const bottom = Math.min(window.innerHeight, rect.bottom) - 6;
  const { width, height } = menu.getBoundingClientRect();
  const x = event.clientX;
  const y = event.clientY;
  const left = x + 16 + width <= right ? x + 16 : x - 16 - width;
  const top = y + 12 + height <= bottom ? y + 12 : y - 12 - height;
  menu.style.left = Math.max(rect.left + 6, Math.min(left, right - width)) + 'px';
  menu.style.top = Math.max(rect.top + 6, Math.min(top, bottom - height)) + 'px';
}

/**
 * 移動手段を優先するか一度だけ尋ねる。外側のクリックや図面の確定は奪わない。
 * @param canvas 地域図
 * @param event 移動手段を離れたクリック
 * @param range 区間表示
 * @param question 移動手段についての問い
 * @param select 優先の有無を反映
 * @returns 表示と一時リスナーを終了する制御
 */
export function showPreferenceMenu(
  canvas: HTMLCanvasElement,
  event: PointerEvent,
  range: string,
  question: string,
  select: (prefer: boolean) => void,
): AbortController {
  const controller = new AbortController();
  const { signal } = controller;
  const close = controller.abort.bind(controller, undefined);
  const menu = document.createElement('div');
  menu.className = 'context route-preference-menu';
  menu.setAttribute('role', 'group');
  menu.setAttribute('aria-label', '指定経由地での優先ルート');
  const heading = document.createElement('strong');
  heading.textContent = range;
  const prompt = document.createElement('div');
  prompt.textContent = question;
  menu.append(heading, prompt);
  for (const prefer of [true, false]) {
    const button = themedButton(
      prefer ? '優先する' : '優先しない',
      /**
       * 直前の移動手段にまとめて回答し、次の地点入力に戻る。
       * @param なし
       * @returns なし
       */
      () => {
        close();
        select(prefer);
        focusToolCanvas(canvas);
      },
    );
    button.appearance = 'plain';
    menu.append(button);
  }
  document.body.append(menu);
  signal.addEventListener('abort', menu.remove.bind(menu), { once: true });
  // ボタンが描画された後の実寸で、長い駅名の折り返しにも合わせる。
  const observer = new ResizeObserver(positionMenu.bind(null, menu, canvas, event));
  observer.observe(menu);
  signal.addEventListener('abort', observer.disconnect.bind(observer), { once: true });
  positionMenu(menu, canvas, event);
  window.addEventListener('resize', close, { signal });
  window.addEventListener('blur', close, { signal });
  document.addEventListener(
    'pointerdown',
    /**
     * 図面や右ペインでは押した位置にそのまま操作を渡す。
     * @param e 押下
     * @returns なし
     */
    e => {
      if (!e.composedPath().includes(menu)) {
        close();
      }
    },
    { capture: true, signal },
  );
  document.addEventListener(
    'keydown',
    /**
     * Escapeは一覧だけを閉じる。上下キーで候補を選べる。
     * @param e キー操作
     * @returns なし
     */
    e => {
      if (e.key === 'Escape') {
        close();
        focusToolCanvas(canvas);
      } else if (
        (e.target === canvas || e.composedPath().includes(menu)) &&
        (e.key === 'ArrowDown' || e.key === 'ArrowUp')
      ) {
        const buttons = Array.from(menu.querySelectorAll('wa-button'));
        const current = buttons.indexOf(document.activeElement as (typeof buttons)[number]);
        const step = e.key === 'ArrowDown' ? 1 : -1;
        const next =
          current < 0 ? (step === 1 ? 0 : buttons.length - 1) : (current + step + buttons.length) % buttons.length;
        buttons[next].focus();
      } else {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    },
    { capture: true, signal },
  );
  return controller;
}
