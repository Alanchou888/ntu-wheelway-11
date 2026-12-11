"""Match the campus road survey's pavement to the checked-in OSM path geometry."""

from collections import Counter, defaultdict
import json
from math import ceil, floor, hypot
from pathlib import Path


DATA = Path('public/data')
SOURCE = DATA / 'street-review/coverage.json'
OUTPUT = Path('src/campus-pavement.json')
CELL_M = 12
SURFACES = {'柏油路': '柏油', '步道磚': '地磚', '水泥路': '混凝土'}


def meters(point):
    lon, lat = point
    return (lon - 121.538) * 100_920, (lat - 25.017) * 110_780


def project_distance(x, y, edge):
    ax, ay, dx, dy, length, _, _, _ = edge
    fraction = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / length ** 2))
    return hypot(x - ax - fraction * dx, y - ay - fraction * dy)


def match_sample(edges, x, y, ux, uy, road_name):
    matches = []
    for edge in edges:
        _, _, dx, dy, length, key, name, material = edge
        if abs((dx * ux + dy * uy) / length) < .90:
            continue
        same_name = bool(road_name and road_name == name)
        if road_name and name and not same_name:
            continue
        gap = project_distance(x, y, edge)
        if gap <= (4 if same_name else 2.5):
            matches.append((gap, key, material))
    if not matches:
        return None
    gap, key, material = min(matches)
    # Adjacent pavement or an unmapped parallel line at a comparable distance is ambiguous.
    if material is None or any(other != material and g <= gap + 1.25 for g, _, other in matches):
        return None
    return key, material


def build_matches(network, coverage):
    grid = defaultdict(list)
    for key, _, _, line in coverage['lines']:
        raw_name, raw_surface = coverage['roads'][key]
        name = raw_name if raw_name and raw_name != '未命名道路／步道' else None
        surface = SURFACES.get(raw_surface)
        coordinates = list(map(meters, line))
        for (ax, ay), (bx, by) in zip(coordinates, coordinates[1:]):
            length = hypot(bx - ax, by - ay)
            if length <= .05:
                continue
            edge = ax, ay, bx - ax, by - ay, length, key, name, surface
            for col in range(floor((min(ax, bx) - 4) / CELL_M), floor((max(ax, bx) + 4) / CELL_M) + 1):
                for row in range(floor((min(ay, by) - 4) / CELL_M), floor((max(ay, by) + 4) / CELL_M) + 1):
                    grid[col, row].append(edge)

    nodes = list(map(meters, network['nodes']))
    identified = {}
    for way in network['ways']:
        if way['surface'] or way['separateLevel'] or way['crossing']:
            continue
        coordinates = [nodes[index] for index in way['nodes']]
        distance = 0
        samples = Counter()
        source_ids = defaultdict(set)
        for (ax, ay), (bx, by) in zip(coordinates, coordinates[1:]):
            dx, dy = bx - ax, by - ay
            length = hypot(dx, dy)
            if not length:
                continue
            count = ceil(length / 4)
            distance += length
            for index in range(count):
                ratio = (index + .5) / count
                x, y = ax + ratio * dx, ay + ratio * dy
                result = match_sample(grid.get((floor(x / CELL_M), floor(y / CELL_M)), ()), x, y,
                                      dx / length, dy / length, way['name'])
                if result:
                    key, material = result
                    samples[material] += length / count
                    source_ids[material].add(key)
        if len(samples) != 1 or distance < 4:
            continue
        material, matched = samples.most_common(1)[0]
        if matched / distance >= .80:
            identified[str(way['osmId'])] = {'material': material, 'roads': sorted(source_ids[material])}
    return identified


if __name__ == '__main__':
    network = json.loads((DATA / 'routing-network.json').read_text(encoding='utf-8'))
    coverage = json.loads(SOURCE.read_text(encoding='utf-8'))
    matches = build_matches(network, coverage)
    rows = (f'  "{key}": {json.dumps(value, ensure_ascii=False)}' for key, value in sorted(matches.items(), key=lambda item: int(item[0])))
    OUTPUT.write_text('{\n' + ',\n'.join(rows) + '\n}\n', encoding='utf-8')
    print(f'{len(matches)} matches', dict(Counter(row['material'] for row in matches.values())))
