import { hasTunnels } from '../tunnel/editing.ts';
import { allFloors } from '../floorplan/floors.ts';
import { furnitureNames } from '../placed-assets/name-history.ts';
import { normalizeRoomLabels } from '../floorplan/room-label.ts';
import { paletteJSON } from '../palette/palette.ts';
import type { MapDocument } from '../../models/map.ts';

const MAX_BYTES = 100 * 1024 * 1024;

/** 部屋名位置・駅・パレット参照を保存用に正規化する。@param doc 保存する文書 @returns JSON文字列 */
export function projectJSON(doc: MapDocument): string {
  if (hasTunnels(doc)) throw new Error('この試用版では隧道を保存できません。隧道を削除してから保存してください。');
  const facilities: MapDocument['facilities'] = []; for (const facility of doc.facilities) facilities.push(facility.floorplan ? { ...facility, floorplan: normalizeRoomLabels(facility.floorplan) } : facility);
  for(const facility of facilities)if(facility.floorplan)for(const floor of allFloors(facility.floorplan)){const stations:typeof floor.stations=[];for(const station of floor.stations)stations.push({...station,entrances:[]});floor.stations=stations;}
  const result = paletteJSON({ ...doc, facilities, objectNames: {...doc.objectNames,furniture:furnitureNames(doc)} });
  if (new Blob([result]).size > MAX_BYTES) throw new Error('保存データが100MBを超えています。');
  return result;
}
