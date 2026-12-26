import { fixturePreview } from '../fixture-presets/preview.ts';
import { FIXTURE_CEILING_HEIGHT_CM } from '../fixture-presets/model.ts';
import { fixtureCeilingAt, isFenceDoor } from '../floorplan/buildings.ts';
import type { Floorplan } from '../floorplan/model.ts';
import { FIXTURE_REFERENCE_NOTE, locateFixtures } from './fixtures.ts';

/**
 * 配置時の寸法で操作部品のない代表正面図を描く。
 * @param root 施設の1階
 * @param plan 対象階
 * @param id 建具ID
 * @param signal 取消通知
 * @returns 対象と寸法、正面図PNG
 */
export async function renderFixture(root: Floorplan, plan: Floorplan, id: string, signal: AbortSignal) {
  const [{ fixture, start, end }] = locateFixtures(plan, [id]);
  const config = fixture.configuration;
  if (!config) {
    throw new Error('正面図に必要な建具設定がありません。');
  }
  const { sillHeightCm, openingHeightCm } = config;
  const ceilingHeightCm = fixtureCeilingAt(root, plan, fixture);
  const fence = isFenceDoor(plan, fixture);
  const previewCeilingHeightCm = fence
    ? null
    : Math.max(ceilingHeightCm ?? FIXTURE_CEILING_HEIGHT_CM, sillHeightCm + openingHeightCm);
  const svg = fixturePreview(fixture.kind, config, {
    ceiling: previewCeilingHeightCm ?? FIXTURE_CEILING_HEIGHT_CM,
    fence,
  });
  const view = svg.viewBox.baseVal;
  const width = view.width * 3;
  const height = view.height * 3;
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  const image = new Image();
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await image.decode();
  signal.throwIfAborted();
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('建具の描画領域を作成できません。');
  }
  ctx.drawImage(image, 0, 0);
  const png = await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer();
  signal.throwIfAborted();
  return {
    id,
    kind: fixture.kind,
    sourcePresetName: fixture.sourcePresetName ?? null,
    width,
    height,
    png,
    widthMeters: Math.hypot(end.x - start.x, end.y - start.y),
    sillHeightCm,
    openingHeightCm,
    ceilingHeightCm,
    previewCeilingHeightCm,
    fixtureReferenceNote:
      FIXTURE_REFERENCE_NOTE +
      '取っ手は代表正面図上の位置です。' +
      (fence ? '塀の戸は上部開放です。左右の塀の高さは表示用の仮の値です。' : ''),
  };
}
