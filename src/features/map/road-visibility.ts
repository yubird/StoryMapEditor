import type { Cell, CellKey } from '../../models/map.ts';
import { cell, key } from '../../utils/grid.ts';

export interface RoadCell extends Cell {
  index: number;
  at: CellKey;
  group: number;
  /** costが属する経由区間。別区間の探索では無効。 */
  leg: number;
  cost: number;
  /** 乗り直しを制限する直前の降車駅。 */
  exited?: string;
}

/** 探索ごとの道路索引。密な地域は配列で引き、広く疎な地域では道路だけを保持する。 */
export class RoadGrid {
  readonly roads: Set<CellKey>;
  readonly cells = new Map<CellKey, RoadCell>();
  private readonly grid?: (RoadCell | undefined)[];
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  private readonly width: number;

  /**
   * 道路を索引化し、辺でつながる成分に番号を付ける。
   * @param roads 道路セル
   * @returns 道路索引
   */
  constructor(roads: Set<CellKey>) {
    this.roads = roads;
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (const at of roads) {
      const { x, y } = cell(at);
      this.cells.set(at, { x, y, at, index: this.cells.size, group: 0, leg: 0, cost: Infinity });
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    this.left = left;
    this.top = top;
    this.right = right;
    this.bottom = bottom;
    this.width = right - left + 1;
    const area = this.width * (bottom - top + 1);
    // 外接範囲の空きが多いときは配列を省き、密な場合も参照を400万個までに抑える。
    if (roads.size && area <= Math.min(4_000_000, roads.size * 32)) {
      this.grid = new Array(area);
      for (const p of this.cells.values()) {
        this.grid[(p.y - top) * this.width + p.x - left] = p;
      }
    }
    let group = 0;
    const queue: RoadCell[] = [];
    /**
     * 未訪問の道路を現在の成分に加える。
     * @param p 隣のセル
     * @returns なし
     */
    function add(p: RoadCell | undefined): void {
      if (p && !p.group) {
        p.group = group;
        queue.push(p);
      }
    }
    for (const first of this.cells.values()) {
      if (first.group) {
        continue;
      }
      group++;
      queue.length = 0;
      add(first);
      for (let i = 0; i < queue.length; i++) {
        const { x, y } = queue[i];
        add(this.get(x - 1, y));
        add(this.get(x + 1, y));
        add(this.get(x, y - 1));
        add(this.get(x, y + 1));
      }
    }
  }

  /**
   * 地域の再探索では全道路の座標と順序が一致したときだけ索引を使い、前回の費用を破棄する。
   * @param coordinates 新しい探索の道路座標を横・縦の順に並べた列
   * @returns 索引が再利用できるか
   */
  reuse(coordinates: Uint16Array): boolean {
    if (coordinates.length !== this.cells.size * 2) {
      return false;
    }
    for (const p of this.cells.values()) {
      if (coordinates[p.index * 2] !== p.x || coordinates[p.index * 2 + 1] !== p.y) {
        return false;
      }
      p.leg = 0;
      p.cost = Infinity;
      p.exited = undefined;
    }
    return true;
  }

  /**
   * 座標から直接セルを引けるか確認する。
   * @param なし
   * @returns 密な索引の有無
   */
  get dense(): boolean {
    return this.grid !== undefined;
  }

  /**
   * 範囲外を隣の行に巻き込まない。
   * @param x 列
   * @param y 行
   * @returns 道路または未定義
   */
  get(x: number, y: number): RoadCell | undefined {
    if (x < this.left || x > this.right || y < this.top || y > this.bottom) {
      return;
    }
    return this.grid ? this.grid[(y - this.top) * this.width + x - this.left] : this.cells.get(key(x, y));
  }
}

// 傾きの閉区間を下端・上端の順に並べる。点だけ残る区間も角に触れる方向として有効。
/**
 * 開区間を除いた部分を順に書き、道路外を初めて通る部分だけ内側に残す。
 * @param source 更新前の区間
 * @param dest 出力先
 * @param lo 下端
 * @param hi 上端
 * @param clear まだ道路外を通っていない区間
 * @returns なし
 */
function clip(source: number[], dest: number[], lo: number, hi: number, clear?: number[]): void {
  let n = 0;
  for (let i = 0; i < source.length; i += 2) {
    const a = source[i];
    const b = source[i + 1];
    if (hi <= a || lo >= b) {
      dest[n++] = a;
      dest[n++] = b;
      continue;
    }
    if (a <= lo) {
      dest[n++] = a;
      dest[n++] = lo;
    }
    if (clear) {
      for (let j = 0; j < clear.length; j += 2) {
        const left = Math.max(a, lo, clear[j]);
        const right = Math.min(b, hi, clear[j + 1]);
        if (left > right) {
          continue;
        }
        if (n && dest[n - 1] === left) {
          dest[n - 1] = right;
        } else {
          dest[n++] = left;
          dest[n++] = right;
        }
      }
    }
    if (b >= hi) {
      if (n && dest[n - 1] === hi) {
        dest[n - 1] = b;
      } else {
        dest[n++] = hi;
        dest[n++] = b;
      }
    }
  }
  dest.length = n;
}

/**
 * 8方向を走査し道路外を2セル通る方向の先を除く。
 * @param origin 道路中心
 * @param roads 道路索引
 * @param visit 計測先候補を受け取る処理
 * @returns なし
 */
export function visibleRoadCandidates(origin: RoadCell, roads: RoadGrid, visit: (road: RoadCell) => void): void {
  let clear: number[] = [];
  let allowed: number[] = [];
  let temp: number[] = [];
  let spare: number[] = [];
  const entering: number[] = [];
  for (let vertical = 0; vertical < 2; vertical++) {
    for (let sign = -1; sign <= 1; sign += 2) {
      for (let side = -1; side <= 1; side += 2) {
        const depth = vertical
          ? sign < 0
            ? origin.y - roads.top
            : roads.bottom - origin.y
          : sign < 0
            ? origin.x - roads.left
            : roads.right - origin.x;
        clear.length = allowed.length = 2;
        clear[0] = allowed[0] = 0;
        clear[1] = allowed[1] = 1;
        for (let d = 1; d <= depth && allowed.length; d++) {
          // 同じ列の途中で角度が減っても、この列の候補は列に入った時点の区間で選ぶ。
          const count = allowed.length;
          const lower = allowed[0];
          const upper = allowed[1];
          if (count > 2) {
            for (let i = 0; i < count; i++) {
              entering[i] = allowed[i];
            }
          }
          let previous = -1;
          for (let i = 0; i < count; i += 2) {
            const first = Math.max(previous + 1, 0, Math.ceil((count === 2 ? lower : entering[i]) * (d - 0.5) - 0.5));
            const last = Math.min(d, Math.floor((count === 2 ? upper : entering[i + 1]) * (d + 0.5) + 0.5));
            for (let k = first; k <= last; k++) {
              const p = roads.get(
                origin.x + (vertical ? side * k : sign * d),
                origin.y + (vertical ? sign * d : side * k),
              );
              if (p) {
                // 列の入口で候補の中心方向が既に遮られていれば、端だけが見える道路は除く。
                if (count === 2 && (k / d < lower || k / d > upper)) {
                  continue;
                }
                if (p.group === origin.group && (k !== 0 || side === 1) && (k !== d || !vertical)) {
                  visit(p);
                }
              } else {
                const lo = (k - 0.5) / (d + 0.5);
                const hi = (k + 0.5) / (d - 0.5);
                // 遮蔽範囲が残った角度を外れるとき、または片側だけを削るときは配列を作り直さない。
                if (!allowed.length || lo >= allowed[allowed.length - 1] || hi <= allowed[0]) {
                  continue;
                }
                // 全方向が未遮蔽なら最初の1セルでは許容範囲が変わらない。
                if (clear.length === 2 && clear[0] === 0 && clear[1] === 1) {
                  if (lo < 0) {
                    clear[0] = hi;
                  } else if (hi > 1) {
                    clear[1] = lo;
                  } else {
                    clear[1] = lo;
                    clear[2] = hi;
                    clear[3] = 1;
                  }
                  continue;
                }
                if (allowed.length === 2 && !clear.length) {
                  if (lo < allowed[0]) {
                    if (hi > allowed[1]) {
                      allowed.length = 0;
                    } else {
                      allowed[0] = hi;
                    }
                    continue;
                  }
                  if (hi > allowed[1]) {
                    allowed[1] = lo;
                    continue;
                  }
                }
                clip(allowed, temp, lo, hi, clear);
                const old = allowed;
                allowed = temp;
                temp = old;
                if (!clear.length) {
                  continue;
                }
                clip(clear, spare, lo, hi);
                const before = clear;
                clear = spare;
                spare = before;
              }
            }
            previous = Math.max(previous, last);
          }
        }
      }
    }
  }
}
