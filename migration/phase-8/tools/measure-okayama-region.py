"""地域の実際の道路セルで指定経路と接続を検証する。引数なし。作業JSONを出力する。"""
import collections
import gzip
import json
from pathlib import Path

WORK = Path(__file__).resolve().parents[1] / 'work/okayama'
doc = json.loads(gzip.decompress((WORK / 'region-candidate.storymap').read_bytes()))
layout = json.loads((WORK / 'region-layout.json').read_text())
roads = {tuple(map(int, k.split(','))) for k, v in doc['paint'].items() if v in ('road', 'street')}
before = json.loads(gzip.decompress((WORK / 'before-region.storymap').read_bytes()))
assert doc['facilities'][0]['floorplan'] == before['facilities'][0]['floorplan']
occupied = set()
for f in doc['facilities']:
    origin = f['origin']
    ox, oy = origin['X']*4+origin['SX'], origin['Y']*4+origin['SY']
    values = set()
    for k in f['cells']:
        x, y = map(int, k.split(','))
        values.add((x+ox,y+oy))
    assert not occupied.intersection(values), ('施設の重複',f['name'])
    occupied.update(values)
assert sum(doc['paint'].get(f'525,{y}') == 'road' for y in range(388,401))*2 == 10
assert sum(f'525,{y}' in doc['tracks'] for y in range(388,401))*2 == 4
assert sum(doc['paint'].get(f'{x},325') == 'street' for x in range(320,335))*2 == 6
assert sum(doc['paint'].get(f'{x},325') == 'water' for x in range(320,335))*2 == 4
assert sum(f'{x},325' in doc['tracks'] for x in range(320,335))*2 == 2


def interpolate(n, axis):
    """区間補間する。@param n 元座標 @param axis 対応表 @returns メートル。"""
    for a, b in zip(axis, axis[1:]):
        if n <= b[0]:
            return a[1] + (n-a[0])/(b[0]-a[0])*(b[1]-a[1])
    return axis[-1][1]


def source(x, y):
    """元図の中心位置を実寸へ写す。@param x 元列 @param y 元行 @returns m座標。"""
    return interpolate(x, layout['xAxis']), interpolate(y, layout['yAxis'])


def snap(p):
    """最寄りの道路セルへ寄せる。@param p メートル点 @returns 道路セル。"""
    result = min(roads, key=lambda_key(p))
    assert ((result[0]*2+1-p[0])**2+(result[1]*2+1-p[1])**2)**.5 <= 20, ('道路から遠い', p, result)
    return result


def lambda_key(p):
    """最寄り点比較を作る。@param p メートル点 @returns 比較関数。"""
    def distance(q):
        """距離の二乗を返す。@param q セル @returns 距離二乗。"""
        return (q[0]*2+1-p[0])**2+(q[1]*2+1-p[1])**2
    return distance


def route(points):
    """指定点を順に経由し道路上の最短距離を求める。@param points メートル点列 @returns 距離と経路セル。"""
    total, path = 0, []
    for p, q in zip(points, points[1:]):
        start, end = snap(p), snap(q)
        queue, previous = collections.deque([start]), {start: None}
        while queue and end not in previous:
            x, y = queue.popleft()
            for n in ((x-1,y),(x+1,y),(x,y-1),(x,y+1)):
                if n in roads and n not in previous:
                    previous[n] = (x,y)
                    queue.append(n)
        assert end in previous, ('接続なし', p, q, start, end)
        segment, v = [], end
        while v is not None:
            segment.append(v)
            v = previous[v]
        segment.reverse()
        path.extend(segment)
        total += (len(segment)-1)*2
    return total, path


gate = layout['school']['gate']
east_points = [(gate['x'],gate['y']), source(86.5,63.5), (1572,1014), source(82,51)]
car_facility = next(f for f in doc['facilities'] if f['name'] == '古京車詰')
origin, entrance = car_facility['origin'], car_facility['entrances'][0]
car_entry = (origin['X']*8+origin['SX']*2+entrance['x']*8, origin['Y']*8+origin['SY']*2+entrance['y']*8)
car_points = [(gate['x'],gate['y']), source(65.5,60.5), source(67.5,38.5), source(78.5,27.5), car_entry]
east_distance, east_path = route(east_points)
car_distance, car_path = route(car_points)
# 元1Fの寮監台AJ91:AM92→桜辻CA78:CD81→鳥居門。実際の通路に沿う折線の概算。
internal_points = [(20.5,38.25),(20.5,35.5),(39.5,35.5),(39.5,33.75),(39.5,67.5)]
internal = sum(abs(a[0]-b[0])+abs(a[1]-b[1]) for a,b in zip(internal_points,internal_points[1:]))
report = {
    'method': '道路セルの4近傍最短距離。指定中継点を順に通る。入口は20m以内の最寄り道路へスナップ。',
    'east': {'source': '鳥居門→CI64→玉井宮・牛窓往来の接続', 'meters': east_distance, 'minutesAt3kmh': east_distance/50, 'minutesAt4kmh': east_distance/(4000/60), 'interpretation': '10分かかるか、という目安。10分になるよう引き延ばさない。'},
    'car': {'source': '鳥居門→BN61→BP39→CA28→古京車詰', 'regionalMeters': car_distance, 'internalApproxMeters': internal, 'totalApproxMeters': car_distance+internal, 'minutesAt3kmh': (car_distance+internal)/50, 'interpretation': '少女の歩速3km/hは照合上の仮定。半刻の分換算は未確定。余裕がある表現と照合する。'},
    'routeCells': {'east':east_path,'car':car_path},
}
(WORK / 'region-route-measurements.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print(json.dumps({k:v for k,v in report.items() if k != 'routeCells'},ensure_ascii=False))
