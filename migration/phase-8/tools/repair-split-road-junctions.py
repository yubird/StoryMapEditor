"""切出し帯の境界に生じた1セルの道路隙間を補正する。引数なし。セーブと検証記録を更新する。"""
from pathlib import Path
import gzip
import json

ROOT = Path(__file__).resolve().parents[3]
WORK = ROOT / 'migration/phase-8/work/saidaiji'
report = json.loads((WORK / 'region-split-report.json').read_text())
for entry in report['maps']:
    path = ROOT / 'migration/phase-8/output/saidaiji' / (entry['name'] + '.storymap')
    doc = json.loads(gzip.decompress(path.read_bytes()))
    roads = {tuple(map(int, k.split(','))) for k,v in doc['paint'].items() if v in ('road','street')}
    seen, groups = set(), []
    for start in roads:
        if start in seen:
            continue
        queue = [start]
        seen.add(start)
        for x,y in queue:
            for p in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)]:
                if p in roads and p not in seen:
                    seen.add(p)
                    queue.append(p)
        groups.append(queue)
    groups.sort(key=len, reverse=True)
    repairs = []
    if len(groups) == 2:
        distance,a,b = min((abs(a[0]-b[0])+abs(a[1]-b[1]),a,b) for a in groups[0] for b in groups[1])
        assert distance == 2, '1セル隙間以外は自動補正しない'
        occupied = set()
        for f in doc['facilities']:
            ox,oy = f['origin']['X']*4+f['origin']['SX'],f['origin']['Y']*4+f['origin']['SY']
            for k in f['cells']:
                x,y = map(int,k.split(','))
                occupied.add((x+ox,y+oy))
        for p in [(a[0]-1,a[1]),(a[0]+1,a[1]),(a[0],a[1]-1),(a[0],a[1]+1)]:
            if abs(p[0]-b[0])+abs(p[1]-b[1]) != 1 or p in occupied:
                continue
            k = str(p[0])+','+str(p[1])
            if k not in doc['paint']:
                doc['paint'][k] = 'street'
                repairs.append(k)
                break
        assert repairs, '水域や施設を上塗りせず補正できない'
        entry['roadComponents'] = [len(roads)+1]
    else:
        assert len(groups) == 1
        entry['roadComponents'] = [len(roads)]
    entry['junctionRepairs'] = repairs
    entry['paintCells'] = len(doc['paint'])
    path.write_bytes(gzip.compress(json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode()))
(WORK / 'region-split-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
