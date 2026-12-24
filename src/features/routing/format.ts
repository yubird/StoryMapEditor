const hour = 60;
const day = 24 * hour;
const week = 7 * day;

/**
 * 合計済みの行程を所要時間に応じた精度で表示する。
 * @param minutes 休憩・宿泊・待機を除いた合計分数
 * @returns 0分または約を付けた所要時間
 */
export function formatRouteTime(minutes: number): string {
  if (minutes === 0) {
    return '0分';
  }
  const step = minutes < hour ? 1 : minutes < day ? 10 : minutes < week ? hour : day;
  const rounded = Math.round(minutes / step) * step;
  // 繰り上がり後の値で単位を選び直す。
  if (rounded < hour) {
    return `約${rounded}分`;
  }
  if (rounded < day) {
    const rest = rounded % hour;
    return `約${Math.floor(rounded / hour)}時間${rest ? rest + '分' : ''}`;
  }
  if (rounded < week) {
    const rest = (rounded % day) / hour;
    return `約${Math.floor(rounded / day)}日${rest ? 'と' + rest + '時間' : ''}`;
  }
  const rest = (rounded % week) / day;
  return `約${Math.floor(rounded / week)}週間${rest ? 'と' + rest + '日' : ''}`;
}

/**
 * 行程の実距離に合わせて表示単位を選ぶ。
 * @param meters 丸め前の実距離（m）
 * @returns 単位付きの距離
 */
export function formatRouteDistance(meters: number): string {
  if (meters < 1000) {
    return meters.toLocaleString('ja-JP') + 'm';
  }
  return (meters / 1000).toLocaleString('ja-JP', { maximumFractionDigits: 2 }) + 'km';
}
