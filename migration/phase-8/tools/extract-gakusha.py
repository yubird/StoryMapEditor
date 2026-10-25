"""学舎1Fの移行元を読み取り専用で抽出する。引数なし。JSONと確認用SVGを出力する。"""
import collections
import html
import json
import pathlib
import re
import xml.etree.ElementTree as ET
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[3]
SOURCE = ROOT / "migration/phase-8/source/region-map-2026-10-13-coordinates.xlsx"
OUTPUT = ROOT / "migration/phase-8/work/okayama"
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
    sheet = ET.fromstring(archive.read("xl/worksheets/sheet5.xml"))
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
    data = {"source": str(SOURCE.relative_to(ROOT)), "sheet": "岡山城下_神通意学舎間取り1F", "cols": 182, "rows": 185, "fills": fills, "cells": list(cells.values()), "merges": merges}
    (OUTPUT / "source-extracted.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")

scale = 12
svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="2184" height="2220" viewBox="0 0 2184 2220">', '<rect width="100%" height="100%" fill="white"/>']
for c in cells.values():
    x, y = c["x"] * scale, c["y"] * scale
    if c["fill"]:
        svg.append(f'<rect x="{x}" y="{y}" width="12" height="12" fill="{c["color"]}"/>')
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
(OUTPUT / "source-reference.svg").write_text("\n".join(svg), encoding="utf-8")
print(json.dumps({"cells": len(cells), "fills": collections.Counter(c["fill"] for c in cells.values()), "output": str(OUTPUT)}, ensure_ascii=False))
