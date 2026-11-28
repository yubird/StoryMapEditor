import { terrainPalette, railwayPalette, placementPalette } from '../../components/environment-tools.ts';
import { FLOOR_MATERIALS } from '../../features/floorplan/model.ts';

export const PLAN_PALETTE = `<div class="section"><h3 class="section-heading">操作</h3><button class="tool" data-plan-tool="select">選択・編集</button><button class="tool" data-plan-tool="erase">消しゴム</button><button class="tool" data-plan-tool="room">部屋を設定</button><button class="tool" data-plan-tool="cut">カット</button><button class="tool" data-action="measure">計測</button><button class="side-action" data-action="plan-connect">塀・壁を接続</button></div>
<div class="section"><h3 class="section-heading">敷地</h3><button class="tool" data-plan-tool="site">敷地を塗る</button></div>
<div class="section"><h3 class="section-heading">設置物</h3><button class="tool" data-plan-tool="furniture" draggable="true" id="plan-furniture-palette">家具</button><button class="tool" data-plan-tool="landscape" draggable="true" id="plan-landscape-palette">景観</button></div>
<div class="section"><h3 class="section-heading">床</h3>${Object.entries(FLOOR_MATERIALS).map(floorButton).join('')}</div>
<div class="section"><h3 class="section-heading">通行</h3><button class="tool" data-plan-tool="walkable">通行可能域を設定</button></div>
<div class="section"><h3 class="section-heading">建築</h3><button class="tool" data-plan-tool="wall">壁を描く</button><button class="tool" data-plan-tool="fence">塀を描く</button></div>
<div class="section"><h3 class="section-heading">階層</h3><button class="tool" data-plan-tool="level-stairs">階段を置く</button><button class="tool" data-plan-tool="ladder">梯子を置く</button><button class="tool" data-plan-tool="dig">掘る</button><button class="tool" data-plan-tool="fill">埋める</button></div>
<div class="section"><h3 class="section-heading">建具</h3><button class="tool" data-plan-tool="door">戸を置く</button><button class="tool" data-plan-tool="window">窓を置く</button></div>
<div class="section"><h3 class="section-heading">名称範囲</h3><button class="tool" data-plan-tool="name">四角形で範囲選択</button><button class="tool" data-plan-tool="name-brush">ブラシで範囲を追加</button><button class="side-action" data-action="plan-make-name">範囲に名称を設定</button><button class="side-action" data-action="plan-clear-range">範囲選択をクリア</button></div>
<div class="section"><h3 class="section-heading">段差</h3><button class="tool" data-plan-tool="stairs">段差を上塗り</button></div>${terrainPalette('plan-tool')}${railwayPalette('plan-tool')}${placementPalette('plan-tool', 'plan-')}`;
/** 床ブラシのボタンを作る。@param entry 床の種類と表示 @returns ボタンHTML */
function floorButton([kind, info]: [string, { name: string; color: string }]): string { return `<button class="tool" data-plan-tool="floor-${kind}"><span class="swatch" style="background:${info.color}"></span>${info.name}</button>`; }
