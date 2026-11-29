"""Refresh the city catalog from government open data. Requires pyshp, pyproj, and curl."""

import argparse
import csv
from datetime import datetime, timezone
from hashlib import sha256
import io
import json
from pathlib import Path
import subprocess
import unicodedata
import zipfile

from pyproj import Transformer
import shapefile


CITY_DATA = 'https://data.taipei/dataset/detail?id='
DOWNLOAD = 'https://data.taipei/api/frontstage/tpeod/dataset/resource.download?rid='
FEEDS = {
    'taipei-attractions': ('交通部觀光署景點', 'https://data.gov.tw/dataset/7777',
                          'https://media.taiwan.net.tw/XMLReleaseAll_public/v2.0/Zh_tw/Attraction-json.zip', 'zip'),
    'taipei-toilets': ('臺北市環保局公廁', CITY_DATA + 'ca205b54-a06f-4d84-894c-d6ab5079ce79',
                       DOWNLOAD + '9e0e6ad4-b9f9-4810-8551-0cffd1b915b3', 'csv'),
    'taipei-metro': ('臺北捷運無障礙出入口', CITY_DATA + '0a3bb422-9eb5-459b-a9d4-138456516183',
                     DOWNLOAD + '61792c82-6609-41b2-9775-3a346934826d', 'csv'),
    'taipei-boundaries': ('臺北市民政局區界圖', CITY_DATA + '1601ef3a-c253-4988-b047-943d9e786143',
                          DOWNLOAD + 'd8b7eb29-136f-49fc-b14b-3489d3656122', 'zip'),
}
OUTPUT = Path(__file__).resolve().parent.parent / 'public/data/taipei-places.json'


def read_feed(key, folder):
    _, _, url, extension = FEEDS[key]
    if folder:
        return (folder / f'{key}.{extension}').read_bytes()
    return subprocess.run(['curl', '-fsSL', '--max-time', '40', url], check=True, capture_output=True).stdout


def read_csv(raw):
    try:
        text = raw.decode('utf-8-sig')
    except UnicodeDecodeError:
        text = raw.decode('cp950')
    return list(csv.DictReader(io.StringIO(text)))


def city_districts(raw):
    project = Transformer.from_crs(4326, 3826, always_xy=True)
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        name = next(path for path in archive.namelist() if path.endswith('.shp'))
        reader = shapefile.Reader(shp=io.BytesIO(archive.read(name)), dbf=io.BytesIO(archive.read(name[:-4] + '.dbf')), encoding='utf-8')
        shapes = []
        for record in reader.iterShapeRecords():
            shape = record.shape
            cuts = [*shape.parts, len(shape.points)]
            shapes.append((record.record['TNAME'], shape.bbox, [shape.points[start:end] for start, end in zip(cuts, cuts[1:])]))
    if len(shapes) != 12:
        raise ValueError('Expected 12 Taipei districts')

    def district_at(lon, lat):
        x, y = project.transform(lon, lat)
        for district, (west, south, east, north), rings in shapes:
            if not (west <= x <= east and south <= y <= north):
                continue
            inside = False
            for ring in rings:
                for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
                    if (y1 > y) != (y2 > y) and x < x1 + (x2-x1) * (y-y1) / (y2-y1):
                        inside = not inside
            if inside:
                return district
        return None

    return district_at


def build(folder, retrieved_at):
    district_at = city_districts(read_feed('taipei-boundaries', folder))
    places = {}

    def add(source, category, name, lon, lat, *, note, address=None, aliases=(), wheelchair=None, indoor=None):
        if not isinstance(name, str) or not name.strip():
            return
        try:
            lon, lat = round(float(lon), 7), round(float(lat), 7)
        except (ValueError, TypeError):
            return
        district = district_at(lon, lat)
        if not district:
            return
        name = name.strip()
        key = f'{source}|{unicodedata.normalize("NFKC", name)}|{lon:.6f},{lat:.6f}'
        place_id = f'{source}-{sha256(key.encode()).hexdigest()[:18]}'
        places.setdefault(place_id, dict(
            id=place_id, name=name, aliases=list(dict.fromkeys([*aliases, district])), category=category, coordinate=[lon, lat],
            sourceId=source, sourceUrl=FEEDS[source][1], retrievedAt=retrieved_at, verifiedAt=None,
            address=address, openingHours=None, wheelchair=wheelchair, level=None, indoor=indoor,
            widthM=None, slopePercent=None, photos=[], note=note, routePlaceId=None, contextId=None,
        ))

    with zipfile.ZipFile(io.BytesIO(read_feed('taipei-attractions', folder))) as archive:
        rows = json.loads(archive.read('AttractionList.json').decode('utf-8-sig'))['Attractions']
    for row in rows:
        address = row.get('PostalAddress') or {}
        # This feed contains nationwide points, including locations close to the city border.
        if address.get('CityCode') != '63000' and address.get('City') not in ('臺北市', '台北市'):
            continue
        if row.get('IsPublicAccess') == 0:
            continue
        street = address.get('StreetAddress')
        full_address = ''.join(filter(None, (address.get('City'), address.get('Town'), street))) if street else None
        add('taipei-attractions', 'landmark', row.get('AttractionName'), row.get('PositionLon'), row.get('PositionLat'),
            address=full_address, note='景點在地圖上的位置。入口和館內通行條件請向場館確認。')

    for row in read_csv(read_feed('taipei-toilets', folder)):
        count = row.get('無障礙廁座數', '').strip()
        if not count.isdecimal() or int(count) < 1:
            continue
        name = row.get('公廁名稱', '').strip()
        if not name:
            continue
        add('taipei-toilets', 'toilet', f'{name} 無障礙廁所', row.get('經度'), row.get('緯度'),
            address=row.get('公廁地址') or None, aliases=['公廁', '無障礙廁所', row.get('行政區', '')], indoor='yes',
            note=f'市府列有 {int(count)} 座無障礙廁座。點位可能代表整棟建物，實際樓層與開放時間請向管理單位確認。')

    for row in read_csv(read_feed('taipei-metro', folder)):
        name = row.get('出入口電梯/無障礙坡道名稱', '').strip()
        if '電梯' not in name and '坡道' not in name:
            continue
        exit_name = row.get('出入口編號', '').strip()
        category = 'ramp' if '坡道' in name else 'elevator'
        add('taipei-metro', category, f'捷運{name}', row.get('經度'), row.get('緯度'),
            aliases=['捷運', '無障礙出入口', exit_name],
            note=f'{exit_name}。' + '臺北捷運公布的出入口位置，使用前請確認目前運作狀況。' if exit_name else
            '臺北捷運公布的出入口位置，使用前請確認目前運作狀況。')

    counts = {key: sum(place['sourceId'] == key for place in places.values()) for key in FEEDS if key != 'taipei-boundaries'}
    if any(count < 50 for count in counts.values()):
        raise ValueError(f'City source may be incomplete: {counts}')
    sources = [dict(id=key, label=label, url=url, retrievedAt=retrieved_at, status='ok')
               for key, (label, url, _, _) in FEEDS.items()]
    return dict(version=1, bbox=[121.44, 24.95, 121.67, 25.22], sources=sources, places=list(places.values())), counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input-dir', type=Path, help='Use previously downloaded feed files with the names in FEEDS')
    parser.add_argument('--output', type=Path, default=OUTPUT)
    args = parser.parse_args()
    retrieved_at = datetime.now(timezone.utc).isoformat(timespec='seconds')
    snapshot, counts = build(args.input_dir, retrieved_at)
    temp = args.output.with_suffix('.tmp')
    temp.write_text(json.dumps(snapshot, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp.replace(args.output)
    print(json.dumps(counts))


if __name__ == '__main__':
    main()
