"""地域の元道路接続と主要地点を解析する。引数なし。採用寸法を決めずJSONへ出力する。"""
from collections import deque
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[3]
WORK = ROOT / 'migration/phase-8/work/saidaiji'
source = json.loads((WORK / 'source-extracted.json').read_text())
sheet = source['sheets'][0]


def xy(address):
    """A1番地を座標にする。@param address セル番地 @returns 0起点の列と行。"""
    letters, row = re.fullmatch(r'([A-Z]+)(\d+)', address).groups()
    col = 0
    for letter in letters:
        col = col * 26 + ord(letter) - 64
    return col - 1, int(row) - 1


def name(point):
    """座標をA1番地に戻す。@param point 0起点座標 @returns セル番地。"""
    x, y = point
    col, letters = x + 1, ''
    while col:
        col, digit = divmod(col - 1, 26)
        letters = chr(65 + digit) + letters
    return letters + str(y + 1)


cells = {xy(c['address']): c for c in sheet['cells']}
fills = {p: c['fill'].get('rgb', '') for p, c in cells.items()}
merges = {}
for ref in sheet['merges']:
    start, end = ref.split(':')
    a, b = xy(start), xy(end)
    merges[start] = (a, b, ref)
    for y in range(a[1], b[1] + 1):
        for x in range(a[0], b[0] + 1):
            fills[(x, y)] = cells[a]['fill'].get('rgb', '')
roads = {p for p, color in fills.items() if color in ('FFA5A5A5', 'FF595959')}


def neighbors(p):
    """上下左右の隣接道路を返す。@param p 座標 @returns 隣接道路の列。"""
    x, y = p
    return [q for q in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)] if q in roads]


seen, components = set(), []
for p in sorted(roads):
    if p in seen:
        continue
    queue = [p]
    seen.add(p)
    for at in queue:
        for q in neighbors(at):
            if q not in seen:
                seen.add(q)
                queue.append(q)
    components.append(queue)


def road_contacts(address):
    """名称範囲外周に直接触れる元道路を調べる。形状確定には使わない。@param address 名称セル @returns 道路座標集合。"""
    a, b, _ = merges.get(address, (xy(address), xy(address), address))
    contacts = set()
    for x in range(a[0], b[0] + 1):
        for y in [a[1]-1, b[1]+1]:
            if (x,y) in roads:
                contacts.add((x,y))
    for y in range(a[1], b[1] + 1):
        for x in [a[0]-1, b[0]+1]:
            if (x,y) in roads:
                contacts.add((x,y))
    return contacts


def route(start, end):
    """名称範囲に接する道路間の最短接続を調べる。@param start 出発名称セル @param end 到着名称セル @returns 元セル経路、未接続なら空配列。"""
    starts, ends = road_contacts(start), road_contacts(end)
    parent = {p: None for p in starts}
    queue = deque(starts)
    while queue:
        p = queue.popleft()
        if p in ends:
            path = []
            while p is not None:
                path.append(name(p))
                p = parent[p]
            return path[::-1]
        for q in neighbors(p):
            if q not in parent:
                parent[q] = p
                queue.append(q)
    return []


places = []
for c in sheet['cells']:
    if not c['text'] or c['text'] in ('住居','店舗','工房') and c['address'] not in ('Y107','N102'):
        continue
    a, b = xy(c['address']), xy(c['address'])
    if c['address'] in merges:
        a, b, _ = merges[c['address']]
    places.append({'cell':c['address'],'name':c['text'],'labelRange':merges.get(c['address'],(None,None,c['address']))[2], 'sourceColor':c['fill'], 'roadContacts':[name(p) for p in sorted(road_contacts(c['address']))]})
pairs = [('Y107','N102'),('Y107','AA90'),('AA90','BV17')]
report = {'sourceSha256':source['sha256'],'scope':['A55:AZ129','AG1:BY38'], 'roads':{'cells':len(roads),'fourNeighborComponents':[len(c) for c in components]},'places':places,'routes':[{'from':a,'to':b,'sourceCellPath':route(a,b)} for a,b in pairs], 'limits':['元道路色と名称範囲外周の接触による接続検査。主入口や施設形状の確定ではない。','元セル数をメートルや徒歩分に換算しない。徒歩条件と地域寸法は未指定。','解析は格納範囲を読むが、採用描画範囲を自動拡張しない。']}
(WORK / 'region-preflight.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print(json.dumps({'roadComponents':report['roads'],'routes':[{'from':r['from'],'to':r['to'],'cells':len(r['sourceCellPath'])} for r in report['routes']]},ensure_ascii=False))
