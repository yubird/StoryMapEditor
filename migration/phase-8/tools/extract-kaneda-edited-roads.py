"""編集済み金田から道路中心線を抽出する。引数なし。JSONを出力する。"""
from pathlib import Path
import json
import gzip
root=Path(__file__).resolve().parents[3]
source=json.loads(gzip.decompress((root / 'migration/phase-8/output/saidaiji/backup_金田.storymap').read_bytes()))
fills={tuple(map(int,k.split(','))): ('FF595959' if v=='road' else 'FFA5A5A5') for k,v in source['paint'].items() if v in ('road','street')}
road=set(fills)
steps = [(0,-1),(1,-1),(1,0),(1,1),(0,1),(-1,1),(-1,0),(-1,-1)]
changed = True
while changed:
    changed = False
    for phase in (0, 1):
        remove = []
        for x, y in road:
            ring = [int((x+dx,y+dy) in road) for dx,dy in steps]
            total = sum(ring)
            transitions = sum(ring[i] == 0 and ring[(i+1)%8] == 1 for i in range(8))
            if total < 2 or total > 6 or transitions != 1:
                continue
            if phase == 0:
                stop = ring[0]*ring[2]*ring[4] or ring[2]*ring[4]*ring[6]
            else:
                stop = ring[0]*ring[2]*ring[6] or ring[0]*ring[4]*ring[6]
            if not stop:
                remove.append((x,y))
        if remove:
            changed = True
            road.difference_update(remove)


def neighbors(p):
    """道路中心線の隣接点を返す。@param p 元セル位置 @returns 不要な斜め近道を除いた隣接点。"""
    x,y = p
    result = []
    for dx,dy in steps:
        q = (x+dx,y+dy)
        if q not in road:
            continue
        if dx and dy and ((x+dx,y) in road or (x,y+dy) in road):
            continue
        result.append(q)
    return result


visited = set()
paths = []
for start in sorted(road):
    if len(neighbors(start)) == 2:
        continue
    for next_point in neighbors(start):
        edge = tuple(sorted((start,next_point)))
        if edge in visited:
            continue
        path = [start, next_point]
        visited.add(edge)
        while len(neighbors(path[-1])) == 2:
            onward = [p for p in neighbors(path[-1]) if p != path[-2]][0]
            edge = tuple(sorted((path[-1],onward)))
            if edge in visited:
                break
            visited.add(edge)
            path.append(onward)
        # 交差点の分類を周辺の道路へ引き継ぎ、街道とその他の道を分ける。
        for i in range(len(path)-1):
            a,b = path[i:i+2]
            kind = 'road' if fills.get(a) == 'FF595959' and fills.get(b) == 'FF595959' else 'street'
            if paths and paths[-1]['kind'] == kind and paths[-1]['points'][-1] == [a[0]+.5,a[1]+.5]:
                paths[-1]['points'].append([b[0]+.5,b[1]+.5])
            else:
                paths.append({'kind':kind,'points':[[a[0]+.5,a[1]+.5],[b[0]+.5,b[1]+.5]]})


(root / 'migration/phase-8/work/saidaiji/kaneda-edited-road-paths.json').write_text(json.dumps(paths))
print('Paths',len(paths))
