import type { WorldDocument } from './model.ts';

/** 保存未対応の空ワールドを表示し、閉じたら呼び出し元へ戻す。@param world 作成設定 @param onClose 閉じた後の処理 @returns なし */
export function showWorld(world: WorldDocument, onClose: () => void): void {
  const shell = document.querySelector<HTMLElement>('.shell')!, root = document.createElement('section');
  root.className = 'world-view'; root.innerHTML = `<header class="world-header"><strong class="world-name"></strong><button type="button" data-exit>ワールドを閉じる</button></header><div class="world-toolbar"><button type="button" data-zoom="out" aria-label="縮小">−</button><span class="world-zoom"></span><button type="button" data-zoom="in" aria-label="拡大">＋</button><button type="button" data-zoom="fit">全体表示</button></div><main class="world-main"><div class="world-stage"><div class="world-extent"><canvas aria-label="ワールド表示キャンバス"></canvas></div></div><aside class="world-info"><h3>ワールド</h3><p></p><p>北の向き：上 ↑</p><p>保存と編集は今後のステップで対応します。</p></aside></main>`;
  root.querySelector('.world-name')!.textContent = world.name;
  root.querySelector('.world-info p')!.textContent = `${world.cols}列 × ${world.rows}行\n${world.cellKilometers} km / 基準セル\n${world.cols * world.cellKilometers} km × ${world.rows * world.cellKilometers} km`;
  shell.style.display = 'none'; document.body.append(root);
  const stage = root.querySelector<HTMLElement>('.world-stage')!, extent = root.querySelector<HTMLElement>('.world-extent')!, canvas = root.querySelector<HTMLCanvasElement>('canvas')!, ctx = canvas.getContext('2d')!;
  let scale = 16;
  /** 表示範囲だけに空の方眼を描画する。@param なし @returns なし */
  function render(): void {
    const width = stage.clientWidth, height = stage.clientHeight, ratio = window.devicePixelRatio || 1;
    if (!width || !height) return;
    extent.style.width = `${Math.max(width, world.cols * scale + 48)}px`; extent.style.height = `${Math.max(height, world.rows * scale + 48)}px`;
    canvas.style.width = `${width}px`; canvas.style.height = `${height}px`; canvas.width = Math.ceil(width * ratio); canvas.height = Math.ceil(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.fillStyle = '#202328'; ctx.fillRect(0, 0, width, height);
    const x = 24 - stage.scrollLeft, y = 24 - stage.scrollTop;
    ctx.fillStyle = '#fffef9'; ctx.fillRect(x, y, world.cols * scale, world.rows * scale);
    if (scale >= 4) {
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, world.cols * scale, world.rows * scale); ctx.clip(); ctx.strokeStyle = '#d6d8d3'; ctx.lineWidth = 1; ctx.beginPath();
      for (let col = Math.max(0, Math.ceil(-x / scale)); col <= Math.min(world.cols, Math.ceil((width - x) / scale)); col++) { const px = Math.round(x + col * scale) + .5; ctx.moveTo(px, Math.max(0, y)); ctx.lineTo(px, Math.min(height, y + world.rows * scale)); }
      for (let row = Math.max(0, Math.ceil(-y / scale)); row <= Math.min(world.rows, Math.ceil((height - y) / scale)); row++) { const py = Math.round(y + row * scale) + .5; ctx.moveTo(Math.max(0, x), py); ctx.lineTo(Math.min(width, x + world.cols * scale), py); }
      ctx.stroke(); ctx.restore();
    }
    root.querySelector('.world-zoom')!.textContent = `${Math.round(scale / 16 * 100)}%`;
  }
  /** 表示倍率を変更する。@param event ボタン操作 @returns なし */
  function zoom(event: Event): void {
    const action = (event.currentTarget as HTMLButtonElement).dataset.zoom;
    if (action === 'fit') scale = Math.max(.05, Math.min(32, (stage.clientWidth - 48) / world.cols, (stage.clientHeight - 48) / world.rows));
    else scale = Math.max(.05, Math.min(32, scale * (action === 'in' ? 1.25 : .8)));
    render();
  }
  /** ワールドを破棄して元の画面へ戻る。@param なし @returns なし */
  function close(): void {
    if (!window.confirm('このワールドは保存できません。破棄して閉じますか？')) return;
    window.removeEventListener('resize', render); root.remove(); shell.style.display = ''; onClose();
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-zoom]')) button.addEventListener('click', zoom);
  root.querySelector('[data-exit]')!.addEventListener('click', close); stage.addEventListener('scroll', render); window.addEventListener('resize', render); render();
}
