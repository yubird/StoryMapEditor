import {roomGroupDocument} from './room-group.ts';
import {installConnection} from '../../src/features/floorplan/levels.ts';
import {point,rectangle} from '../../src/utils/grid.ts';
/** 部屋群と離れた階段・地下接続を持つ三階の文書を作る。@param ladderOnly 梯子だけで二階につなぐか @returns 検証文書 */
export function roomLevelCopyDocument(ladderOnly=false){
 const doc=roomGroupDocument(),root=doc.facilities[0].floorplan!;
 for(const value of rectangle({x:40,y:40},{x:51,y:43}))root.floors[value]='wood';
 if(ladderOnly){root.walls.push({id:'ladder-parent',kind:'wall',start:point(40,40,4),end:point(40,48,4)});installConnection(root,{id:'ladder',kind:'ladder',layoutVersion:2,stairKind:'steep',width:1,parentWallId:'ladder-parent',direction:'right',sourceLevel:1,target:2,origin:{x:10,y:10},previousFloors:{}});return doc;}
 installConnection(root,{id:'up',kind:'stairs',layoutVersion:2,stairKind:'steep',length:2,width:1,direction:'right',sourceLevel:1,target:2,origin:{x:10,y:10},previousFloors:{}});
 const upper=root.upperFloors![0];for(const value of rectangle({x:60,y:60},{x:73,y:63}))upper.floors[value]='wood';installConnection(root,{id:'third',kind:'stairs',layoutVersion:2,stairKind:'steep',length:2.5,width:1,direction:'right',sourceLevel:2,target:3,origin:{x:15,y:15},previousFloors:{}});
 for(const value of rectangle({x:56,y:40},{x:67,y:43}))root.floors[value]='wood';installConnection(root,{id:'down',kind:'stairs',layoutVersion:2,stairKind:'steep',length:2,width:1,direction:'right',sourceLevel:1,target:0,origin:{x:14,y:10},previousFloors:{}});return doc;
}
