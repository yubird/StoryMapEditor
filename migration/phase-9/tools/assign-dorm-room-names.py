"""移行元Excelの寮室名・補足だけを、バックアップ後に岡山城下へ移す。"""
import copy
import datetime
import gzip
import hashlib
import json
from pathlib import Path
import re
import shutil
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[3]
TARGET = ROOT / 'migration/phase-9/岡山城下.storymap'
SOURCE = ROOT / 'migration/phase-8/source/region-map-2026-10-13-coordinates.xlsx'
NS = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
original_bytes = TARGET.read_bytes()
original = json.loads(gzip.decompress(original_bytes))
updated = copy.deepcopy(original)
facility = next(f for f in updated['facilities'] if f['id'] == 'okayama-gakusha')
root = facility['floorplan']
changes = []
with zipfile.ZipFile(SOURCE) as archive:
    strings = [''.join(t.text or '' for t in item.findall('.//s:t', NS)) for item in ET.fromstring(archive.read('xl/sharedStrings.xml'))]
    for level, sheet, first_row in [(1, 5, 114), (2, 6, 97)]:
        plan = root if level == 1 else next(p for p in root['upperFloors'] if p['level'] == '2階')
        cells = {}
        for c in ET.fromstring(archive.read(f'xl/worksheets/sheet{sheet}.xml')).findall('.//s:c', NS):
            value = c.find('s:v', NS)
            if c.get('t') == 's' and value is not None:
                cells[c.get('r')] = strings[int(value.text)]
        assigned = set()
        for x, column in [(18, 'I'), (46, 'V'), (84, 'AS'), (112, 'BF')]:
            for row_index in range(5):
                y = 267 + 15 * row_index
                matches = [room for room in plan['rooms'] if room['name'] == '寮室' and min(int(c.split(',')[0]) for c in room['cells']) == x and min(int(c.split(',')[1]) for c in room['cells']) == y]
                assert len(matches) == 1, (level, x, y, len(matches))
                room = matches[0]
                address = f'{column}{first_row + 10 * row_index}'
                text = cells[address].strip()
                lines = text.splitlines()
                name = lines[0].strip()
                subtitle = re.sub(r'^[（(]|[）)]$', '', ''.join(lines[1:]).strip())
                assert name.startswith('水' if level == 1 else '日') and name.endswith('の間'), text
                assert not room.get('subtitle'), room['id']
                changes.append({'level': level, 'id': room['id'], 'sourceSheet': f'岡山城下_神通意学舎間取り{level}F', 'sourceCell': address, 'sourceText': text, 'name': name, 'subtitle': subtitle, 'position': [x, y]})
                room['name'], room['subtitle'] = name, subtitle
                assigned.add(room['id'])
        assert len(assigned) == 20
assert len(changes) == 40
# 名前・補足以外の値、順序、形状、登録状態を完全一致で検証する。
restored = copy.deepcopy(updated)
for f in restored['facilities']:
    if f['id'] != facility['id']:
        continue
    for plan in [f['floorplan'], *f['floorplan'].get('upperFloors', [])]:
        for room in plan['rooms']:
            if any(c['id'] == room['id'] for c in changes):
                room['name'], room['subtitle'] = '寮室', ''
assert restored == original
stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S-%f')
backup = TARGET.parent / 'backup' / f'岡山城下-before-dorm-room-names-{stamp}.storymap'
shutil.copy2(TARGET, backup)
assert backup.read_bytes() == original_bytes
TARGET.write_bytes(gzip.compress(json.dumps(updated, ensure_ascii=False, separators=(',', ':')).encode(), mtime=0))
assert json.loads(gzip.decompress(TARGET.read_bytes())) == updated
report = {'source': str(SOURCE.relative_to(ROOT)), 'target': str(TARGET.relative_to(ROOT)), 'backup': str(backup.relative_to(ROOT)), 'backupSha256': hashlib.sha256(original_bytes).hexdigest(), 'changedRooms': len(changes), 'changes': changes}
report_path = TARGET.parent / 'work/dorm-room-names.json'
report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'backup': report['backup'], 'changedRooms': len(changes), 'subtitles': [c for c in changes if c['subtitle']]}, ensure_ascii=False, indent=2))
