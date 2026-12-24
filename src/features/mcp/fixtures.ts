import type { Cell } from '../../models/map.ts';
import { position } from '../../utils/grid.ts';
import { HANDLES, MATERIALS } from '../fixture-presets/model.ts';
import type { Floorplan, PlanFixture, PlanWall } from '../floorplan/model.ts';

export const FIXTURE_REFERENCE_NOTE =
  'widthMetersは開口全体の幅です。正面図は代表的な意匠です。例えば幅5mの開口に襖が複数枚入ることがあります。実際の枚数・各枚の幅・横分割・開閉方式は未記録です。' +
  '素材や意匠は作品のイメージに合わせて選ぶものです。正面図の色・模様・質感・形状などの細部は作中の設定と一致するとは限りません。既存の作品設定や本文を優先してください。' +
  '正面図と光・風の参考値は各素材の基準となる状態を示し、雨戸による遮蔽は含みません。雨戸は機構の有無だけを記録し、場面ごとの開閉状態は管理していません。' +
  'openingは本体がなく視線・光・風を遮らない素通しの開口です。外枠や雨戸機構は独立しています。';
const DETAIL_NOTE =
  FIXTURE_REFERENCE_NOTE +
  'sourcePresetNameは適用時点の名称（不明ならnull）、handleは取っ手の設定（設定なしはnull）です。previewSideは代表正面図上の左右で、実際の個数や開口全体・各枚での位置は確定できません。' +
  '素材は上段から順に記載。光透過率・風透過率は0〜1（1は100%）、光拡散はnone・low・highで表したアプリの参考値です。室内の照度・室温・風量は算出していません。';

/**
 * 親壁からの相対位置を図面上の基準セル座標へ変換する。
 * @param fixture 建具
 * @param wall 親壁
 * @param division 分割数
 * @returns 始点と終点
 */
export function fixtureSpan(fixture: PlanFixture, wall: PlanWall, division: number) {
  const origin = position(wall.start, division);
  /**
   * 建具上の一点を図面へ移す。
   * @param point 親壁からの相対位置
   * @returns 図面座標
   */
  function absolute(point: PlanFixture['start']): Cell {
    const offset = position(point, division);
    return { x: (origin.x + offset.x) / division, y: (origin.y + offset.y) / division };
  }
  return { start: absolute(fixture.start), end: absolute(fixture.end) };
}

/**
 * 戸・窓の配置位置、開口寸法と状態を返す。
 * @param fixture 建具
 * @param start 始点
 * @param end 終点
 * @returns 概要と詳細に共通の項目
 */
function fixtureInfo(fixture: PlanFixture, start: Cell, end: Cell) {
  const config = fixture.configuration;
  return {
    id: fixture.id,
    parentWallId: fixture.parentId,
    kind: fixture.kind,
    start,
    end,
    widthMeters: Math.hypot(end.x - start.x, end.y - start.y),
    sourcePresetName: fixture.sourcePresetName ?? null,
    sillHeightCm: config?.sillHeightCm ?? fixture.sillHeightCm,
    openingHeightCm: config?.openingHeightCm ?? fixture.openingHeightCm,
    treatment: config?.treatment,
    ...(fixture.kind === 'window' && { shutters: fixture.shutters }),
  };
}

/**
 * 部屋・凡例・周辺照会に上から順に素材名だけを添える。
 * @param fixture 建具
 * @param start 始点
 * @param end 終点
 * @param directions 部屋基準の方角
 * @returns 建具概要
 */
export function fixtureSummary(fixture: PlanFixture, start: Cell, end: Cell, directions?: string[]) {
  const config = fixture.configuration;
  const materials =
    config?.treatment === 'materials'
      ? config.segments.map(
          /**
           * 段の表示名を調べる。
           * @param segment 素材段
           * @returns 素材名
           */
          segment => MATERIALS[segment.materialId].name,
        )
      : config
        ? []
        : [fixture.material];
  return { ...fixtureInfo(fixture, start, end), materials, ...(directions && { directions }) };
}

/**
 * 指定階だけで建具と親壁を照合し、順序を維持する。
 * @param plan 対象階
 * @param ids 建具ID列
 * @returns 対象建具と両端の座標
 */
export function locateFixtures(plan: Floorplan, ids: string[]) {
  const fixtures = new Map(
    plan.fixtures.map(
      /**
       * 建具を索引化する。
       * @param item 建具
       * @returns IDと建具
       */
      item => [item.id, item],
    ),
  );
  const walls = new Map(
    plan.walls.map(
      /**
       * 親壁を索引化する。
       * @param wall 壁
       * @returns IDと壁
       */
      wall => [wall.id, wall],
    ),
  );
  return ids.map(
    /**
     * 指定IDと親壁を照合する。
     * @param id 建具ID
     * @returns 建具と座標
     */
    id => {
      const fixture = fixtures.get(id);
      if (!fixture) {
        throw new Error(`指定階に建具が見つかりません（${id}）。`);
      }
      const wall = walls.get(fixture.parentId);
      if (!wall) {
        throw new Error('建具の親壁が見つかりません。');
      }
      return { fixture, ...fixtureSpan(fixture, wall, plan.division) };
    },
  );
}

/**
 * 取っ手と素材の参考値を含む明細を返す。
 * @param fixture 建具
 * @param start 始点
 * @param end 終点
 * @returns 建具の全明細
 */
function describeFixture(fixture: PlanFixture, start: Cell, end: Cell) {
  const config = fixture.configuration;
  const handle = config?.handle;
  const segments =
    config?.treatment === 'materials'
      ? config.segments.map(
          /**
           * 各段に参考値を添える。
           * @param segment 素材段
           * @returns 段の明細
           */
          segment => {
            const material = MATERIALS[segment.materialId];
            return {
              ...segment,
              name: material.name,
              description: material.description,
              lightTransmission: material.light,
              lightDiffusion: material.diffusion,
              windTransmission: material.wind,
            };
          },
        )
      : [];
  return {
    ...fixtureInfo(fixture, start, end),
    segments,
    material: config ? undefined : fixture.material,
    handle: handle ? { id: handle.id, name: HANDLES[handle.id].name, previewSide: handle.side } : null,
  };
}

/**
 * 同じ階の建具を要求順にまとめ、共通の注記を一度だけ添える。
 * @param plan 対象階
 * @param ids 建具ID列
 * @returns 建具明細と注記
 */
export function getFixtures(plan: Floorplan, ids: string[]) {
  const fixtures = locateFixtures(plan, ids).map(
    /**
     * 設置済みの構成から明細を作る。
     * @param target 建具と端点
     * @returns 建具明細
     */
    ({ fixture, start, end }) => describeFixture(fixture, start, end),
  );
  return { fixtures, fixtureReferenceNote: DETAIL_NOTE };
}
