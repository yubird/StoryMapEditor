"""利用者が曲げた地域の道の縁を平滑化する。@param なし @returns 調整JSONと比較記録を出力。"""
import collections
import gzip
import json
import math
import pathlib

ROOT=pathlib.Path(__file__).resolve().parents[3]
OUT=ROOT/'migration/phase-8/output/osafune'
source=next(p for p in OUT.glob('*.storymap') if p.name.startswith('長船村'))
doc=json.load(gzip.open(source,'rt'))
base=json.load(gzip.open(OUT/'osafune-edit-base.storymap','rt'))
original=json.loads(json.dumps(doc))
width=doc['cols']*doc['division'];height=doc['rows']*doc['division']


def coordinates(value):
    """保存キーを座標へ変換する。@param value 保存キー @returns 座標。"""
    return tuple(map(int,value.split(',')))


def cell_key(p):
    """座標を保存キーへ変換する。@param p 座標 @returns 保存キー。"""
    return f'{p[0]},{p[1]}'


roads={coordinates(k) for k,v in doc['paint'].items() if v in ('road','street')}
changed=set()
for value in set(base['paint'])|set(doc['paint']):
    old=base['paint'].get(value);new=doc['paint'].get(value)
    if old!=new and (old in ('road','street') or new in ('road','street')):
        changed.add(coordinates(value))
region=set()
for x,y in changed:
    for dx in range(-5,6):
        for dy in range(-5,6):
            if dx*dx+dy*dy<=25 and 0<=x+dx<width and 0<=y+dy<height:region.add((x+dx,y+dy))
water={coordinates(k) for k,v in doc['paint'].items() if v=='water'}
facilities=set();protected=set()
for f in doc['facilities']:
    o=f['origin'];ox=o['X']*4+o['SX'];oy=o['Y']*4+o['SY']
    for value in f['cells']:
        x,y=coordinates(value);facilities.add((x+ox,y+oy))
    for e in f['entrances']:
        x=ox+e['x']*4;y=oy+e['y']*4
        for tx in range(math.floor(x)-3,math.ceil(x)+4):
            for ty in range(math.floor(y)-3,math.ceil(y)+4):
                if (tx+.5-x)**2+(ty+.5-y)**2<=9:protected.add((tx,ty))
# 連結を担う中心線を細線化で求め、細い道と交差点が消えないようにする。
ring=[(0,-1),(1,-1),(1,0),(1,1),(0,1),(-1,1),(-1,0),(-1,-1)]
skeleton=set(roads);again=True
while again:
    again=False
    for phase in (0,1):
        remove=[]
        for x,y in skeleton:
            n=[int((x+dx,y+dy) in skeleton) for dx,dy in ring]
            if not 2<=sum(n)<=6 or sum(n[i]==0 and n[(i+1)%8]==1 for i in range(8))!=1:continue
            stop=n[0]*n[2]*n[4] or n[2]*n[4]*n[6] if phase==0 else n[0]*n[2]*n[6] or n[0]*n[4]*n[6]
            if not stop:remove.append((x,y))
        if remove:skeleton.difference_update(remove);again=True
kernel=[];total=0
for dx in range(-3,4):
    for dy in range(-3,4):
        weight=math.exp(-(dx*dx+dy*dy)/(2*1.1**2));kernel.append((dx,dy,weight));total+=weight
scores={};result=set(roads)
for x,y in region:
    if (x,y) in facilities or (x,y) in water or (x,y) in protected:continue
    mass=0
    for dx,dy,w in kernel:
        if (x+dx,y+dy) in roads:mass+=w
    scores[(x,y)]=mass/total
    if mass/total>=.44:result.add((x,y))
    elif (x,y) not in skeleton:result.discard((x,y))
# 道端と細い道の接続を保持する。
result.update(skeleton)


def components(mask,diagonal):
    """道路の接続成分を求める。@param mask 道セル @param diagonal 斜め接続も数えるか @returns 座標と成分番号の対応・成分数。"""
    labels={};count=0
    neighbors=ring if diagonal else [(0,-1),(1,0),(0,1),(-1,0)]
    for start in sorted(mask):
        if start in labels:continue
        count+=1;labels[start]=count;queue=[start]
        for x,y in queue:
            for dx,dy in neighbors:
                n=x+dx,y+dy
                if n in mask and n not in labels:labels[n]=count;queue.append(n)
    return labels,count


# 斜め一箇所だけで接していた道は、障害物に触れず一セルの階段でつなぐ。
bridges=[]
for iteration in range(64):
    labels,count=components(result,False)
    if count==1:break
    candidates=[]
    for x,y in sorted(result):
        if (x,y) not in region:continue
        for dx,dy in [(1,1),(1,-1)]:
            other=x+dx,y+dy
            if other not in result or labels[(x,y)]==labels[other]:continue
            for p in [(x+dx,y),(x,y+dy)]:
                if p in result or p in facilities or p in water or p in protected:continue
                candidates.append(p)
    if not candidates:break
    best=candidates[0]
    for p in candidates:
        if scores.get(p,0)>scores.get(best,0):best=p
    result.add(best);bridges.append(best)
assert components(result,True)[1]==components(roads,True)[1], '道の連結が変化しました。'
assert not (result-roads)&(facilities|water)
for p in roads-result:doc['paint'].pop(cell_key(p))
for x,y in result-roads:
    street=0;highway=0
    for dx,dy,w in kernel:
        paint=original['paint'].get(cell_key((x+dx,y+dy)))
        if paint=='road':highway+=w
        elif paint=='street':street+=w
    doc['paint'][cell_key((x,y))]='road' if highway>street else 'street'
doc['name']='長船村（編集ベース・道路の曲線調整）'
assert doc['facilities']==original['facilities']
assert {k for k,v in doc['paint'].items() if v=='water'}=={k for k,v in original['paint'].items() if v=='water'}
for p in protected:
    assert doc['paint'].get(cell_key(p))==original['paint'].get(cell_key(p))
with gzip.open(OUT/'osafune-edit-base-smoothed.storymap','wt',encoding='utf-8') as stream:json.dump(doc,stream,ensure_ascii=False,separators=(',',':'))
report={'source':source.name,'output':'osafune-edit-base-smoothed.storymap','method':'変更した道の周囲10m以内で輪郭を局所平滑化。中心線・出入口・水域・施設を保持。2m刻み。','addedRoadCells':len(result-roads),'removedRoadCells':len(roads-result),'diagonalBridgesAdded':len(bridges),'connectedComponents8Before':components(roads,True)[1],'connectedComponents8After':components(result,True)[1],'connectedComponents4Before':components(roads,False)[1],'connectedComponents4After':components(result,False)[1],'facilitiesUnchanged':True,'waterUnchanged':True,'entranceNeighborhoodsUnchanged':True,'originalFileOverwritten':False}
(OUT/'road-smoothing-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print(json.dumps(report,ensure_ascii=False))
