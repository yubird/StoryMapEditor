import type { Floorplan } from './model.ts';
import type { CellKey } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';
import { pillarOccupancy } from './pillars.ts';
import { detectRoom } from './rooms.ts';

/** 旧柱実装で部屋から除外したセルだけを読み込み時に復元する。一時互換処理として独立させる。@param plan 読込済みの階 @returns なし */
export function restorePillarRoomRanges(plan: Floorplan): void {
  if (!plan.pillars?.length) return;
  const occupied = pillarOccupancy(plan);
  for (const room of plan.rooms) {
    const original = new Set(room.cells), restored = new Set<CellKey>(); let valid = true;
    for (const at of room.cells) {
      if (restored.has(at)) continue;
      const found = detectRoom(plan, cell(at), false); if (!found) { valid = false; break; }
      for (const value of found.cells) { if (!original.has(value) && !occupied.has(value)) valid = false; restored.add(value); }
      if (!valid) break;
    }
    if (valid && restored.size > original.size) room.cells = [...restored];
  }
}
