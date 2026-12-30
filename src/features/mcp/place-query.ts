/**
 * @file 場所の識別情報・検索条件と取得範囲に応じて照会結果を組み立てる。
 * @see [場所の照会](../../../docs/specs/L6/mcp/mcp.get-place.md)
 */
import { pointVerticalContext, roomVerticalContext } from './vertical-context.ts';
import type { Cell } from '../../models/map.ts';
import { cell } from '../../utils/grid.ts';
import { CENTER_SIZES } from '../export/frame.ts';
import { roomStructure } from './room-structure.ts';
import { FIXTURE_REFERENCE_NOTE } from './fixtures.ts';
import type { Place, PlaceRequest } from './places.ts';
import { bearing } from './bearing.ts';
import { geometry, intersects } from './place-geometry.ts';

/**
 * 対象の識別と作品内表記を返す。
 * @param place 登録対象
 * @returns 場所の識別情報
 */
function identity(place: Place) {
  return {
    id: place.id,
    kind: place.kind,
    name: place.name,
    subtitle: place.subtitle,
    ...(place.sourcePresetName !== undefined && { sourcePresetName: place.sourcePresetName }),
  };
}
/**
 * ページと次の開始位置を返す。
 * @param items 結果
 * @param offset 開始位置
 * @param limit 件数
 * @returns 一覧
 */
function page<T>(items: T[], offset = 0, limit = 30) {
  const end = offset + limit;
  return { places: items.slice(offset, end), total: items.length, nextOffset: end < items.length ? end : null };
}
/**
 * 図面スナップショットを検索する。
 * @param request 対象と照会条件
 * @returns 詳細または候補一覧
 */
export function queryPlaces({ name, args, data }: PlaceRequest): Record<string, unknown> {
  const { places, division: n, cellMeters, north } = data;
  const { id, kind, offset, limit } = args;
  const subject =
    id &&
    places.find(
      /**
       * IDを照合する。
       * @param item 登録対象
       * @returns 一致するか
       */
      item => item.id === id,
    );
  if (id !== undefined && !subject) {
    throw new Error('この図面に対象が見つかりません。');
  }
  if (name === 'find_places') {
    const query = (args.query ?? '').normalize('NFKC').toLowerCase();
    const found = places.filter(
      /**
       * 種別と名前・補足で絞る。
       * @param item 場所
       * @returns 一致するか
       */
      item =>
        (!kind || item.kind === kind) &&
        (item.id === args.query ||
          [item.name, item.subtitle ?? '', item.sourcePresetName ?? ''].some(
            /**
             * 部分一致を調べる。
             * @param part 表記
             * @returns 一致するか
             */
            part => part.normalize('NFKC').toLowerCase().includes(query),
          )),
    );
    return page(found.map(identity), offset, limit);
  }
  const structure = subject && subject.kind === 'room' ? roomStructure(subject, data) : undefined;
  if (name === 'get_place' && subject) {
    const location =
      subject.kind === 'building' && !subject.cells?.length ? { center: null, bounds: null } : geometry(subject, n);
    const size = location.bounds;
    let verticalContext;
    if (data.levels && subject.cells?.length) {
      if (subject.kind === 'room') {
        verticalContext = roomVerticalContext(data.levels, subject.cells, n);
      }
      if (subject.kind === 'light') {
        verticalContext = pointVerticalContext(data.levels, cell(subject.cells[0]));
      }
    }
    return {
      ...identity(subject),
      ...location,
      verticalContext,
      widthMeters: size && size.width * cellMeters,
      heightMeters: size && size.height * cellMeters,
      areaSquareMeters:
        subject.rectTrim && size
          ? size.width * size.height * cellMeters ** 2
          : subject.cells
            ? subject.cells.length * (cellMeters / n) ** 2
            : null,
      ...subject.properties,
      ...(structure && {
        counts: structure.counts,
        adjacentRooms: structure.adjacentRooms,
        ...(args.details && {
          lights: structure.lights,
          walls: structure.walls,
          fixtures: structure.fixtures,
          fixtureReferenceNote: structure.fixtures.length ? FIXTURE_REFERENCE_NOTE : undefined,
        }),
      }),
    };
  }
  let area = args.viewport?.area ?? args.area;
  let center: Cell | undefined;
  if (subject) {
    if (subject.kind === 'building' && !subject.cells?.length) {
      throw new Error('この階に建物の登録範囲がありません。');
    }
    center = geometry(subject, n).center;
    const size = CENTER_SIZES[args.diagram!.mode][args.size ?? '近傍'];
    area = { x: center.x - size / 2, y: center.y - size / 2, width: size, height: size };
  }
  if (!area) {
    throw new Error('対象IDか矩形を指定してください。');
  }
  const found = [];
  for (const item of places) {
    if (item === subject || (kind && item.kind !== kind) || !intersects(item, n, area)) {
      continue;
    }
    const at = geometry(item, n).center;
    const distanceMeters = center ? Math.hypot(at.x - center.x, at.y - center.y) * cellMeters : null;
    found.push({
      ...identity(item),
      ...item.properties,
      center: at,
      distanceMeters,
      direction: center && bearing(at.x - center.x, at.y - center.y, north),
      ...(structure &&
        item.kind === 'room' && {
          sharesWall: structure.adjacentRooms.some(
            /**
             * 共有壁を確認する。
             * @param other 隣室
             * @returns 一致するか
             */
            other => other.id === item.id,
          ),
        }),
    });
  }
  if (center) {
    found.sort(
      /**
       * 近い順に並べる。
       * @param a 候補
       * @param b 候補
       * @returns 距離差
       */
      (a, b) => a.distanceMeters! - b.distanceMeters!,
    );
  }
  return { area, ...page(found, offset, limit) };
}
