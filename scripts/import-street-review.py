"""Import the team's street review workbooks and coverage archive as web snapshots."""
import argparse
import csv
import io
import json
from pathlib import Path, PurePosixPath
import re
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent.parent
NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
FILES = {
    'photos': '臺大公館校區_完整街景照片總表_含後續補照.xlsx',
    'issues': '臺大公館校區_2337張街景_確認有問題.xlsx',
    'survey': '02_待現勘點位與量測清單.xlsx',
}
ARCHIVE = '臺大公館校區_室外道路街景覆蓋圖.zip'


def safe_url(value):
    if not value or len(value) > 2200 or not value.startswith('https://'):
        return None
    try:
        url = urlsplit(value)
    except ValueError:
        return None
    host = url.hostname or ''
    if (host in ('www.google.com', 'maps.google.com', 'www.google.com.tw') and url.path.startswith('/maps')) or host in (
        'www.mapillary.com', 'mapillary.com', 'maps.app.goo.gl', 'maps.google.com', 'data.gov.tw', 'law.moj.gov.tw'
    ) or host.endswith(('.gov.tw', '.ntu.edu.tw')):
        return value
    return None


def read_book(path):
    with ZipFile(path) as archive:
        names = set(archive.namelist())
        strings = []
        if 'xl/sharedStrings.xml' in names:
            strings = [''.join(item.itertext()) for item in ET.fromstring(archive.read('xl/sharedStrings.xml'))]
        sheet_paths = {r.get('Id'): r.get('Target') for r in ET.fromstring(archive.read('xl/_rels/workbook.xml.rels'))}
        for sheet in ET.fromstring(archive.read('xl/workbook.xml')).iter(f'{{{NS}}}sheet'):
            target = sheet_paths[sheet.get(f'{{{REL}}}id')]
            path = target.lstrip('/') if target.startswith('/') else f'xl/{target}'
            parent = PurePosixPath(path)
            relation_path = str(parent.parent / '_rels' / (parent.name + '.rels'))
            links = {r.get('Id'): safe_url(r.get('Target')) for r in ET.fromstring(archive.read(relation_path))
                     if r.get('TargetMode') == 'External'} if relation_path in names else {}
            root = ET.fromstring(archive.read(path))
            by_cell = {h.get('ref'): links.get(h.get(f'{{{REL}}}id')) for h in root.iter(f'{{{NS}}}hyperlink')}
            rows = []
            for row in root.iter(f'{{{NS}}}row'):
                cells = {}
                for cell in row.findall(f'{{{NS}}}c'):
                    address = cell.get('r')
                    column = re.match(r'[A-Z]+', address)[0]
                    value = cell.findtext(f'{{{NS}}}v')
                    if cell.get('t') == 's':
                        value = strings[int(value)]
                    elif cell.get('t') == 'inlineStr':
                        value = ''.join(cell.find(f'{{{NS}}}is').itertext())
                    if value and re.match(r'^(?:file:|[A-Z]:[\\/]|https?://)', value) and not safe_url(value):
                        value = '連結未公開'
                    link = by_cell.get(address) or safe_url(value)
                    if value or link:
                        cells[column] = [value or '查看來源', link] if link else value
                if cells:
                    rows.append([int(row.get('r')), cells])
            yield sheet.get('name'), rows


def save(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':'))+'\n', encoding='utf-8')


def text(row, column):
    value = row.get(column, '')
    return value[0] if isinstance(value, list) else value


def coordinate(row, lat, lon):
    try:
        x, y = float(text(row, lon)), float(text(row, lat))
    except ValueError:
        return None
    return [round(x,7),round(y,7)] if 121.52 <= x <= 121.56 and 24.99 <= y <= 25.04 else None


def sources(row, columns):
    return list(dict.fromkeys(row[c][1] for c in columns if isinstance(row.get(c), list)))


def import_review(folder, output):
    tables = []
    sheets = {}
    for book, filename in FILES.items():
        for index, (title, rows) in enumerate(read_book(folder / filename), 1):
            key = f'{book}-{index}'
            sheets[book,title] = key, rows
            tables.append(dict(id=key, book=book, title=title, rows=len(rows)))
            save(output / f'{key}.json', rows)

    with ZipFile(folder / ARCHIVE) as archive:
        html = next(path for path in archive.namelist() if path.endswith('.html'))
        coverage = json.loads(re.search(r'<script id="dataset" type="application/json">(.*?)</script>',
                                       archive.read(html).decode('utf-8'), re.S)[1])
        for member in archive.infolist():
            if not member.filename.lower().endswith('.csv'):
                continue
            key = f'coverage-{len(tables)+1}'
            content = list(csv.reader(io.StringIO(archive.read(member).decode('utf-8-sig'))))
            rows = [[i, {str(j): safe_url(v) and [v,v] or v for j,v in enumerate(row,1) if v}]
                    for i,row in enumerate(content,1) if any(row)]
            tables.append(dict(id=key,book='coverage',title=PurePosixPath(member.filename).name,rows=len(rows)))
            save(output/f'{key}.json',rows)

    x, y, sx, sy = coverage['project']
    lines = [[key, before, after, [[round(x+a/sx,7),round(y+b/sy,7)] for a,b in path]]
             for key,before,after,path in coverage['lines']]
    road_names = {row[0]: [row[1],row[2]] for row in coverage['roads']}
    points = []
    for sheet_name, kind in [('優先補照111點','pending'), ('近照待量2426點','near')]:
        table, rows = sheets['survey',sheet_name]
        for number,row in rows:
            point = coordinate(row,'M','N')
            if point:
                points.append(dict(id=text(row,'A'), kind=kind, name=text(row,'B'), coordinate=point,
                    status=text(row,'D'), note=text(row,'F'), check=text(row,'H'), date=text(row,'L'), platform=text(row,'K'),
                    roads=text(row,'C'), links=sources(row,['O']), table=table, row=number))

    by_road_id = {point['id']: point for point in points}
    by_reference = {text(row,'A'): point for _,row in sheets['survey','其他取景點'][1]
                    if (point := coordinate(row,'C','D'))}
    table, rows = sheets['issues','符合項目與原圖']
    for number,row in rows:
        camera = coordinate(row,'J','K')
        node_ids = re.findall(r'N\d{4}',text(row,'I'))
        node = by_road_id.get(node_ids[0]) if len(node_ids)==1 else None
        reference = text(row,'I')
        point = node['coordinate'] if node else camera or by_reference.get(reference)
        if point:
            points.append(dict(id=f"issue-{text(row,'A')}", kind='issue', name=text(row,'F'), coordinate=point,
                status=text(row,'G'), note=text(row,'H'), date=text(row,'E'), platform=text(row,'D'),
                position='關聯節點' if node else '相機位置' if camera else '原表參考點', reference=reference,
                links=sources(row,['M']), table=table, row=number))

    for sheet_name, kind, cols in [('局部障礙與旁通','local','DEBCAGHFIJ'), ('室外現測與試走','measured','CDBAFEHG')]:
        table, rows = sheets['survey',sheet_name]
        for number,row in rows:
            a,b,name,ref,status,note,check,*rest = cols
            point = coordinate(row,a,b)
            if point:
                reading = text(row,note)
                if kind=='measured':
                    reading = '。'.join(filter(None,[f'原表手機讀值 {reading}°' if reading else '',text(row,rest[0])]))
                points.append(dict(id=f'{table}-{number}', kind=kind, name=text(row,name), coordinate=point,
                    status=text(row,status), note=reading, check=text(row,check), reference=text(row,ref),
                    date=text(row,rest[0]) if kind=='local' else '', links=sources(row,rest[1:]),
                    position='約略位置', table=table, row=number))

    table, rows = sheets['photos','照片索引']
    for number,row in rows:
        point = coordinate(row,'E','F')
        if point:
            points.append(dict(id=f'camera-{number}', kind='camera', name=text(row,'A'), coordinate=point,
                note=text(row,'H'), date=text(row,'C'), platform=text(row,'B'), reference=text(row,'J'),
                position='相機位置', links=sources(row,['K']), table=table, row=number))

    save(output/'coverage.json', dict(lines=lines, roads=road_names, stats=coverage['stats']))
    save(output/'index.json', dict(tables=tables,points=points))
    print('Tables',len(tables),'cells with data',sum(t['rows'] for t in tables),'map records',len(points),'coverage segments',len(lines))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    args = parser.parse_args()
    output = ROOT/'public/data/street-review'
    output.mkdir(parents=True,exist_ok=True)
    import_review(args.source,output)
