import { supportsDraftImages } from '../persistence/package-format.ts';
import type { Facility, FacilityEntrance } from '../../models/map.ts';
import type { Floorplan } from '../floorplan/model.ts';
import { allFloors, floorNumber } from '../floorplan/floors.ts';
import { entranceOnBoundary } from '../placed-assets/entrances.ts';
import { objectPlacementIssue, objectsOverlap } from '../placed-assets/objects.ts';
import { PackageZip, createPackageZip } from '../persistence/package-zip.ts';
import { savedFurnitureNames } from '../persistence/package-schema.ts';
import { floorDrawings } from '../persistence/work-tiles.ts';
import type { WorkPackage } from '../persistence/work-package.ts';
import type { LineRoute } from '../routing/network.ts';
import {
  invalidDraftFields,
  type DraftImages,
  type DraftField,
  type DraftIssue,
  type DraftTarget,
} from '../draft-images/model.ts';

type Target =
  | { kind: 'route'; id: string }
  | { kind: 'entrance'; id: string; index: number; entry: FacilityEntrance }
  | { kind: 'object'; id: string; plan: string; floor: number };
type RegionRepair = Target & { region: string; subject: string; detail: string };
type DraftRepair = { kind: 'draft'; id: string; fields: DraftField[]; subject: string; detail: string };
export type Repair = RegionRepair | DraftRepair;

const adjustments = {
  rotation: { value: 0, action: '回転角を0°に戻します。' },
  opacity: { value: 30, action: '不透明度を30%に戻します。' },
  scale: { value: 1, action: '拡大率を1倍に戻します。' },
  visible: { value: false, action: '表示をオフにします。' },
};
const reasons: Record<DraftField, string> = {
  imageId: '画像IDが作品の画像一覧にありません。',
  position: '位置の座標が不正です。',
  baseWidth: '初期幅が不正です。',
  rotation: '回転角が0〜359°の整数ではありません。',
  opacity: '不透明度が20〜70%の5%刻みではありません。',
  scale: '拡大率が0倍を超え10倍以下の範囲に収まらないか、表示幅が不正です。',
  visible: '表示設定が不正です。',
};

/**
 * 図面種別を含む識別子で再検証時も同じ割り当てを追跡する。
 * @param diagram 図面
 * @returns 識別子
 */
function diagramId(diagram: DraftTarget): string {
  return diagram.target + '/' + (diagram.targetId ?? '');
}

/**
 * 復元に必要な情報が失われているか調べる。
 * @param fields 不正な項目
 * @returns 解除が必要か
 */
function needsRemoval(fields: DraftField[]): boolean {
  return fields.includes('imageId') || fields.includes('position') || fields.includes('baseWidth');
}

/**
 * 図面ごとに原因と適用する処置をまとめる。
 * @param issue 検出した問題
 * @param location 対象図面の名前
 * @returns 選択候補
 */
export function draftRepair(issue: DraftIssue, location: string): DraftRepair {
  const { diagram, fields } = issue;
  const subject = location + ' / 下書き画像';
  let detail = '';
  for (const field of fields) {
    detail += reasons[field];
  }
  if (needsRemoval(fields)) {
    detail += 'この図面の割り当てを解除します。';
  } else {
    for (const field of fields) {
      if (field in adjustments) {
        detail += adjustments[field as keyof typeof adjustments].action;
      }
    }
  }
  return { kind: 'draft', id: diagramId(diagram), fields, subject, detail };
}

/**
 * 原本で対象と不正項目を再照合し、選択された配置だけを修復する。
 * @param data 作品内の下書き
 * @param selected 図面ごとの選択
 * @returns なし
 */
function repairDrafts(data: DraftImages, selected: Map<string, DraftRepair>): void {
  const ids = new Set(
    data.images.map(
      /**
       * 登録を照合する。
       * @param image 画像
       * @returns UUID
       */
      image => image.id,
    ),
  );
  const found = new Set<string>();
  data.placements = data.placements.filter(
    /**
     * 復元困難な配置のみ除く。
     * @param placement 原本の配置
     * @returns 維持するか
     */
    placement => {
      const id = diagramId(placement);
      const item = selected.get(id);
      if (!item) {
        return true;
      }
      const fields = invalidDraftFields(placement, ids);
      if (found.has(id) || !fields.length || fields.join() !== item.fields.join()) {
        throw new Error('下書き画像の修復対象が一致しません。');
      }
      found.add(id);
      if (needsRemoval(fields)) {
        return false;
      }
      for (const field of fields) {
        if (field in adjustments) {
          Object.assign(placement, { [field]: adjustments[field as keyof typeof adjustments].value });
        }
      }
      return true;
    },
  );
  if (found.size !== selected.size) {
    throw new Error('下書き画像の修復対象がありません。');
  }
}

/**
 * 読み込めなかった地域から一意に特定できる経路・出入り口を探す。
 * @param work 診断元
 * @param region 地域ID
 * @returns 削除候補
 */
export async function regionRepairs(work: WorkPackage, region: string): Promise<Repair[]> {
  const raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await work.regionBytes(region)));
  const { facilities, routes }: { facilities: Facility[]; routes: LineRoute[] } = raw.drawingData;
  const name = raw.mapInfo.name;
  if (typeof name !== 'string' || raw.mapInfo.division !== 4 || !Array.isArray(facilities) || !Array.isArray(routes)) {
    return [];
  }
  const result: Repair[] = [];
  const seen = new Set<string>();
  const modes = new Set<string>();
  for (const mode of work.travelModes) {
    modes.add(mode.id);
  }
  for (const [index, route] of routes.entries()) {
    if (!route.id || seen.has(route.id)) {
      return [];
    }
    seen.add(route.id);
    if (typeof route.travelModeId !== 'string' || !route.travelModeId || modes.has(route.travelModeId)) {
      continue;
    }
    const first = route.points[0];
    result.push({
      kind: 'route',
      id: route.id,
      region,
      subject: name + ' / ルート ' + (index + 1) + '（始点 ' + first.x + ', ' + first.y + '）',
      detail: '移動手段が見つかりません。経路全体を削除します。',
    });
  }
  for (const facility of facilities) {
    if (!facility.id || seen.has(facility.id)) {
      return [];
    }
    seen.add(facility.id);
    for (const [index, entry] of facility.entrances.entries()) {
      if (
        entry.automatic !== false ||
        !Number.isFinite(entry.x) ||
        !Number.isFinite(entry.y) ||
        !['top', 'bottom', 'left', 'right'].includes(entry.side) ||
        entranceOnBoundary(facility, 4, entry)
      ) {
        continue;
      }
      result.push({
        kind: 'entrance',
        id: facility.id,
        region,
        index,
        entry,
        subject: name + ' / ' + facility.name + ' / 出入り口 ' + (index + 1) + '（' + entry.x + ', ' + entry.y + '）',
        detail: '施設の境界上にありません。この出入り口を削除します。',
      });
    }
  }
  return result;
}

/**
 * 診断用に復元した各階を調べる。建物の登録要素は連鎖変更を避けるため除外する。
 * @param root 診断専用の間取り
 * @param region 地域ID
 * @param plan 間取りID
 * @param location 地域・施設名
 * @returns 配置違反の候補
 */
export function placementRepairs(root: Floorplan, region: string, plan: string, location: string): Repair[] {
  const result: Repair[] = [];
  for (const level of allFloors(root)) {
    const floor = floorNumber(level);
    const registered = new Set<string>();
    for (const building of root.buildings ?? []) {
      for (const id of building.selection.levels[floor]?.objects ?? []) {
        registered.add(id);
      }
    }
    for (const [index, item] of level.objects.entries()) {
      const issue = objectPlacementIssue(level, item);
      if (!issue || registered.has(item.id)) {
        continue;
      }
      const type = item.kind === 'furniture' ? '家具' : '景観';
      const subject =
        location +
        ' / ' +
        level.level +
        ' / ' +
        type +
        '「' +
        item.name +
        '」 #' +
        (index + 1) +
        '（' +
        item.origin.X +
        ', ' +
        item.origin.Y +
        '）';
      let detail = issue.message;
      if (issue.code === 'overlap') {
        const others: string[] = [];
        for (const [n, other] of level.objects.entries()) {
          if (other.id !== item.id && objectsOverlap(item, other, level.division)) {
            others.push(other.name + ' #' + (n + 1));
          }
        }
        if (others.length) {
          detail = others.join('、') + ' と重なっています。';
        }
      }
      result.push({
        kind: 'object',
        id: item.id,
        region,
        plan,
        floor,
        subject,
        detail: detail + ' この' + type + 'を削除します。',
      });
    }
  }
  return result;
}

/**
 * 一意の対象だけを配列から除去する。
 * @param items 元の配列
 * @param id 選択されたID
 * @returns なし
 */
function removeById(items: { id: string }[], id: string): void {
  let index = -1;
  for (const [n, item] of items.entries()) {
    if (item.id === id) {
      if (index >= 0) {
        throw new Error('対象IDが重複しています。');
      }
      index = n;
    }
  }
  if (index < 0) {
    throw new Error('修復対象がありません。');
  }
  items.splice(index, 1);
}

/**
 * 原本のコピーに選択分だけ適用する。結果は必ず全件再検証してから承認を求める。
 * @param input 元の作品
 * @param selected 選択された処置
 * @returns 同じ形式の再検証用候補
 */
export async function repairCopy(input: Blob, selected: Repair[]): Promise<Blob> {
  if (!selected.length) {
    throw new Error('修復対象が未選択です。');
  }
  const zip = await PackageZip.open(input);
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const path of zip.names()) {
    files.set(path, await zip.readForSave(path));
  }
  const manifest = JSON.parse(decoder.decode(await zip.read('manifest.json')));
  const world = JSON.parse(decoder.decode(await zip.read('world.json')));
  const groups = new Map<string, RegionRepair[]>();
  const drafts = new Map<string, DraftRepair>();
  for (const item of selected) {
    if (item.kind === 'draft') {
      drafts.set(item.id, item);
      continue;
    }
    const path =
      'regions/' + item.region + '/' + (item.kind === 'object' ? 'floorplans/' + item.plan : 'region') + '.json';
    const group = groups.get(path) ?? [];
    group.push(item);
    groups.set(path, group);
  }
  let updateNames = false;
  for (const [path, group] of groups) {
    const data = JSON.parse(decoder.decode(await zip.read(path)));
    // 同一施設の配列位置は元の末尾側から処理する。
    group.sort(
      /**
       * 出入り口の降順に並べる。
       * @param a 左
       * @param b 右
       * @returns 順序
       */
      (a, b) => (b.kind === 'entrance' ? b.index : -1) - (a.kind === 'entrance' ? a.index : -1),
    );
    for (const item of group) {
      if (item.kind === 'route') {
        removeById(data.drawingData.routes, item.id);
      } else if (item.kind === 'entrance') {
        const matches = (data.drawingData.facilities as Facility[]).filter(
          /**
           * 親施設を照合する。
           * @param f 施設
           * @returns 対象か
           */
          f => f.id === item.id,
        );
        const entry = matches[0]?.entrances[item.index];
        if (
          matches.length !== 1 ||
          !entry ||
          entry.automatic !== false ||
          item.entry.x !== entry.x ||
          item.entry.y !== entry.y ||
          item.entry.side !== entry.side ||
          entranceOnBoundary(matches[0], data.mapInfo.division, entry)
        ) {
          throw new Error('出入り口を特定できません。');
        }
        matches[0].entrances.splice(item.index, 1);
      } else {
        const level = floorDrawings(data).get(item.floor);
        if (!level || data.id !== item.plan) {
          throw new Error('対象の間取りを特定できません。');
        }
        removeById(level.objects as { id: string }[], item.id);
        updateNames = true;
      }
    }
    if (data.floorplan) {
      world.indexes.furnitureNames[data.id] = savedFurnitureNames(data.floorplan);
    }
    files.set(path, encoder.encode(JSON.stringify(data)));
  }
  if (drafts.size) {
    const format = manifest.fileInfo.format;
    if (!supportsDraftImages(format) || !world.draftImages) {
      throw new Error('下書き画像の修復対象がありません。');
    }
    repairDrafts(world.draftImages, drafts);
  }
  if (updateNames || drafts.size) {
    files.set('world.json', encoder.encode(JSON.stringify(world)));
  }
  manifest.fileInfo.savedTimestamp = new Date().toISOString();
  files.set('manifest.json', encoder.encode(JSON.stringify(manifest)));
  return createPackageZip(files, true, true);
}
