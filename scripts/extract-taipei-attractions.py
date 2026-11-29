"""Create an ODbL Taipei attraction catalog from a Geofabrik Taiwan extract.

Requires osmium, shapely, pyshp, and pyproj. Refresh government places separately.
"""

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path

import osmium
from shapely import from_wkb
from shapely.errors import GEOSException

# Share the city's verified district boundary reader with the government importer.
from importlib import import_module
government = import_module('refresh-taipei-places')

SOURCE = 'taipei-osm-landmarks'
LICENSE = 'https://www.openstreetmap.org/copyright'
BOUNDS = [121.44, 24.95, 121.67, 25.22]
TOURISM = {'attraction': '觀光景點', 'museum': '博物館', 'gallery': '藝廊', 'artwork': '公共藝術',
           'viewpoint': '觀景點', 'zoo': '動物園', 'theme_park': '主題樂園', 'aquarium': '水族館'}
LEISURE = {'park': '公園', 'garden': '花園', 'nature_reserve': '自然保護區'}
CULTURE = {'arts_centre': '藝文中心', 'theatre': '劇場', 'library': '圖書館',
           'marketplace': '市場', 'place_of_worship': '宗教場所', 'community_centre': '活動中心'}
HISTORIC = {'monument', 'memorial', 'archaeological_site', 'castle', 'ruins', 'building', 'yes'}


def kind(tags):
    return (TOURISM.get(tags.get('tourism')) or LEISURE.get(tags.get('leisure')) or
            CULTURE.get(tags.get('amenity')) or ('歷史景點' if tags.get('historic') in HISTORIC else None))


class Attractions(osmium.SimpleHandler):
    def __init__(self, district_at, retrieved_at):
        super().__init__()
        self.district_at = district_at
        self.retrieved_at = retrieved_at
        self.places = []
        self.geometry = osmium.geom.WKBFactory()

    def add(self, tags, osm_type, osm_id, lon, lat):
        label = kind(tags)
        name = tags.get('name:zh') or tags.get('name') or tags.get('name:en')
        west, south, east, north = BOUNDS
        if not label or not name or not name.strip() or name.strip() == label or not (west <= lon <= east and south <= lat <= north):
            return
        if tags.get('access') in ('private', 'no', 'customers') or tags.get('disused') == 'yes' or tags.get('abandoned') == 'yes':
            return
        district = self.district_at(lon, lat)
        if not district:
            return
        aliases = {label, district, *(tags.get(key) for key in ('name', 'name:zh', 'name:en', 'alt_name', 'short_name'))}
        self.places.append(dict(
            id=f'{SOURCE}-{osm_type}-{osm_id}', name=name, aliases=sorted(alias for alias in aliases if alias and alias != name),
            category='landmark', coordinate=[round(lon, 7), round(lat, 7)], sourceId=SOURCE,
            sourceUrl=f'https://www.openstreetmap.org/{osm_type}/{osm_id}', retrievedAt=self.retrieved_at,
            verifiedAt=None, address=tags.get('addr:full'), openingHours=None, wheelchair=None, level=None, indoor=None,
            widthM=None, slopePercent=None, photos=[], note=f'{label}。此處為景點位置，實際出入口請依現場標示。',
            routePlaceId=None, contextId=f'{osm_type}/{osm_id}',
        ))

    def node(self, node):
        if kind(node.tags) and node.location.valid():
            self.add(node.tags, 'node', node.id, node.location.lon, node.location.lat)

    def area(self, area):
        if not kind(area.tags) or not any(area.tags.get(key) for key in ('name', 'name:zh', 'name:en')):
            return
        try:
            point = from_wkb(self.geometry.create_multipolygon(area)).representative_point()
        except (RuntimeError, ValueError, GEOSException):
            return
        if not point.is_empty:
            self.add(area.tags, 'way' if area.from_way() else 'relation', area.orig_id(), point.x, point.y)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pbf', type=Path)
    parser.add_argument('--input-dir', type=Path, help='Directory containing the Taipei district SHP archive')
    parser.add_argument('--output', type=Path, default=government.OUTPUT.with_name('taipei-osm-landmarks.json'))
    args = parser.parse_args()
    district_at = government.city_districts(government.read_feed('taipei-boundaries', args.input_dir))
    retrieved_at = datetime.now(timezone.utc).isoformat(timespec='seconds')
    with osmium.io.Reader(str(args.pbf)) as reader:
        data_as_of = reader.header().get('osmosis_replication_timestamp')
    extract = Attractions(district_at, retrieved_at)
    extract.apply_file(str(args.pbf), locations=True, idx='flex_mem')
    places = sorted({p['id']: p for p in extract.places}.values(), key=lambda p: p['id'])
    if len(places) < 200 or len(places) > 6000:
        raise ValueError(f'Unexpected number of map landmarks: {len(places)}')
    source = dict(id=SOURCE, label='OpenStreetMap 臺北市景點', url=LICENSE, status='ok',
                  retrievedAt=retrieved_at, note=f'ODbL 1.0 · 圖資日期 {data_as_of or "未知"}')
    snapshot = dict(version=1, bbox=BOUNDS, sources=[source], places=places,
                    license='ODbL-1.0', dataAsOf=data_as_of or None)
    temp = args.output.with_suffix('.tmp')
    temp.write_text(json.dumps(snapshot, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp.replace(args.output)
    print(f'{len(places)} OSM landmarks, data as of {data_as_of}')


if __name__ == '__main__':
    main()
