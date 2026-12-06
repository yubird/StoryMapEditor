// ローカルMCPの入力仕様。公開するスキーマを受理判定にも使う。
// 待受プロセスがポート競合を親へ返す終了コード。
export const PORT_IN_USE_EXIT = 98;

interface Field {
  type: 'object' | 'string' | 'integer' | 'boolean' | 'number' | 'array';
  items?:Field; minItems?:number; maxItems?:number;
  properties?: Record<string, Field>; required?: string[]; additionalProperties?: boolean;
  enum?: string[]; minimum?: number; maximum?: number; exclusiveMinimum?: number; maxLength?: number;
}
const string: Field = {type:'string', maxLength:500};
const diagram: Field = {type:'object', properties:{workId:string, mode:{type:'string',enum:['world','region','floorplan']}, regionId:string, facilityId:string, floorNumber:{type:'integer'}}, required:['workId','mode'], additionalProperties:false};
const area: Field = {type:'object', properties:{x:{type:'number'}, y:{type:'number'}, width:{type:'number',exclusiveMinimum:0}, height:{type:'number',exclusiveMinimum:0}}, required:['x','y','width','height'], additionalProperties:false};
const paging: Record<string, Field> = {offset:{type:'integer',minimum:0}, limit:{type:'integer',minimum:1,maximum:100}};
const coordinate:Field = {type:'number',minimum:0};
const point:Field = {type:'object',properties:{x:coordinate,y:coordinate},required:['x','y'],additionalProperties:false};
const stop:Field = {type:'object',properties:{x:coordinate,y:coordinate,facilityId:string,entrance:{type:'integer',minimum:1,maximum:4}},additionalProperties:false};
const stops:Field = {type:'array',items:stop,minItems:2,maxItems:12};
/** 定義と読み取り専用属性をまとめる。@param name 公開名 @param description 用途 @param properties 引数 @param required 必須キー @returns 公開するツール */
function tool(name:string, description:string, properties:Record<string,Field>, required:string[]) {
  const inputSchema:Field = {type:'object', properties, required, additionalProperties:false};
  return {name, description, inputSchema, annotations:{readOnlyHint:true, destructiveHint:false, idempotentHint:true, openWorldHint:false}};
}
export const mcpTools = [
  tool('get_editor_context','現在の作品・図面・選択・表示範囲を取得。場所の照会には viewport.diagram を使う。area は左上が0の基準セル座標。',{},[]),
  tool('list_comments','作品のコメントを作者の並び順で一覧にする。workIdは現在地のwork.id。scenarioItemIdを指定すると配下も含める。',{workId:string,scenarioItemId:string,...paging},['workId']),
  tool('get_comment','コメント本文・補足・シナリオ・ジャンプ先の図面と位置を取得。画像には同じworkIdとcommentIdを使う。',{workId:string,commentId:string},['workId','commentId']),
  tool('get_map_legend','同じPNGの描画時点の凡例。renderIdのみで全範囲、pointまたはareaで画像左上からの画素位置、idで描画範囲内の対象の明細。戸・窓は素材各段の光透過率・光拡散・風透過率を含む。先頭30件・最大100件。',{renderId:string,point,area,id:string,...paging},['renderId']),
  tool('render_map','PNGを1枚取得。diagramとkind=whole、diagramとarea、取得済みviewport単独、diagramと場所id、またはworkIdとcommentIdで指定。中心指定のtargetClippedは対象の登録範囲が見切れたかを示す。trueなら同じ倍率でnextSizeへ広げられる（nullは最大範囲）。zoomPercentは画素密度。',{diagram,workId:string,kind:{type:'string',enum:['whole']},area,id:string,commentId:string,viewport:{type:'object',properties:{diagram,area,pixelsPerCell:{type:'number',exclusiveMinimum:0}},required:['diagram','area','pixelsPerCell']},size:{type:'string',enum:['近傍','周辺','広域']},zoomPercent:{type:'number',exclusiveMinimum:0,maximum:300}},[]),
  tool('get_region_route','開いている地域の徒歩経路。diagram だけで画面の経路を読む。stops は出発・経由（最大10）・到着順、各点は0始まり基準セル座標 {x,y} または {facilityId,entrance?}（出入口番号は1始まり）。距離は道路上の行程。速さと所要時間はStoryMapEditorが一定速度を仮定した参考値。',{diagram,stops,...paging},['diagram']),
  tool('inspect_region_layers','地域の地形ブラシ名・道路と軌道の重なりを確認する。diagram と point（基準セル座標）または area（同座標の矩形）を指定。両方省略で表示中の経路、stops 指定で別案を行程順に照会。',{diagram,point,area,stops,...paging},['diagram']),
  tool('find_places','指定図面の場所を名前・補足の部分一致と種類で検索。省略で一覧。nextOffset で続き。',{diagram,query:string,kind:string,...paging},['diagram']),
  tool('get_place','指定図面の対象IDで場所の所属・位置・面積を取得。部屋は details を true にすると接する壁と建具の各段の素材・光透過率・光拡散・風透過率、開閉の保存値を取得。',{diagram,id:string,details:{type:'boolean'}},['diagram','id']),
  tool('list_nearby','指定図面内で対象ID周辺か矩形に掛かる場所を検索。diagram と id、diagram と area、または get_editor_context の viewport 単独で指定。方向は図面の北基準、距離は中心間の直線距離。',{diagram,id:string,area,viewport:{type:'object',properties:{diagram,area},required:['diagram','area']},size:{type:'string',enum:['近傍','周辺','広域']},kind:string,...paging},[]),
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
