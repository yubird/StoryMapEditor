/**
 * @file ローカルMCPのツール説明と受理判定に使う公開スキーマを定める。
 * @see [MCPツール一覧](../../../docs/specs/L6/mcp/README.md)
 */
// 待受プロセスがポート競合を親へ返す終了コード。
export const PORT_IN_USE_EXIT = 98;

interface Field {
  description?: string;
  type: 'object' | 'string' | 'integer' | 'boolean' | 'number' | 'array';
  items?: Field;
  minItems?: number;
  maxItems?: number;
  properties?: Record<string, Field>;
  required?: string[];
  oneOf?: { required: string[] }[];
  const?: boolean;
  additionalProperties?: boolean;
  enum?: string[];
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  maxLength?: number;
}
const string: Field = { type: 'string', maxLength: 500 };
const diagram: Field = {
  type: 'object',
  properties: {
    workId: string,
    mode: { type: 'string', enum: ['world', 'region', 'floorplan'] },
    regionId: string,
    facilityId: string,
    floorNumber: { type: 'integer' },
  },
  required: ['workId', 'mode'],
  additionalProperties: false,
};
const floorDiagram: Field = {
  ...diagram,
  properties: { ...diagram.properties, mode: { type: 'string', enum: ['floorplan'] } },
  required: ['workId', 'mode', 'regionId', 'facilityId', 'floorNumber'],
};
const area: Field = {
  type: 'object',
  properties: {
    x: { type: 'number' },
    y: { type: 'number' },
    width: { type: 'number', exclusiveMinimum: 0 },
    height: { type: 'number', exclusiveMinimum: 0 },
  },
  required: ['x', 'y', 'width', 'height'],
  additionalProperties: false,
};
const paging: Record<string, Field> = {
  offset: { type: 'integer', minimum: 0 },
  limit: { type: 'integer', minimum: 1, maximum: 100 },
};
const flag: Field = { type: 'boolean' };
const viewLayers = { includeBuildings: flag, includeLights: flag, includeAdjacentWalls: flag };
const drawingLayers = {
  ...viewLayers,
  includeGrid: flag,
  includeComments: flag,
  includeRegionNames: flag,
  includeLandmarkNames: flag,
  includeDirectionNames: flag,
  includeLabelNames: flag,
  includeFacilityNames: flag,
  includeTunnelNames: flag,
  includeRoomNames: flag,
  includeObjectNames: flag,
  includeTracks: flag,
  includeRoutes: flag,
};
const coordinate: Field = { type: 'number', minimum: 0 };
const point: Field = {
  type: 'object',
  properties: { x: coordinate, y: coordinate },
  required: ['x', 'y'],
  additionalProperties: false,
};
const stop: Field = {
  type: 'object',
  properties: {
    x: coordinate,
    y: coordinate,
    facilityId: string,
    routeId: { ...string, description: '通常ルートのID。vertexIndex と組にして他の地点項目とは併用しない。' },
    vertexIndex: {
      type: 'integer',
      minimum: 0,
      description: 'get_place で canUseAsWaypoint=true の頂点の index（0始まり）。',
    },
    stationId: string,
    entrance: { type: 'integer', minimum: 1, maximum: 4 },
  },
  additionalProperties: false,
};
const worldStops: Field = {
  type: 'array',
  items: {
    type: 'object',
    properties: { x: coordinate, y: coordinate, regionId: string, landmarkId: string },
    additionalProperties: false,
  },
  minItems: 2,
  maxItems: 32,
};
const regionSearch: Record<string, Field> = {
  preferredRoutes: {
    type: 'array',
    maxItems: 31,
    description:
      'stopsと一緒に指定。省略時は連続駅で停車と駅間の軌道利用が必須。配列を渡すと連続駅間や通常ルートの連続頂点間は徒歩も可。[]は優先なし。出発を0とする昇順の区間ごとに、automatic:trueかrouteIdの一方を指定。区間の重複は不可。隣り合う指定点間で優先候補を外れる案には地域の長辺の半分（時間優先はその標準徒歩分）を比較時だけ加算。利用を保証しない。',
    items: {
      type: 'object',
      properties: {
        fromStopIndex: { type: 'integer', minimum: 0, maximum: 30 },
        toStopIndex: { type: 'integer', minimum: 1, maximum: 31 },
        automatic: {
          type: 'boolean',
          const: true,
          description:
            '画面の「優先する」と同じ。隣り合う各駅に停車する路線、または各頂点を結ぶ徒歩以外の通常ルートから距離や時間で選ぶ。乗降前後に登録徒歩ルートでつながる頂点も可。',
        },
        routeId: {
          ...string,
          description:
            '特定の登録ルートを優先。指定区間の全駅に停車する路線、または全頂点を順に結ぶ徒歩以外の通常ルートのID。',
        },
      },
      required: ['fromStopIndex', 'toStopIndex'],
      oneOf: [{ required: ['automatic'] }, { required: ['routeId'] }],
      additionalProperties: false,
    },
  },
  priority: { type: 'string', enum: ['distance', 'time'] },
};
const stops: Field = { type: 'array', items: stop, minItems: 2, maxItems: 32 };
const routeState =
  'diagramのみで画面の行程を読む。入力・再編集中は2点以上でも未確定（selecting）、探索中はsearching、警告時はwarning。stopsを指定すると画面を変えずに一括探索する。';
const routeAdvice =
  '駅前の発着・道路経由は{facilityId:駅ID}。chooseRoadではroadChoicesの各stopIndexを候補のpointに置換。同一入口に複数候補がある場合は座標を使う。' +
  '駅名はfind_placesのkind=stationとqueryで検索し、得たidを経由地のstationIdに使う。路線を任せて軌道を優先する例はstops:[{"x":1,"y":2},{"stationId":"C駅のID"},{"stationId":"D駅のID"},{"stationId":"E駅のID"},{"x":3,"y":4}]、preferredRoutes:[{fromStopIndex:1,toStopIndex:3,automatic:true}]。各駅間で候補を選び、D駅での乗り換えも比較する。渡し船などは乗降地点の頂点か、そこに接続した徒歩ルートの道路側の頂点を2点指定して自動優先できる。' +
  '特定路線を優先するときだけautomaticの代わりにrouteIdを指定。[]は優先なし。いずれも連続駅間や連続頂点間は徒歩も可。利用は保証されないので、乗車を描写する前にridesとlegsのrouteIdsを確認する。';
const routeVertex =
  '地域の通常ルートはget_placeのverticesでcanUseAsWaypoint=trueの端点・共有頂点を選び、{routeId,vertexIndex}だけの組で指定する。routeIdには通常ルートのid、vertexIndexには現在のindex（0始まり）を使う。編集後は再取得する。利用ルートは固定されないため、実際の経路はsectionsで確認する。';
/**
 * 定義と読み取り専用属性をまとめる。
 * @param name 公開名
 * @param description 用途
 * @param properties 引数
 * @param required 必須キー
 * @returns 公開するツール
 */
function tool(name: string, description: string, properties: Record<string, Field>, required: string[]) {
  const inputSchema: Field = { type: 'object', properties, required, additionalProperties: false };
  return {
    name,
    description,
    inputSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  };
}
const renderLifetime =
  'renderIdは作品ごとに直近8件を保持し、各画像の生成から5分間有効。9件目で最古のIDを破棄。照会で延長せず、作品を閉じると失効。';
const lightSymbol = '壁灯は壁面を境に床側だけに記号を描くため、壁際では一部だけ見える。';
const pixel: Field = { type: 'integer', minimum: 0 };
const corner: Field = {
  type: 'object',
  properties: { x: pixel, y: pixel },
  required: ['x', 'y'],
  additionalProperties: false,
};
const rect: Field = {
  type: 'object',
  properties: { p1: corner, p2: corner },
  required: ['p1', 'p2'],
  additionalProperties: false,
};
const filterKinds =
  'selectionFilter.excludedは取得時の対象外の種類ID一覧（objectVisibility[].id）。selectionFilter.dimmedはこの図面モードと表示条件で薄く描く設定の種類ID一覧。画像内に存在するとは限らない。実際の描画対象はget_map_legendのentries・groupsで確認。';
const imageQuery =
  '元PNG左上からの画素でpoint（小数可）またはrect（整数のp1とp2は順不同、両端を含む）を指定。有効範囲は0 ≤ x < width、0 ≤ y < height。照会時点の図面を使い、queriedAtと作品のrevisionを返す。元画像以降の編集はchangedSinceRenderで確認し、変更時は画像を再取得。hiddenLayersは照会範囲に追加表示できる設定名。';
export const MAX_FIXTURE_IDS = 10;
const fixtureLookup = '戸・窓の詳細は同じdiagramと建具IDでget_fixtures、正面図はrender_fixtureで取得。';
const fixtureState = '窓のshuttersは雨戸の有無を示す。戸・窓・雨戸の開閉状態は返さない。';
export const mcpTools = [
  tool(
    'get_editor_context',
    '現在の作品・図面・選択・表示範囲を取得。pointingはviewport.diagram上で利用者が示した一時的な点の配列（未指定は空）。各点はlabel（A〜Z）と左上0起点の基準セル座標x・y。selectionとは独立し、render_mapの画像には含まれない。objectVisibilityは全モードの選択フィルター確定値。selectable=falseは薄く表示し選択対象外。overrideは画像の個別指定、scopeは本体(object)・文字のみ(names)・指定なし(none)。viewport.excludedObjectsは選択対象外の種類ID一覧（objectVisibility[].id）。施設などの個別IDとは異なる。viewport.layersは建物・光源・参考壁の一時表示を含む取得時の状態。地域の駅を単独選択するとselection.kind=station。軌道での経由にはidをstationId、道路側の出入り口にはfacilityIdとして使う。設定ルート選択はkind=routeとid。地域のトンネル選択はidとpart（start・end・whole）を返す。間取りの選択光源はverticalContextで、設置セルと同じ位置を上下階に照合できる。選択光源には設置時のプリセット名・設置面・高さ(cm)を含む。equivalentLedWatts は同程度の明るさを持つLEDランプの消費電力（W）を表す目安。場所の照会には viewport.diagram を使う。area は左上が0の基準セル座標。',
    {},
    [],
  ),
  tool(
    'get_floorplan_overview',
    '間取りの敷地面積・外接矩形、登録建物、各建物の階別の登録部屋、各階の未所属部屋を取得する。現在の間取りなら引数省略可。別の施設では間取りのdiagramを指定。ceilingRuleに直上階の床を直下階の天井とする規則を含む。includeSiteShapeで敷地の実形状を基準セル単位の矩形列として返す。needsReviewは建物の登録範囲が要確認であることを示す。',
    { diagram, includeSiteShape: { type: 'boolean' } },
    [],
  ),
  tool(
    'list_comments',
    '作品のコメントを作者の並び順で一覧にする。workIdは現在地のwork.id。scenarioItemIdを指定すると配下も含める。',
    { workId: string, scenarioItemId: string, ...paging },
    ['workId'],
  ),
  tool(
    'get_comment',
    'コメント本文・補足・シナリオ・ジャンプ先の図面と位置を取得。画像には同じworkIdとcommentIdを使う。',
    { workId: string, commentId: string },
    ['workId', 'commentId'],
  ),
  tool(
    'get_map_legend',
    'renderIdの表示条件に合う凡例。' +
      renderLifetime +
      imageQuery +
      'nextOffsetがnullになるまでoffsetを指定して取得する。visibleは照会範囲での描画有無（重なりによる遮蔽は判定しない）。renderIdのみ・id指定は画像全体、pointは小数点以下を切り捨てた1画素、areaとrectは同じ矩形判定。rectではp1とp2の画素中心間の直線距離straightLineDistanceMeters（m）も返す。非表示項目は一覧から除く。選択フィルター反映時は薄い要素も集計。' +
      filterKinds +
      '明細・集計のexcludedは取得時の選択対象外、dimmedは画像での薄い表示。反映中に両方省略なら通常の濃さで、フィルターにある種類は選択可能。selectionFilter自体の省略はフィルター未適用。centerPixelは登録位置や外接矩形の中心、pixelBoundsは外接矩形。中心や始終点（startPixel・endPixel）は画像外にもなり得る。segmentsの切断点は画像の境界にあり、x=widthやy=heightはpointに使えない。部屋のvisibleは部屋名か補足の描画有無。部屋名オンのとき、点が属する部屋はpointContext.roomで確認。光源のmarkerVisibleは設置セルに対する記号表示の有無で、指定画素に色が付く保証はない。' +
      lightSymbol +
      '通常ルートはkind=route。地域の駅はkind=station。駅のidをget_placeにdetails=trueで渡すと出入り口・停車路線・通過路線を確認できる。地域のトンネルはIDと描画部位parts（start・end・path・name・subtitle）を返す。間取りの床材・部屋・戸・窓・光源を調べられる。間取りのpointではpointContextに敷地内外・建物表示時の登録建物・部屋名表示時の登録部屋・床材と、同じ一点の全階のverticalContextを返す。point・rect・area・idの併用不可。戸・窓は概要とIDを返す。先頭30件・最大100件。' +
      fixtureLookup,
    { renderId: string, point, rect, area, id: string, ...paging },
    ['renderId'],
  ),
  tool(
    'render_map',
    'PNGを1枚取得。同じrenderIdのget_map_legendで描いた全要素を確認できる。' +
      renderLifetime +
      '名称・線路・確定ルートは既定オン。viewportでは方眼・コメント記号もオン、建物・光源・隣接階の参考壁はviewport.layersを引き継ぐ（省略時はオフ）。他の範囲では補助表示はオフ。初回のuseEditorVisibility:trueはget_editor_contextのviewportが必要（既定false、diagram・commentId指定では使用不可）。renderIdでは省略で継承、falseで解除、trueで取得時の選択フィルターを反映。初回が通常表示でもviewport.excludedObjectsを保持する画像なら再適用できる。' +
      filterKinds +
      '線路・設定ルート・コメントの明示指定は薄い表示より優先し、名称指定は文字だけに作用する。include各項目は編集画面を変えず、renderIdでの再描画にも継承される。useEditorVisibilityでは個別指定は解除されない。resetOverrides:trueで初回からの個別指定を一括解除し、同時に指定したinclude項目は優先する。応答のlayersは適用条件、gridDivisionは方眼の分割数（0はなし）。設定ルートや地域のトンネルのIDも中心に指定可能。includeBuildings:true で間取りの敷地境界・対象階の登録建物の範囲と名称を重ねる。includeLights:true で地域・間取りの光源記号を重ねる。' +
      lightSymbol +
      'diagramとkind=whole、diagramとarea、取得済みviewport単独、diagramと場所id、またはworkIdとcommentIdで指定。再描画はrenderIdを単独の参照元とし、point中心のズーム、rectの切り出し、または表示設定の変更が可能。rectとzoomは排他。rectの範囲は画像サイズに合わせて再描画するため倍率・画素座標が変わることがある。切り出し後は新しいrenderIdの凡例で座標を確認。targetClippedは指定対象の見切れ。width・heightは実寸、metersPerPixelは画素当たりのm。応答専用のzoomPercentは自動縮小を含む実効倍率（標準100%、小数第2位まで）。倍率の変更はzoomで指定。' +
      imageQuery,
    {
      diagram,
      workId: string,
      kind: { type: 'string', enum: ['whole'] },
      area,
      id: string,
      commentId: string,
      resetOverrides: {
        type: 'boolean',
        description:
          'renderIdでの再描画専用。trueで過去のinclude指定を初回の既定値（viewport.layersを含む）に戻す。範囲・倍率・フィルターの適用状態は維持。省略・falseは継承。',
      },
      useEditorVisibility: {
        type: 'boolean',
        description:
          '初回は取得済みviewportでのみtrue可。再描画は省略で継承、falseで解除、trueで保存された取得時の設定を反映。',
      },
      viewport: {
        type: 'object',
        properties: {
          diagram,
          area,
          excludedObjects: { type: 'array', items: string, maxItems: 100 },
          layers: { type: 'object', properties: viewLayers, additionalProperties: false },
          pixelsPerCell: { type: 'number', exclusiveMinimum: 0 },
        },
        required: ['diagram', 'area', 'pixelsPerCell'],
      },
      renderId: string,
      point,
      rect,
      imageSize: {
        type: 'string',
        enum: ['小', '中', '大', '特大'],
        description: '目標の一辺は512・768・1440・4096px。既定は中。',
      },
      zoom: {
        type: 'integer',
        minimum: -30,
        maximum: 30,
        description: '中心指定または再描画用。標準の10ポイント刻みで加減。0は標準に戻す。省略で引継ぎ。',
      },
      ...drawingLayers,
    },
    [],
  ),
  tool(
    'get_world_route',
    '表示中のワールドの最短距離の行程を取得。' +
      routeState +
      'stopsは出発・経由・到着順に2〜32件。各点はルート上の基準セル座標{x,y}、接続した{regionId}または{landmarkId}。sectionsに移動手段、速度比率、方向、通過した部分のpathと距離、travelReferenceに3段階の合計分数を返す。',
    { diagram, stops: worldStops, ...paging },
    ['diagram'],
  ),
  tool(
    'get_region_route',
    '開いている地域の行程。' +
      routeState +
      '出発・経由・到着の順に2〜32地点。priorityはstops指定時にdistance（既定）またはtime。座標は0始まりの基準セル{x,y}、施設の出入り口は{facilityId,entrance?}（1始まり）。' +
      routeVertex +
      routeAdvice +
      'preferredRoutes省略時、経由地専用の{stationId}は乗車・降車・継続乗車のいずれかで停車を必須とする。{stationId}を続けて指定すると駅間は軌道のみ（同駅での乗り換え可）。軌道で結べなければunreachable。省略時に徒歩を挟むには駅の間に道路の経由地を指定する。停車必須で停車路線のない駅はunreachable、reason=no_stopping_rail_route、stopIndex（出発が0）を返す。単独の{stationId}は常に停車必須。駅の全路線はget_placeで駅IDとdetails=trueを指定。行程要約のrides[].routeIdまたは乗車区間のsections[].ride.idをget_placeのidに指定すると、利用路線の全駅を確認できる。通常ルートの経由地は端点・共有頂点。出発・到着は線の途中も指定可能。preferredRoutes省略時は駅・通常ルートの経由地からは対応する手段、道路・坑口・地下の経由地の前後は徒歩を優先。省略時の補正は移動分を20%で比較し、停車・乗り換えは全分を加算。経由指定時は最短・最速を保証しない。表示値は補正前。要約だけならlimit:1。全ページに地点間のlegs（距離、累積距離、出発からの標準分数cumulativeMinutes、移動手段）、全行程のrides（連続乗車ごとの路線・乗降駅）、railDistanceMeters、roadWalkingMeters、stationWalkingMeters、stopMinutes、transferMinutes、rideCount（乗車回数）、transferCount（同駅構内の乗り換え）、reboardCount（降車後に駅外を経由した再乗車）を返す。道路種別と重なる軌道IDもsectionsにある。地点・範囲の確認はinspect_region_layers。sectionsのkindはroad・portalAccess・tunnel・routeAccess・route・rail（乗車）・stationWalk（構内徒歩）。railとstationWalkはwaitMinutesに停車・乗り換えの加算分を返す。routeはrouteId、direction、実際のpath、distanceMeters、移動手段と速度比率、両端の頂点番号（途中はnull）。travelReferenceは設定した停車・乗り換え加算込み、運行待ちや滞在は除外。walkingReferenceは総距離の徒歩換算で徒歩経路の探索結果とは異なる。',
    { diagram, stops, ...regionSearch, ...paging },
    ['diagram'],
  ),
  tool(
    'inspect_region_layers',
    '地域の地形ブラシ・線路・設定ルート（routesのid・vertexIndices）と、坑口中心・内部経路の重なり（tunnelsのid・parts）を確認する。diagram と point（基準セル座標）または area（同座標の矩形）を指定。両方省略で表示中の経路、stops 指定で別案を行程順に照会。経路の探索条件・全行程の要約・区間はget_region_routeと共通。' +
      routeVertex +
      routeAdvice,
    { diagram, point, area, stops, ...regionSearch, ...paging },
    ['diagram'],
  ),
  tool(
    'get_fixtures',
    `同じ階に配置された戸・窓のIDをidsに1〜${MAX_FIXTURE_IDS}件指定。上限を超える場合は分けて要求。指定順のfixturesに適用時のプリセット名、開口寸法、取っ手と正面図上の左右、上から順に各段の素材・説明・高さ・光透過率・光拡散・風透過率を返す。${fixtureState}画像はrender_fixture。`,
    { diagram: floorDiagram, ids: { type: 'array', items: string, minItems: 1, maxItems: MAX_FIXTURE_IDS } },
    ['diagram', 'ids'],
  ),
  tool(
    'render_fixture',
    '間取りの戸・窓1件を建具IDで指定し、代表正面図のPNGを1枚取得。開口全幅や実際の枚数を表す図ではない。renderIdは不要。素材の詳細はget_fixtures。',
    { diagram: floorDiagram, id: string },
    ['diagram', 'id'],
  ),
  tool(
    'find_places',
    '指定図面の場所を名前・補足の部分一致、IDの完全一致、種類で検索。ワールド・地域の通常ルートはkind=route。地域ではidをget_placeに渡すと指定可能な頂点が分かる。駅名はkind=stationとqueryで検索し、idをget_region_routeの経由駅のstationIdに使う。軌道ルートはkind=railRoute、トンネルはtunnel。駅や路線のIDはget_placeで照会。間取りのbuildingは施設全階の登録建物。戸・窓は適用時のプリセット名でも検索可能。省略で一覧。nextOffset で続き。' +
      fixtureLookup,
    { diagram, query: string, kind: string, ...paging },
    ['diagram'],
  ),
  tool(
    'get_place',
    '指定図面の対象IDで場所の所属・位置・面積を取得。地域の駅はdetails=trueでentrances（番号・位置・道路接続・通常ルートID）、stoppingRoutes（停車）・passingRoutes（通過）に路線ID・路線名・両端と前後の停車駅・移動手段・当駅の停車分を返す。路線のidは、駅の路線一覧、get_region_routeの要約（rides[].routeId）、乗車区間（sections[].ride.id）から取得できる。路線IDをidに指定するとrailRouteの全駅をstopsに走行順で返す。駅のstationIdもget_placeで照会できる。stopMinutesは通過時null、0分停車と始終着は0。通常ルートはverticesに0始まりのindex、kind、point、roadConnected、connectedRouteIdsと地域・目印の接続IDを返す。地域ではcanUseAsWaypoint=trueの頂点をget_region_routeとinspect_region_layersのstopsに{routeId:このルートのid,vertexIndex:頂点のindex}で指定できる。connectionsは共有先のrouteId・vertexIndex・kind。全体と隣接頂点間のsegmentsに距離と速度別所要時間travelReferenceを含む。各区間の所要時間は個別に分単位で切り上げるため、合計がルート全体と異なる場合がある。ルート全体の所要時間は区間を合算せず、最上位のtravelReferenceを使う。地域のトンネルは両坑口start・end、順序付きcontrols、portalSizeを返す。間取りの部屋・光源のverticalContextは、同じ平面位置で直上階の床が直下階の天井になる関係を示す。部屋は各階で状態別の分割セル数・外接範囲・代表点、光源は設置セルの全階の床材・壁の囲み・天井の根拠。建物は全階の登録部屋、部屋は所属建物（未所属はnull）と光源件数を含む。details を true にすると各光源の位置・設置設定、接する壁と建具の概要（ID・反映元プリセット名・開口寸法・素材名）を取得。' +
      fixtureState +
      '各光源の equivalentLedWatts は同程度の明るさを持つLEDランプの消費電力（W）を表す目安。' +
      fixtureLookup,
    { diagram, id: string, details: { type: 'boolean' } },
    ['diagram', 'id'],
  ),
  tool(
    'list_nearby',
    '指定図面内で対象ID周辺か矩形に掛かる場所を検索。通常ルートと地域の軌道ルート（railRoute）は折れ線、地域のトンネルは坑口または地下の折れ線で照合。diagram と id、diagram と area、または get_editor_context の viewport 単独で指定。間取りでは光源(light)・窓(window)・戸(door)・部屋(room)も検索可能。光源のregisteredRoomがnullなら登録部屋外。床の形状や材質はrender_mapとget_map_legendで確認できる。方向は図面の北基準、距離は中心間の直線距離。' +
      fixtureLookup,
    {
      diagram,
      id: string,
      area,
      viewport: { type: 'object', properties: { diagram, area }, required: ['diagram', 'area'] },
      size: { type: 'string', enum: ['近傍', '周辺', '広域'] },
      kind: string,
      ...paging,
    },
    [],
  ),
];
/**
 * 公開スキーマと値を照合する。
 * @param value 未検証の値
 * @param field 受理条件
 * @returns 一致するか
 */
export function accepts(value: unknown, field: Field): boolean {
  switch (field.type) {
    case 'array':
      return (
        Array.isArray(value) &&
        value.length >= (field.minItems ?? 0) &&
        value.length <= (field.maxItems ?? Infinity) &&
        value.every(
          /**
           * 要素ごとの仕様を照合する。
           * @param item 入力要素
           * @returns 受理できるか
           */
          item => accepts(item, field.items!),
        )
      );
    case 'object': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return false;
      }
      for (const key of field.required ?? []) {
        if (!Object.hasOwn(value, key)) {
          return false;
        }
      }
      if (field.oneOf) {
        let matches = 0;
        for (const option of field.oneOf) {
          if (
            option.required.every(
              /**
               * 公開スキーマの排他的な必須キーの組を照合する。
               * @param key 項目名
               * @returns 指定済みか
               */
              key => Object.hasOwn(value, key),
            )
          ) {
            matches++;
          }
        }
        if (matches !== 1) {
          return false;
        }
      }
      for (const [key, entry] of Object.entries(value)) {
        if (Object.hasOwn(field.properties ?? {}, key)) {
          if (!accepts(entry, field.properties![key])) {
            return false;
          }
        } else if (field.additionalProperties === false) {
          return false;
        }
      }
      return true;
    }
    case 'string':
      return (
        typeof value === 'string' &&
        value.length <= (field.maxLength ?? Infinity) &&
        (!field.enum || field.enum.includes(value))
      );
    case 'boolean':
      return typeof value === 'boolean' && (field.const === undefined || value === field.const);
    default:
      return (
        typeof value === 'number' &&
        Number.isFinite(value) &&
        (field.type !== 'integer' || Number.isSafeInteger(value)) &&
        value >= (field.minimum ?? -Infinity) &&
        value <= (field.maximum ?? Infinity) &&
        value > (field.exclusiveMinimum ?? -Infinity)
      );
  }
}
