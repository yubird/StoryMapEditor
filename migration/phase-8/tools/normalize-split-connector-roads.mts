import {readFile,writeFile} from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
import {parseDocument} from '../../../src/features/persistence/files.ts';
import {cell,key,point,position} from '../../../src/utils/grid.ts';
import type {Cell,CellKey,MapDocument} from '../../../src/models/map.ts';

const work=new URL('../work/saidaiji/',import.meta.url),output=new URL('../output/saidaiji/',import.meta.url),reportFile=new URL('region-split-report.json',work);
const report=JSON.parse(await readFile(reportFile,'utf8')),paths=JSON.parse(await readFile(new URL('region-road-paths.json',work),'utf8'));
if(report.connectorRoadWidthsRestored)throw new Error('道路幅は補正済みです。');
/** 元行から統合版の縦位置を返す。@param y 元行境界 @returns m位置。 */
function globalY(y:number):number{return y<=33?24+y*8:y<54?288+(y-33)*532/21:820+(y-54)*8;}
/** 線分と点の距離を求める。@param p 点 @param a 始点 @param b 終点 @returns m距離。 */
function distance(p:Cell,a:Cell,b:Cell):number{const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p.x-a.x-dx*t,p.y-a.y-dy*t);}
for(const entry of report.maps){
  const file=new URL(`${entry.name}.storymap`,output),doc:MapDocument=JSON.parse(gunzipSync(await readFile(file)).toString()),projection=entry.localProjection;
  /** 旧接続帯に含まれるセルか判定する。@param y 地域セル縦 @returns 接続帯か。 */
  function inConnector(y:number):boolean{const gy=(y+.5)*2+projection.originalTopM;return gy>=288&&gy<820;}
  for(const[k,v]of Object.entries(doc.paint))if((v==='road'||v==='street')&&inConnector(cell(k as CellKey).y))delete doc.paint[k as CellKey];
  /** 元中心線を分割地図のm座標へ写す。@param p 元点 @returns 地域内m座標。 */
  function at(p:number[]):Cell{return{x:p[0]*8+projection.xOffsetM-projection.normalizedLeftM,y:globalY(p[1])-projection.originalTopM};}
  for(const path of paths as Array<{kind:'road'|'street';points:number[][]}>)for(let i=1;i<path.points.length;i++){
    const sa=path.points[i-1],sb=path.points[i];if(sa[0]<5||sb[0]<5||sa[0]>=77||sb[0]>=77||Math.min(sa[1],sb[1])>=54||Math.max(sa[1],sb[1])<33)continue;
    const a=at(sa),b=at(sb),width=path.kind==='road'?6:4;
    for(let y=Math.max(0,Math.floor((Math.min(a.y,b.y)-width/2)/2));y<Math.min(doc.rows*4,Math.ceil((Math.max(a.y,b.y)+width/2)/2));y++){
      if(!inConnector(y))continue;
      for(let x=Math.max(0,Math.floor((Math.min(a.x,b.x)-width/2)/2));x<Math.min(doc.cols*4,Math.ceil((Math.max(a.x,b.x)+width/2)/2));x++){
        const k=key(x,y);if(doc.paint[k]==='water')continue;if(distance({x:x*2+1,y:y*2+1},a,b)<=width/2+.01&&doc.paint[k]!=='road')doc.paint[k]=path.kind;
      }
    }
  }
  const roads:CellKey[]=[];for(const[k,v]of Object.entries(doc.paint))if(v==='road'||v==='street')roads.push(k as CellKey);
  for(const marker of doc.directions){const p=position(marker.position,4);let closest=roads[0],best=Infinity;for(const k of roads){const q=cell(k),d=Math.hypot(q.x+.5-p.x,q.y+.5-p.y);if(d<best){best=d;closest=k;}}const q=cell(closest);marker.position=point(q.x+.5,q.y+.5,4);}
  parseDocument(JSON.stringify(doc));await writeFile(file,gzipSync(JSON.stringify(doc)));
  entry.paintCells=Object.keys(doc.paint).length;entry.connectorRoadWidthM={road:6,street:4};
}
report.connectorRoadWidthsRestored=true;await writeFile(reportFile,JSON.stringify(report,null,2));
