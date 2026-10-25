"""西大寺3シートを読み取り専用で抽出する。引数なし。JSONとSVGを返す。"""
import hashlib
import html
import json
from pathlib import Path
import posixpath
import re
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / 'migration/phase-8/source/region-map-2026-10-13-coordinates.xlsx'
OUT = ROOT / 'migration/phase-8/work/saidaiji'
NS = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}


def xy(address):
    """セル位置を読む。@param address A1番地 @returns 0起点の列と行。"""
    letters, row = re.fullmatch(r'([A-Z]+)(\d+)', address).groups()
    col = 0
    for letter in letters:
        col = col * 26 + ord(letter) - 64
    return col - 1, int(row) - 1


def render(data, path):
    """塗り・罫線・文字を参考SVGに描く。@param data 抽出シート @param path 保存先 @returns なし。"""
    scale, margin = 24, 36
    cols, rows = xy(data['dimension'].split(':')[-1])
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{(cols+1)*scale+margin}" height="{(rows+1)*scale+margin}"><rect width="100%" height="100%" fill="white"/><g font-family="sans-serif" fill="#222">']
    merges = {}
    for ref in data['merges']:
        a, b = ref.split(':')
        x, y = xy(a)
        ex, ey = xy(b)
        merges[a] = (ex-x+1, ey-y+1)
    effective_fills = {}
    by_address = {c['address']: c for c in data['cells']}
    for address, (w,h) in merges.items():
        x,y = xy(address)
        for dy in range(h):
            for dx in range(w):
                effective_fills[(x+dx,y+dy)] = by_address[address]['fill']
    for c in data['cells']:
        x, y = xy(c['address'])
        px, py = margin+x*scale, margin+y*scale
        color = effective_fills.get((x,y),c['fill']).get('rgb', 'FFFFFFFF')[-6:]
        parts.append(f'<rect x="{px}" y="{py}" width="24" height="24" fill="#{color}"/>')
        for side, edge in c['borders'].items():
            if not edge.get('style'):
                continue
            coords = {'left': (px, py, px, py+scale), 'right': (px+scale, py, px+scale, py+scale), 'top': (px, py, px+scale, py), 'bottom': (px, py+scale, px+scale, py+scale)}[side]
            x1,y1,x2,y2 = coords
            width = 2 if edge['style'] in ('medium', 'thick', 'double') else 1
            parts.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#333" stroke-width="{width}"/>')
    for c in data['cells']:
        if not c['text']:
            continue
        x,y = xy(c['address'])
        w,h = merges.get(c['address'], (1,1))
        px,py = margin+(x+w/2)*scale, margin+(y+h/2)*scale
        text = c['text']
        if c['alignment'].get('textRotation') == '255':
            lines = list(text.replace('\n', ''))
            size = min(15, h*scale/max(1,len(lines)))
        else:
            lines = text.split('\n')
            size = min(15, w*scale/max(1,max(len(line) for line in lines)))
        for i,line in enumerate(lines):
            parts.append(f'<text x="{px}" y="{py+(i-(len(lines)-1)/2)*size}" font-size="{size}" text-anchor="middle" dominant-baseline="central">{html.escape(line)}</text>')
    for row in range(rows+1):
        parts.append(f'<text x="2" y="{margin+(row+.7)*scale}" font-size="10">{row+1}</text>')
    for col in range(cols+1):
        n, label = col+1, ''
        while n:
            n, digit = divmod(n-1,26)
            label = chr(65+digit)+label
        parts.append(f'<text x="{margin+(col+.5)*scale}" y="20" text-anchor="middle" font-size="10">{label}</text>')
    parts.append('</g></svg>')
    path.write_text(''.join(parts))


OUT.mkdir(parents=True, exist_ok=True)
digest = hashlib.sha256(SOURCE.read_bytes()).hexdigest()
result = {'source': str(SOURCE.relative_to(ROOT)), 'sha256': digest, 'sheets': []}
with zipfile.ZipFile(SOURCE) as z:
    styles = ET.fromstring(z.read('xl/styles.xml'))
    fills = list(styles.find('s:fills', NS))
    borders = list(styles.find('s:borders', NS))
    xfs = list(styles.find('s:cellXfs', NS))
    strings = [''.join(item.itertext()) for item in ET.fromstring(z.read('xl/sharedStrings.xml'))]
    for index, slug, name in [(7,'region','西大寺_地域マップ'), (8,'residence','西大寺_住居間取り'), (9,'workshop','西大寺_工房間取り')]:
        sheet = ET.fromstring(z.read(f'xl/worksheets/sheet{index}.xml'))
        data = {'name': name, 'dimension': {7: 'A1:CO130', 8: 'A1:AO50', 9: 'A1:AO55'}[index], 'merges': [m.get('ref') for m in sheet.findall('s:mergeCells/s:mergeCell', NS)], 'cells': [], 'comments': [], 'drawings': [], 'columns': [c.attrib for c in sheet.findall('s:cols/s:col', NS)], 'rows': [r.attrib for r in sheet.findall('s:sheetData/s:row', NS)]}
        for c in sheet.findall('s:sheetData/s:row/s:c', NS):
            style = xfs[int(c.get('s','0'))]
            v = c.find('s:v', NS)
            value = v.text if v is not None else ''
            text = strings[int(value)] if c.get('t') == 's' else value
            fill = fills[int(style.get('fillId','0'))].find('s:patternFill/s:fgColor', NS)
            border = borders[int(style.get('borderId','0'))]
            align = style.find('s:alignment', NS)
            data['cells'].append({'address': c.get('r'), 'text': text, 'styleId': c.get('s','0'), 'fill': fill.attrib if fill is not None else {}, 'borders': {side: border.find('s:'+side, NS).attrib for side in ['left','right','top','bottom'] if border.find('s:'+side, NS) is not None}, 'alignment': align.attrib if align is not None else {}})
        relpath = f'xl/worksheets/_rels/sheet{index}.xml.rels'
        if relpath in z.namelist():
            for rel in ET.fromstring(z.read(relpath)):
                target = posixpath.normpath(posixpath.join('xl/worksheets', rel.get('Target')))
                if rel.get('Type').endswith('/comments'):
                    for comment in ET.fromstring(z.read(target)).findall('s:commentList/s:comment', NS):
                        data['comments'].append({'cell':comment.get('ref'), 'text': ''.join(comment.find('s:text',NS).itertext())})
                if rel.get('Type').endswith('/drawing'):
                    drawing = z.read(target).decode()
                    data['drawings'].append({'path': target, 'xml': drawing})
        result['sheets'].append(data)
        render(data, OUT / f'{slug}-source.svg')
        print(name, 'labels', sum(bool(c['text']) for c in data['cells']), 'merges',len(data['merges']))
        for c in data['cells']:
            if c['text'] and index != 7:
                print(c['address'], c['text'], c['fill'], c['alignment'])
        print('COMMENTS',data['comments'])
        print('DRAWINGS',data['drawings'])
(OUT / 'source-extracted.json').write_text(json.dumps(result, ensure_ascii=False, indent=2))
assert hashlib.sha256(SOURCE.read_bytes()).hexdigest() == digest
