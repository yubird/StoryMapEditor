import { placementPalette, railwayPalette, terrainPalette } from '../components/environment-tools.ts';
import { PLAN_PALETTE } from '../modes/floorplan/tool-palette.ts';
import { element } from '../utils/element.ts';

/** アプリの共通編集画面を取り付ける。@param なし @returns なし */
export function mountEditorShell(): void {
  element('#app').innerHTML = `
<div class="shell">
  <header class="header ui-surface ui-divider"><div class="header-actions" role="toolbar" aria-label="ファイル・編集操作"><div class="command-group" role="group" aria-label="ファイル操作"><button data-action="new">新規作成</button><button data-action="open">作品を開く</button><button data-action="open-readonly">作品を閲覧専用で開く</button><button data-action="reload" hidden>マップを再読み込み</button><button data-action="save">保存</button><button data-action="export">PNG出力</button></div><span class="toolbar-separator" aria-hidden="true"></span><div class="command-group" role="group" aria-label="編集操作"><button data-action="undo" id="undo">戻す</button><button data-action="redo" id="redo">やり直す</button></div></div><button id="browser-edit" data-action="edit-menu" hidden>編集</button></header>
  <div class="toolbar ui-surface ui-divider"><nav class="map-name breadcrumbs" id="map-name" aria-label="編集中の場所"></nav>
    <button data-action="zoom-out" aria-label="縮小">−</button><span id="zoom">100%</span><button data-action="zoom-fit">全体表示</button><button data-action="zoom-in" aria-label="拡大">＋</button></div>
  <main class="workspace">
    <aside class="sidebar ui-surface ui-divider"><div id="map-tools"><div class="section"><h3>操作</h3><button class="tool active" data-tool="select">選択・編集</button><button class="tool" data-tool="erase">消しゴム</button><button class="tool" data-tool="route">ルート探索</button><button class="tool" data-action="measure">計測</button></div>
      ${terrainPalette('tool')}
      <div class="section"><h3>段差</h3><button class="tool" data-tool="stairs">段差を上塗り</button></div>
      ${railwayPalette('tool')}${placementPalette('tool')}
      <div class="section"><h3>行き先</h3><button class="tool" data-tool="direction">行き先を置く・名称変更</button><p class="hint">分割セルの中心・辺中央・交差点へ設置。選択・編集で移動できます。</p></div>
      <div class="section"><h3>名称範囲</h3><button class="tool" data-tool="name">四角形で範囲選択</button><button class="tool" data-tool="name-brush">ブラシで範囲を追加</button><button class="side-action" data-action="make-name">範囲に名称を設定</button><button class="side-action" data-action="clear-range">範囲選択をクリア</button><p class="hint">四角形は選択後に右下アンカーで拡縮。ブラシはShiftで範囲を消去。既存範囲の編集は操作ごとに反映。Option＋クリックで同種の塗りを選択。</p></div>
      </div><div id="plan-tools" hidden>${PLAN_PALETTE}</div>
    </aside>
    <section class="map-area ui-canvas-background">
      <div class="floating-controls" id="brush-controls" hidden><strong id="active-tool-name"></strong>
        <div id="size-controls"><label for="brush-size">ブラシサイズ</label><input id="brush-size" class="brush-size" type="range" min="1" max="8" step="1" value="4" aria-describedby="brush-size-info">
        <div class="brush-size-guide" aria-hidden="true"></div><p class="hint" id="brush-size-info"></p></div>
        <label id="stairs-controls" hidden>ドラッグで四角形の範囲を指定<br>段差の向き<select id="stairs-direction"><option value="horizontal">横向き（縦線）</option><option value="vertical">縦向き（横線）</option></select></label>
        <fieldset id="erase-controls" hidden><legend>消去対象</legend><div id="erase-targets"></div></fieldset></div>
      <div class="empty-map ui-canvas-background" id="empty-map"><h2>ワールドを始める</h2><p>ワールドを新規作成するか、保存データを開いてください。</p><div class="empty-map-actions"><button class="primary" data-action="new">新規作成</button><button data-action="open">作品を開く</button><button data-action="open-readonly">作品を閲覧専用で開く</button></div></div><div class="stage" id="stage"><div class="extent" id="extent"><canvas id="map-canvas" aria-label="地域マップ編集キャンバス" tabindex="0"></canvas></div></div><div id="site-warnings" class="site-warnings"></div><div id="room-axis-message" class="room-axis-message" role="status" hidden>基準線をドラッグで選択して下さい</div><div id="resize-size" class="resize-size" role="status" hidden></div><div id="paste-guide-status" class="paste-guide-status" role="status" hidden></div>
    </section>
    <aside class="sidebar inspector ui-surface ui-divider" hidden><div class="section"><h3>マップ</h3><div class="info" id="map-info"></div>
      <label>北の向き<select id="north"><option value="top">上 ↑</option><option value="right">右 →</option><option value="bottom">下 ↓</option><option value="left">左 ←</option></select></label>
      </div>
      <div class="section"><h3>選択中</h3><div class="info" id="selection-info">選択なし</div><div id="selection-actions"></div></div>

      <div id="named-palette-panel" class="section"></div>
    </aside>
  </main>
  <footer class="status ui-surface ui-divider ui-text-muted"><span id="status">ワールドを新規作成できます</span><span id="coordinates">左上原点 · X → / Y ↓</span></footer>
</div><dialog id="loading-dialog" aria-labelledby="loading-message" aria-describedby="loading-detail" aria-busy="true"><div class="loading-content"><div class="loading-spinner" aria-hidden="true"></div><div><p id="loading-message" role="status">読み込んでいます…</p><p id="loading-detail" class="ui-text-muted">マップを開く準備をしています</p></div></div></dialog><div id="direction-tooltip" class="direction-tooltip" role="tooltip" hidden></div><div id="toast" class="toast" role="status" hidden></div><menu id="context" class="context" hidden></menu><input type="file" id="file" accept=".smepkg" hidden />`;
}
