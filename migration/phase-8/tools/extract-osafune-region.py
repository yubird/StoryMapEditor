"""長船村地域の移行元を読み取り専用で抽出する。引数なし。JSONと確認用SVGを出力する。"""
import collections
import html
import json
import pathlib
import re
import xml.etree.ElementTree as ET
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[3]
SOURCE = ROOT / "migration/phase-8/source/region-map-2026-10-13-coordinates.xlsx"
OUTPUT = ROOT / "migration/phase-8/output/osafune"
OUTPUT.mkdir(parents=True, exist_ok=True)
NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def coordinate(address):
    """セル位置を0起点で返す。@param address A1形式 @returns 列・行。"""
    letters, row = re.fullmatch(r"([A-Z]+)(\d+)", address).groups()
    col = 0
    for letter in letters:
        col = col * 26 + ord(letter) - 64
    return col - 1, int(row) - 1


with zipfile.ZipFile(SOURCE) as archive:
    styles = ET.fromstring(archive.read("xl/styles.xml"))
    sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
    strings = ["".join(t.text or "" for t in item.findall(".//s:t", NS)) for item in ET.fromstring(archive.read("xl/sharedStrings.xml"))]
    fills = []
    for fill in styles.find("s:fills", NS):
        color = fill.find("s:patternFill/s:fgColor", NS)
        fills.append("#" + color.get("rgb")[-6:] if color is not None and color.get("rgb") else "#ffffff")
    borders = []
    for border in styles.find("s:borders", NS):
        sides = {}
        for side in ["left", "right", "top", "bottom"]:
            edge = border.find("s:" + side, NS)
            if edge is not None and edge.get("style"):
                sides[side] = edge.get("style")
        borders.append(sides)
    xfs = list(styles.find("s:cellXfs", NS))
    cells = {}
    for item in sheet.findall("s:sheetData/s:row/s:c", NS):
        address = item.get("r")
        x, y = coordinate(address)
        style = xfs[int(item.get("s", "0"))]
        value = item.find("s:v", NS)
        text = strings[int(value.text)] if item.get("t") == "s" and value is not None else ""
        align = style.find("s:alignment", NS)
        fill = int(style.get("fillId", "0"))
        cells[(x, y)] = {"address": address, "x": x, "y": y, "fill": fill, "color": fills[fill], "borders": borders[int(style.get("borderId", "0"))], "text": text, "rotation": int(align.get("textRotation", "0")) if align is not None else 0}
    merges = []
    for item in sheet.findall("s:mergeCells/s:mergeCell", NS):
        address = item.get("ref")
        start, end = address.split(":")
        x, y = coordinate(start)
        ex, ey = coordinate(end)
        anchor = cells[(x, y)]
        merges.append({"address": address, "x": x, "y": y, "width": ex-x+1, "height": ey-y+1, "text": anchor["text"], "fill": anchor["fill"], "rotation": anchor["rotation"]})
        for ty in range(y, ey + 1):
            for tx in range(x, ex + 1):
                target = cells.setdefault((tx, ty), {"address": "", "x": tx, "y": ty, "fill": 0, "color": "#ffffff", "borders": {}, "text": "", "rotation": 0})
                target["fill"] = anchor["fill"]
                target["color"] = anchor["color"]
                target["merge"] = address
    data = {"source": str(SOURCE.relative_to(ROOT)), "sheet": "長船村_地域マップ", "cols": 61, "rows": 84, "fills": fills, "cells": list(cells.values()), "merges": merges}
    (OUTPUT / "region-source-extracted.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")

scale = 20
svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="1220" height="1680" viewBox="0 0 1220 1680">', '<rect width="100%" height="100%" fill="white"/>']
for c in cells.values():
    x, y = c["x"] * scale, c["y"] * scale
    if c["fill"]:
        svg.append(f'<rect x="{x}" y="{y}" width="20" height="20" fill="{c["color"]}"/>')
for c in cells.values():
    x, y = c["x"] * scale, c["y"] * scale
    for side in c["borders"]:
        coords = {"left": (x,y,x,y+scale), "right": (x+scale,y,x+scale,y+scale), "top": (x,y,x+scale,y), "bottom": (x,y+scale,x+scale,y+scale)}[side]
        svg.append('<line x1="%s" y1="%s" x2="%s" y2="%s" stroke="black" stroke-width="1"/>' % coords)
for c in cells.values():
    if not c["text"]:
        continue
    match = next((m for m in merges if m["x"] == c["x"] and m["y"] == c["y"]), None)
    w, h = (match["width"], match["height"]) if match else (1, 1)
    x, y = (c["x"] + w/2)*scale, (c["y"] + h/2)*scale
    lines = c["text"].splitlines()
    font = min(16, w*scale/max(1,max(map(len,lines))))
    if c["rotation"] == 255:
        font = min(15, w*scale*.9, h*scale/max(1,len(c["text"])))
        svg.append(f'<text x="{x}" y="{c["y"]*scale+4}" style="writing-mode:vertical-rl;text-orientation:upright" font-family="sans-serif" font-size="{font}" text-anchor="start">{html.escape(c["text"])}</text>')
    else:
        for i,line in enumerate(lines):
            svg.append(f'<text x="{x}" y="{y+(i-(len(lines)-1)/2)*font}" dominant-baseline="central" text-anchor="middle" font-family="sans-serif" font-size="{font}">{html.escape(line)}</text>')
svg.append('</svg>')
(OUTPUT / "region-source-reference.svg").write_text("\n".join(svg), encoding="utf-8")
print(json.dumps({"cells": len(cells), "fills": collections.Counter(c["fill"] for c in cells.values()), "output": str(OUTPUT)}, ensure_ascii=False))

# 道の幅を実寸で設定するため、元の道路塗りは中心線の接続だけを抽出する。
road = {(c['x'], c['y']) for c in cells.values() if c['fill'] in (3, 5)}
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
            kind = 'road' if cells[a]['fill'] == 3 and cells[b]['fill'] == 3 else 'street'
            if paths and paths[-1]['kind'] == kind and paths[-1]['points'][-1] == [a[0]+.5,a[1]+.5]:
                paths[-1]['points'].append([b[0]+.5,b[1]+.5])
            else:
                paths.append({'kind':kind,'points':[[a[0]+.5,a[1]+.5],[b[0]+.5,b[1]+.5]]})
data['roadPaths'] = paths
(OUTPUT / 'region-source-extracted.json').write_text(json.dumps(data,ensure_ascii=False),encoding='utf-8')
print(json.dumps({'skeletonCells':len(road),'paths':len(paths)}))
