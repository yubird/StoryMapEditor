/**
 * @file 移動手段と標準の徒歩設定を定義し、速度の刻みと段階を検証する。
 * @see [移動手段の設定](../../../docs/specs/L4/ui.application-menu.md)
 */
export interface TravelMode {
  id: string;
  name: string;
  instant: boolean;
  railEligible?: boolean;
  speeds: number[];
}
export const walking: TravelMode = { id: 'walk', name: '徒歩', instant: false, speeds: [3, 4, 5] };
export const levels = ['低速', '標準', '高速'];

/** 比率を適用する前の登録速度上限（km/h）。 */
export const maximumSpeed = 10_000_000;

/**
 * 速度帯ごとの刻みを返す。
 * @param ticks 0.1 km/h単位の速度
 * @returns 同単位の刻み
 */
function speedStep(ticks: number): number {
  let step = 1;
  while (step < 100_000 && ticks >= step * 1000) {
    step *= 10;
  }
  return step;
}

/**
 * 直接入力と保存形式の速度制約を判定する。
 * @param value 時速
 * @returns 設定可能か
 */
export function isPresetSpeed(value: unknown): value is number {
  if (typeof value !== 'number' || value <= 0 || value > maximumSpeed) {
    return false;
  }
  const ticks = value * 10;
  return Number.isInteger(ticks) && ticks % speedStep(ticks) === 0;
}

/**
 * 境界から減らすときは下の速度帯の刻みを使う。
 * @param speed 現在の時速
 * @param direction 増減方向
 * @returns 隣の設定可能な時速
 */
export function adjacentSpeed(speed: number, direction: 1 | -1): number {
  const ticks = speed * 10;
  const step = speedStep(direction > 0 ? ticks : ticks - 1);
  return Math.min(maximumSpeed, Math.max(0.1, (ticks + direction * step) / 10));
}

/**
 * 上位の速度を置く余地を残した段階別の上限。
 * @param index 低速からの位置
 * @returns 最大時速
 */
export function speedLimit(index: number): number {
  return maximumSpeed - ((2 - index) * speedStep(maximumSpeed * 10)) / 10;
}

/**
 * 順序が崩れる隣の値だけに変更量を伝え、速度帯をまたぐときは変更方向の刻みに合わせる。
 * @param speeds 入力開始時の低速・標準・高速
 * @param index 変更する速度の位置
 * @param value 入力した速度（km/h）
 * @returns 上下限補正後の3段階。刻み違い・範囲外は未定義
 */
export function adjustSpeeds(speeds: readonly number[], index: number, value: number): number[] | undefined {
  if (!isPresetSpeed(value)) {
    return;
  }
  const next = [...speeds];
  next[index] = Math.min(speedLimit(index), Math.max((index + 1) / 10, value));
  const delta = next[index] * 10 - speeds[index] * 10;
  if (!delta) {
    return next;
  }
  const direction = delta > 0 ? 1 : -1;
  for (let i = index + direction; i >= 0 && i < next.length; i += direction) {
    const previous = next[i - direction];
    if ((next[i] - previous) * direction > 0) {
      break;
    }
    const ticks = speeds[i] * 10 + delta;
    const step = speedStep(ticks);
    const aligned = ((direction > 0 ? Math.ceil(ticks / step) : Math.floor(ticks / step)) * step) / 10;
    next[i] =
      direction > 0
        ? Math.min(speedLimit(i), Math.max(adjacentSpeed(previous, 1), aligned))
        : Math.max((i + 1) / 10, Math.min(adjacentSpeed(previous, -1), aligned));
  }
  return next;
}
