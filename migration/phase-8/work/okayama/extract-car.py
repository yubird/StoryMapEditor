"""学舎1Fの移行元を読み取り専用で抽出する。引数なし。JSONと確認用SVGを出力する。"""
import collections
import html
import json
import pathlib
import re
import xml.etree.ElementTree as ET
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[4]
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
    sheet = ET.fromstring(archive.read("xl/worksheets/sheet4.xml"))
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
    data = {"source": str(SOURCE.relative_to(ROOT)), "sheet": "岡山城下_古京車詰間取り", "cols": 91, "rows": 68, "fills": fills, "cells": list(cells.values()), "merges": merges}
    (OUTPUT / "car-source-extracted.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
