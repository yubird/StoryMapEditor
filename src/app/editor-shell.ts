import '@awesome.me/webawesome/dist/components/breadcrumb/breadcrumb.js';
import '@awesome.me/webawesome/dist/components/breadcrumb-item/breadcrumb-item.js';
import { placementPalette, railwayPalette, terrainPalette } from '../components/environment-tools.ts';
import { PLAN_PALETTE } from '../modes/floorplan/tool-palette.ts';
import { element } from '../utils/element.ts';

/** アプリの共通編集画面を取り付ける。@param なし @returns なし */
export function mountEditorShell(): void {
  element('#app').innerHTML = `
<div class="shell">
  <header class="header ui-surface ui-divider"><div class="header-actions" role="toolbar" aria-label="ファイル・編集操作"><div class="command-group" role="group" aria-label="ファイル操作"><button data-action="new">新規作成</button><button data-action="open">作品を開く</button><button data-action="open-readonly">作品を閲覧専用で開く</button><button data-action="reload" hidden>マップを再読み込み</button><button data-action="save">保存</button><button data-action="export">PNG出力</button></div><span class="toolbar-separator" aria-hidden="true"></span><div class="command-group" role="group" aria-label="編集操作"><button data-action="undo" id="undo">戻す</button><button data-action="redo" id="redo">やり直す</button></div></div><wa-button appearance="filled-outlined" id="browser-edit" data-action="edit-menu" hidden>編集</wa-button></header>
  <div class="toolbar ui-surface ui-divider"><wa-breadcrumb class="map-name breadcrumbs" id="map-name" label="編集中の場所"></wa-breadcrumb>
    <wa-button appearance="filled-outlined" data-action="zoom-out" data-zoom-label="縮小">−</wa-button><wa-number-input class="zoom-value" id="zoom" inputmode="decimal" step="0.1" without-steppers value="100"><span slot="end" aria-hidden="true">%</span></wa-number-input><wa-button appearance="filled-outlined" data-action="zoom-in" data-zoom-label="拡大">＋</wa-button><wa-button appearance="filled-outlined" data-action="zoom-fit">全体表示</wa-button></div>
  <main class="workspace">
    <aside class="sidebar ui-surface ui-divider"><div id="map-tools"><div class="section"><h3 class="section-heading">操作</h3><button class="tool active" data-tool="select">選択・編集</button><button class="tool" data-tool="erase">消しゴム</button><button class="tool" data-tool="route">ルート探索</button><button class="tool" data-action="measure">計測</button></div>
      ${terrainPalette('tool')}
      <div class="section"><h3 class="section-heading">段差</h3><button class="tool" data-tool="stairs">段差を上塗り</button></div>
      ${railwayPalette('tool')}${placementPalette('tool')}
      <div class="section"><h3 class="section-heading">行き先</h3><button class="tool" data-tool="direction">行き先を置く・名称変更</button></div>
      <div class="section"><h3 class="section-heading">名称範囲</h3><button class="tool" data-tool="name">四角形で範囲選択</button><button class="tool" data-tool="name-brush">ブラシで範囲を追加</button><button class="side-action" data-action="make-name">範囲に名称を設定</button><button class="side-action" data-action="clear-range">範囲選択をクリア</button></div>
      </div><div id="plan-tools" hidden>${PLAN_PALETTE}</div>
    </aside>
    <section class="map-area ui-canvas-background">
      <div class="floating-controls" id="brush-controls" hidden><strong id="active-tool-name"></strong>
        <div id="size-controls"><label for="brush-size">ブラシサイズ</label><input id="brush-size" class="brush-size" type="range" min="1" max="8" step="1" value="4" aria-describedby="brush-size-info">
        <div class="brush-size-guide" aria-hidden="true"></div><p class="hint" id="brush-size-info"></p></div>
        <label id="stairs-controls" hidden>段差の向き<select id="stairs-direction"><option value="horizontal">横向き（縦線）</option><option value="vertical">縦向き（横線）</option></select></label>
        <fieldset id="erase-controls" hidden><legend>消去対象</legend><div id="erase-targets"></div></fieldset></div>
      <div class="empty-map ui-canvas-background" id="empty-map"><h2>ワールドを始める</h2><p>ワールドを新規作成するか、保存データを開いてください。</p><div class="empty-map-actions"><wa-button appearance="accent" variant="brand" data-action="new">新規作成</wa-button><wa-button appearance="filled-outlined" data-action="open">作品を開く</wa-button><wa-button appearance="filled-outlined" data-action="open-readonly">作品を閲覧専用で開く</wa-button></div></div><div class="stage" id="stage"><div class="extent" id="extent"><canvas id="map-canvas" aria-label="地域マップ編集キャンバス" tabindex="0"></canvas></div></div><div id="site-warnings" class="site-warnings"></div><div id="room-axis-message" class="room-axis-message" role="status" hidden>基準線を選択中</div><div id="resize-size" class="resize-size" role="status" hidden></div><div id="paste-guide-status" class="paste-guide-status" role="status" hidden></div>
    </section>
    <aside class="sidebar inspector ui-surface ui-divider" hidden><div class="section"><h3 class="section-heading">地域サイズ</h3><dl class="inspector-details" id="map-info"></dl></div><div class="section"><h3 class="section-heading">方位</h3>
      <label>北の向き<select id="north"><option value="top">上 ↑</option><option value="right">右 →</option><option value="bottom">下 ↓</option><option value="left">左 ←</option></select></label>
      </div>
      <div class="section"><h3 class="section-heading" id="selection-heading">選択中</h3><dl class="inspector-details">
        <div><dt>ツール</dt><dd id="selection-tool"></dd></div>
        <div><dt>オブジェクト</dt><dd class="info" id="selection-info">選択されていません</dd></div>
        <div hidden><dt>詳細</dt><dd id="selection-details" data-selection-details></dd></div>
        <div hidden><dt>距離</dt><dd id="selection-distance"></dd></div>
      </dl><div class="inspector-selection-controls" id="selection-controls"></div></div>

      <div class="section inspector-edit"><h3 class="section-heading">編集</h3><div class="inspector-actions" id="selection-actions"></div><div class="inspector-actions" id="named-palette-panel"></div></div>
    </aside>
  </main>
  <footer class="status ui-surface ui-divider ui-text-muted"><span id="status">ワールドを新規作成できます</span><span class="region-modified" hidden>未保存</span><span id="coordinates">左上原点 · X → / Y ↓</span></footer>
</div><dialog id="loading-dialog" aria-labelledby="loading-message" aria-describedby="loading-detail" aria-busy="true"><div class="loading-content"><div class="loading-spinner" aria-hidden="true"></div><div><p id="loading-message" role="status">読み込んでいます…</p><p id="loading-detail" class="ui-text-muted">マップを開く準備をしています</p></div></div></dialog><div id="direction-tooltip" class="direction-tooltip" role="tooltip" hidden></div><div id="toast" class="toast" role="status" hidden></div><menu id="context" class="context" hidden></menu><input type="file" id="file" accept=".smepkg" hidden />`;
}
