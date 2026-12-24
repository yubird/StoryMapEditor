/** 畳換算に使う代表寸法から求めた面積（㎡）。 */
const TATAMI_AREAS = { edo: 0.88 * 1.76, kyo: 0.955 * 1.91 } as const;

/**
 * 登録された部屋の面積と江戸間・京間の概算畳数を並べて表示する。
 * @param cells 部屋の分割セル数
 * @param division 基準セルの分割数
 * @returns ㎡と小数1桁に丸めた両基準の畳数
 */
export function formatRoomArea(cells: number, division: number): string {
  const area = cells / division ** 2;
  const edo = Math.round((area / TATAMI_AREAS.edo) * 10) / 10;
  const kyo = Math.round((area / TATAMI_AREAS.kyo) * 10) / 10;
  return `${area}㎡\n江戸間なら おおよそ${edo}畳\n京間なら おおよそ${kyo}畳`;
}
