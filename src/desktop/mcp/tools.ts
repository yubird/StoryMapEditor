// ローカルMCPの入力仕様。公開するスキーマを受理判定にも使う。
// 待受プロセスがポート競合を親へ返す終了コード。
export const PORT_IN_USE_EXIT = 98;

interface Field {
  description?:string;
  type: 'object' | 'string' | 'integer' | 'boolean' | 'number' | 'array';
  items?:Field; minItems?:number; maxItems?:number;
  properties?: Record<string, Field>; required?: string[]; additionalProperties?: boolean;
  enum?: string[]; minimum?: number; maximum?: number; exclusiveMinimum?: number; maxLength?: number;
}
const string: Field = {type:'string', maxLength:500};
const diagram: Field = {type:'object', properties:{workId:string, mode:{type:'string',enum:['world','region','floorplan']}, regionId:string, facilityId:string, floorNumber:{type:'integer'}}, required:['workId','mode'], additionalProperties:false};
const area: Field = {type:'object', properties:{x:{type:'number'}, y:{type:'number'}, width:{type:'number',exclusiveMinimum:0}, height:{type:'number',exclusiveMinimum:0}}, required:['x','y','width','height'], additionalProperties:false};
const paging: Record<string, Field> = {offset:{type:'integer',minimum:0}, limit:{type:'integer',minimum:1,maximum:100}};
const flag:Field={type:'boolean'};
const viewLayers={includeBuildings:flag,includeLights:flag,includeAdjacentWalls:flag};
const drawingLayers={...viewLayers,includeGrid:flag,includeComments:flag,includeRegionNames:flag,includeLandmarkNames:flag,
  includeDirectionNames:flag,includeLabelNames:flag,includeFacilityNames:flag,includeTunnelNames:flag,includeRoomNames:flag,
  includeObjectNames:flag,includeTracks:flag,includeRoutes:flag};
const coordinate:Field = {type:'number',minimum:0};
const point:Field = {type:'object',properties:{x:coordinate,y:coordinate},required:['x','y'],additionalProperties:false};
const stop:Field = {type:'object',properties:{x:coordinate,y:coordinate,facilityId:string,entrance:{type:'integer',minimum:1,maximum:4}},additionalProperties:false};
const worldStops:Field = {type:'array',items:{type:'object',properties:{x:coordinate,y:coordinate,regionId:string,landmarkId:string},additionalProperties:false},minItems:2,maxItems:12};
const stops:Field = {type:'array',items:stop,minItems:2,maxItems:12};
/** 定義と読み取り専用属性をまとめる。@param name 公開名 @param description 用途 @param properties 引数 @param required 必須キー @returns 公開するツール */
function tool(name:string, description:string, properties:Record<string,Field>, required:string[]) {
  const inputSchema:Field = {type:'object', properties, required, additionalProperties:false};
  return {name, description, inputSchema, annotations:{readOnlyHint:true, destructiveHint:false, idempotentHint:true, openWorldHint:false}};
}
const renderLifetime='renderIdは作品ごとに直近8件を保持し、各画像の生成から5分間有効。9件目で最古のIDを破棄。照会で延長せず、作品を閉じると失効。';
const lightSymbol='壁灯は壁面を境に床側だけに記号を描くため、壁際では一部だけ見える。';
const centerOnly='中心指定（diagramと場所id、またはworkIdとcommentId）専用。kind=whole、area、viewportでは省略。';
export const mcpTools = [
  tool('get_editor_context','現在の作品・図面・選択・表示範囲を取得。viewport.layersは建物・光源・参考壁の一時表示を含む取得時の状態。設定ルート選択はkind=routeとid。地域のトンネル選択はidとpart（start・end・whole）を返す。間取りの選択光源はverticalContextで、設置セルと同じ位置を上下階に照合できる。選択光源には設置時のプリセット名・設置面・高さ(cm)を含む。equivalentLedWatts は同程度の明るさを持つLEDランプの消費電力（W）を表す目安。場所の照会には viewport.diagram を使う。area は左上が0の基準セル座標。',{},[]),
  tool('get_floorplan_overview','間取りの敷地面積・外接矩形、登録建物、各建物の階別の登録部屋、各階の未所属部屋を取得する。現在の間取りなら引数省略可。別の施設では間取りのdiagramを指定。ceilingRuleに直上階の床を直下階の天井とする規則を含む。includeSiteShapeで敷地の実形状を基準セル単位の矩形列として返す。needsReviewは建物の登録範囲が要確認であることを示す。',{diagram,includeSiteShape:{type:'boolean'}},[]),
  tool('list_comments','作品のコメントを作者の並び順で一覧にする。workIdは現在地のwork.id。scenarioItemIdを指定すると配下も含める。',{workId:string,scenarioItemId:string,...paging},['workId']),
  tool('get_comment','コメント本文・補足・シナリオ・ジャンプ先の図面と位置を取得。画像には同じworkIdとcommentIdを使う。',{workId:string,commentId:string},['workId','commentId']),
  tool('get_map_legend','同じrenderIdのPNGに描いた全要素を網羅する凡例。'+renderLifetime+'nextOffsetがnullになるまでoffsetを指定して取得する。visibleは照会範囲での描画有無（重なりによる遮蔽は判定しない）。renderIdのみ・id指定は画像全体、pointは1画素、areaは指定矩形で判定。非表示の登録情報も返す。部屋のvisibleは部屋名か補足の描画有無。点が属する部屋はpointContext.roomで確認。光源のmarkerVisibleは設置セルに対する記号表示の有無で、指定画素に色が付く保証はない。'+lightSymbol+'設定ルートはkind=route。地域のトンネルはIDと描画部位parts（start・end・path・name・subtitle）を返す。間取りの床材・部屋・戸・窓・光源を調べられる。間取りのpointではpointContextに敷地内外・登録建物・登録部屋・床材と、同じ一点の全階のverticalContextを返す。point・areaは画像左上からの画素座標。point・area・idの併用不可。戸・窓は素材各段の光透過率・光拡散・風透過率を含む。先頭30件・最大100件。',{renderId:string,point,area,id:string,...paging},['renderId']),
  tool('render_map','PNGを1枚取得。同じrenderIdのget_map_legendで描いた全要素を確認できる。'+renderLifetime+'名称・線路・確定ルートは既定オン。viewportでは方眼・コメント記号もオン、建物・光源・隣接階の参考壁はviewport.layersを引き継ぐ（省略時はオフ）。他の範囲では補助表示はオフ。include各項目で今回だけ上書き可能。応答のlayersは適用条件、gridDivisionは方眼の分割数（0はなし）。設定ルートや地域のトンネルのIDも中心に指定可能。includeBuildings:true で間取りの敷地境界・対象階の登録建物の範囲と名称を重ねる。includeLights:true で地域・間取りの光源記号を重ねる。'+lightSymbol+'diagramとkind=whole、diagramとarea、取得済みviewport単独、diagramと場所id、またはworkIdとcommentIdで指定。zoomPercentとsizeは'+centerOnly+'中心指定のtargetClippedは対象の登録範囲が見切れたかを示す。trueなら同じ倍率でnextSizeへ広げられる（nullは最大範囲）。zoomPercentは範囲を変えずに画素密度を指定する。',{diagram,workId:string,kind:{type:'string',enum:['whole']},area,id:string,commentId:string,viewport:{type:'object',properties:{diagram,area,layers:{type:'object',properties:viewLayers,additionalProperties:false},pixelsPerCell:{type:'number',exclusiveMinimum:0}},required:['diagram','area','pixelsPerCell']},size:{type:'string',enum:['近傍','周辺','広域'],description:centerOnly+'既定は近傍。'},zoomPercent:{type:'number',exclusiveMinimum:0,maximum:300,description:centerOnly+'画素密度の倍率（%）。既定は100。'},...drawingLayers},[]),
  tool('get_world_route','表示中のワールドの最短距離の行程を取得。diagramのみで画面の行程を読む。stopsは出発・経由・到着順に2〜12件。各点はルート上の基準セル座標{x,y}、接続した{regionId}または{landmarkId}。sectionsに移動手段、速度比率、方向、通過した部分のpathと距離、travelReferenceに3段階の合計分数を返す。',{diagram,stops:worldStops,...paging},['diagram']),
  tool('get_region_route','開いている地域の最短距離の行程。diagram だけで画面の経路を読む。stops は出発・経由（最大10）・到着順、各点は0始まり基準セル座標 {x,y} または {facilityId,entrance?}（出入口番号は1始まり）。設定ルート・道路・坑口・地下の途中も座標指定可能。sectionsのkindはroad・portalAccess・tunnel・routeAccess・route。routeはrouteId、direction、実際のpath、distanceMeters、移動手段と速度比率、両端の頂点番号（途中はnull）。travelReferenceは3段階の合計分数、walkingReferenceは全行程を歩く場合の参考値。',{diagram,stops,...paging},['diagram']),
  tool('inspect_region_layers','地域の地形ブラシ・線路・設定ルート（routesのid・vertexIndices）と、坑口中心・内部経路の重なり（tunnelsのid・parts）を確認する。diagram と point（基準セル座標）または area（同座標の矩形）を指定。両方省略で表示中の経路、stops 指定で別案を行程順に照会。',{diagram,point,area,stops,...paging},['diagram']),
  tool('find_places','指定図面の場所を名前・補足の部分一致、IDの完全一致、種類で検索。ワールド・地域の設定ルートのkindはroute、地域のトンネルはtunnel。間取りのbuildingは施設全階の登録建物。省略で一覧。nextOffset で続き。',{diagram,query:string,kind:string,...paging},['diagram']),
  tool('get_place','指定図面の対象IDで場所の所属・位置・面積を取得。設定ルートはverticesに0始まりのindex、kind、point、roadConnected、connectedRouteIdsと地域・目印の接続IDを返す。地域のトンネルは両坑口start・end、順序付きcontrols、portalSizeを返す。間取りの部屋・光源のverticalContextは、同じ平面位置で直上階の床が直下階の天井になる関係を示す。部屋は各階で状態別の分割セル数・外接範囲・代表点、光源は設置セルの全階の床材・壁の囲み・天井の根拠。建物は全階の登録部屋、部屋は所属建物（未所属はnull）と光源件数を含む。details を true にすると各光源の位置・設置設定、接する壁と建具の各段の素材・光透過率・光拡散・風透過率、開閉の保存値を取得。各光源の equivalentLedWatts は同程度の明るさを持つLEDランプの消費電力（W）を表す目安。',{diagram,id:string,details:{type:'boolean'}},['diagram','id']),
  tool('list_nearby','指定図面内で対象ID周辺か矩形に掛かる場所を検索。設定ルートは折れ線、地域のトンネルは坑口または地下の折れ線で照合。diagram と id、diagram と area、または get_editor_context の viewport 単独で指定。間取りでは光源(light)・窓(window)・戸(door)・部屋(room)も検索可能。光源のregisteredRoomがnullなら登録部屋外。床の形状や材質はrender_mapとget_map_legendで確認できる。方向は図面の北基準、距離は中心間の直線距離。',{diagram,id:string,area,viewport:{type:'object',properties:{diagram,area},required:['diagram','area']},size:{type:'string',enum:['近傍','周辺','広域']},kind:string,...paging},[]),
];
/** 公開スキーマと値を照合する。@param value 未検証の値 @param field 受理条件 @returns 一致するか */
export function accepts(value:unknown, field:Field):boolean {
  switch (field.type) {
    case 'array': return Array.isArray(value) && value.length>=(field.minItems ?? 0) && value.length<=(field.maxItems ?? Infinity) && value.every(/** 要素ごとの仕様を照合する。@param item 入力要素 @returns 受理できるか */ item=>accepts(item,field.items!));
    case 'object': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
      for (const key of field.required ?? []) if (!Object.hasOwn(value,key)) return false;
      for (const [key,entry] of Object.entries(value)) {
        if (Object.hasOwn(field.properties ?? {},key)) { if (!accepts(entry,field.properties![key])) return false; }
        else if (field.additionalProperties === false) return false;
      }
      return true;
    }
    case 'string': return typeof value === 'string' && value.length <= (field.maxLength ?? Infinity) && (!field.enum || field.enum.includes(value));
    case 'boolean': return typeof value === 'boolean';
    default: return typeof value === 'number' && Number.isFinite(value) && (field.type !== 'integer' || Number.isSafeInteger(value)) && value >= (field.minimum ?? -Infinity) && value <= (field.maximum ?? Infinity) && value > (field.exclusiveMinimum ?? -Infinity);
  }
}
