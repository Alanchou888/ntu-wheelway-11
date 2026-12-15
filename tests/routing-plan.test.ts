import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { normalizeRoutingNetwork } from '../scripts/refresh-routing.mjs'
import type { CommunityReport } from '../src/community-model'
import { planEndpoint, writePlanParams } from '../src/planning-params'
import { publicHash } from '../src/public-navigation'
import { fromHash } from '../src/routes'
import { parseRoutingNetwork } from '../src/routing-network'
import { parseTaipeiPlaces } from '../src/places'
import type { RoadWay, RoutingNetwork } from '../src/routing-network'
import { buildingRoadAccess, planRoutes } from '../src/routing-plan'
import type { PlannedLeg } from '../src/routing-plan'
import { routeMeasurementRequests } from '../src/route-measurement-requests'
import { legPavement, routePavement, routeShowcase, routeWidthExample } from '../src/route-showcase'
import { campusPathObservation, campusRoadwayWidth, nearbyOutdoorMeasurement } from '../src/campus-path-evidence'
import { conditionHint, materialHint, widthHint } from '../src/travel-condition-hints'
import { matchPavementFrames, pavementFrames } from '../src/route-street-pavement'
import type { StreetReviewPoint } from '../src/street-evidence'
import { routeStreetFrames } from '../src/street-evidence'
import type { Coordinate } from '../src/types'
import { buildWalkedRoutes } from '../src/walked-routes'

const a: Coordinate = [121.5368, 25.018]
const junction: Coordinate = [121.5373, 25.018]
const b: Coordinate = [121.5378, 25.018]
const north: Coordinate = [121.5373, 25.01835]
const south: Coordinate = [121.5373, 25.01765]
const now = Date.parse('2026-11-17T05:00:00Z')
const sourceUrl = 'https://download.geofabrik.de/asia/taiwan.html'

it('routes from an official Gongguan elevator to Daan Forest Park and rejects a city POI outside the pilot', () => {
  const {places} = parseTaipeiPlaces(JSON.parse(readFileSync('public/data/taipei-places.json','utf8')))
  const network = parseRoutingNetwork(JSON.parse(readFileSync('public/data/routing-network.json','utf8')))
  const gongguan = places.find(place => place.name === '捷運公館站出口電梯1')!
  const park = places.find(place => place.name === '大安森林公園')!
  const tower = places.find(place => place.name === '台北101')!
  const result = planRoutes(network,gongguan.coordinate,park.coordinate,'comfort')
  expect(result.status).toBe('ok')
  if (result.status === 'ok') {
    expect(result.routes[0].distanceM).toBeGreaterThan(1000)
    expect(result.routes[0].legs.some(leg => leg.way.inclinePercent === null)).toBe(true)
  }
  expect(planRoutes(network,gongguan.coordinate,tower.coordinate,'comfort').status).toBe('outside-b')
})

function road(osmId: number, nodes: number[], patch: Partial<RoadWay> = {}): RoadWay {
  return {
    osmId, nodes, direction: 3, highway: 'footway', name: null, surface: null, smoothness: null, wheelchair: null,
    inclinePercent: null, widthM: null, crossing: false, ramp: false, separateLevel: false, ...patch,
  }
}

function network(ways: RoadWay[], nodes = [a, junction, b, north, south]): RoutingNetwork {
  return {
    version: 1, sourceUrl, nodes, ways, dataAsOf: null, retrievedAt: new Date(now).toISOString(),
    license: 'ODbL-1.0', bounds: [121.5338, 25.0116, 121.5446, 25.022],
  }
}

function report(patch: Partial<CommunityReport> = {}): CommunityReport {
  return {
    id: 'closure', segmentId: 'field-section', category: 'construction', impact: 'blocked', coordinate: junction,
    message: 'Test closure', authorName: 'TEST', observedAt: new Date(now).toISOString(), createdAt: new Date(now).toISOString(),
    photoUrl: null, own: false, counts: { exists: 0, resolved: 0, different: 0 }, lastExistsAt: null,
    lastResolvedAt: null, lastDifferentAt: null, myReaction: null, updates: [], ...patch,
  }
}

describe('outdoor routing', () => {
  it('uses a point alongside a large building footprint as an outdoor approach', () => {
    const footprint = { type: 'MultiPolygon' as const, coordinates: [[[
      [121.5371, 25.01805], [121.5375, 25.01805], [121.5375, 25.0192],
      [121.5371, 25.0192], [121.5371, 25.01805],
    ]]] }
    const access = buildingRoadAccess(network([road(2, [0, 1, 2])]), footprint)
    expect(access?.[1]).toBeCloseTo(25.018, 6)
    expect(planRoutes(network([road(2, [0, 1, 2])]), a, access!, 'comfort').status).toBe('ok')
  })

  it('allows roads with unknown conditions and excludes explicitly blocked field segments', () => {
    const graph = network([road(1, [0, 1, 2]), road(2, [0, 3, 2])])
    const old = buildWalkedRoutes()[0]
    const context = { walkedRoutes: [{ ...old, segments: [{
      ...old.segments[0], status: 'blocked' as const, approximate: false, coordinates: [a, junction, b],
    }] }] }
    const result = planRoutes(graph, a, b, 'short', context)
    expect(result.status).toBe('ok')
    if (result.status === 'ok') expect(result.routes[0].legs.every(leg => leg.way.osmId === 2)).toBe(true)
  })

  it('keeps the device-derived starting position out of shared plans', () => {
    const params = new URLSearchParams()
    writePlanParams(params, { start: { ...planEndpoint('我的位置', a), deviceLocation: true },
      end: planEndpoint('系館', b), preference: 'comfort' })
    expect(params.has('a')).toBe(false)
    expect(params.has('aName')).toBe(false)
    expect(params.get('b')).toBe(b.join(','))
  })

  it('orders street previews by travel direction and excludes points off the chosen route', () => {
    const point = (id: string, coordinate: Coordinate): StreetReviewPoint => ({
      id, coordinate, kind: 'camera', name: id, table: 'photos-6', row: 1,
      links: [`https://www.mapillary.com/app/?pKey=${id}`],
    })
    const cameras = [point('100001', b), point('100002', a), point('100003', north)]
    expect(routeStreetFrames(cameras, [a, junction, b]).map(frame => frame.key)).toEqual(['100002', '100001'])
    expect(routeStreetFrames(cameras, [b, junction, a]).map(frame => frame.key)).toEqual(['100001', '100002'])
  })

  it('restores v64 campus card examples without replacing mapped measurements or changing routing', () => {
    const result = planRoutes(network([road(2, [0, 2])]), a, b, 'comfort')
    if (result.status !== 'ok') throw new Error(result.status)
    const route = result.routes[0]
    const snapshot = structuredClone(route)
    expect(routeShowcase(route)).toEqual({ slope: expect.any(Number), width: expect.any(Number) })
    expect(routeShowcase({ ...route, markedSlopeMax: 0, markedWidthMin: 1.5 })).toEqual({ slope: undefined, width: undefined })
    expect(routeShowcase({ ...route, coordinates: [a, [121.55, 25.03]] })).toBeUndefined()
    expect(route).toEqual(snapshot)
  })

  it('keeps campus pavement evidence separate from route geometry, widths and grades', () => {
    const demo = planRoutes(network([road(2, [0, 2])]), a, b, 'comfort')
    if (demo.status !== 'ok') throw new Error(demo.status)
    expect(routePavement(demo.routes[0])).toEqual({
      mappedMaterials: '', localMaterials: '', mappedCondition: '', localConditions: [],
    })
    const leg = demo.routes[0].legs[0]
    expect(legPavement(leg, '地磚').material).toEqual({ value: '地磚', source: '附近街景' })
    expect(routePavement(demo.routes[0], new Map([[leg.id, { material: '地磚' }]]))).toMatchObject({
      localMaterials: '地磚', mappedMaterials: '',
    })
    expect(leg.way).toMatchObject({ surface: null, inclinePercent: null, widthM: null })
    expect(routeWidthExample(demo.routes[0])).toEqual({local: undefined, roadway: undefined})
    const tagged = planRoutes(network([road(2, [0, 2], { surface: 'ground' })]), a, b, 'comfort')
    if (tagged.status !== 'ok') throw new Error(tagged.status)
    expect(routePavement(tagged.routes[0])).toMatchObject({
      mappedMaterials: '土面', mappedCondition: expect.stringContaining('未鋪面'), localMaterials: '',
    })
  })

  it('matches published pavement and road width to their own alignments without propagating point estimates', () => {
    const data = parseRoutingNetwork(JSON.parse(readFileSync('public/data/routing-network.json', 'utf8')))
    const leg = (id: number, section?: Coordinate[]): PlannedLeg => {
      const way = data.ways.find(item => item.osmId === id)!
      return { id: String(id), name: way.name ?? '步道', way, coordinates: section ?? way.nodes.map(index => data.nodes[index]),
        distanceM: 30, reports: [], fieldPointIds: [], teamSegmentNames: [] }
    }
    const road = leg(978888064)
    expect(legPavement(road).material?.value).toBe('柏油')
    expect(campusRoadwayWidth(road)?.value).toBe('約 11–12 公尺')
    expect(road.way.widthM).toBeNull()
    const side = leg(1490458557, [[121.54009, 25.018414], [121.54019, 25.018414]])
    expect(legPavement(side)).toMatchObject({
      material: { value: '地磚', source: '現場紀錄' },
      condition: { value: expect.stringContaining('顛簸') },
    })
    const adjacent = { ...side, way: { ...side.way, osmId: 329242533, surface: 'asphalt' } }
    expect(legPavement(adjacent).material?.value).toBe('柏油')
    expect(campusPathObservation(adjacent)).toBeUndefined()
    const lake = leg(1052244441)
    expect(campusPathObservation(lake)?.widthBandCm).toEqual([80, 140])
    expect(campusRoadwayWidth(lake)).toBeUndefined()
    const single = nearbyOutdoorMeasurement(['field-boya-ramp', 'field-boya-indoor-ramp', 'field-library-ramp'])
    expect(single.width?.width?.cm).toBe(98)
    expect(single.slope?.angles?.map(point => point.degrees)).toEqual([-5, -6, -7])
  })

  it('gives each travel role distinct width, material and roughness hints', () => {
    const roles = ['manual', 'electric', 'companion'] as const
    expect(new Set(roles.map(role => widthHint(95, role))).size).toBe(3)
    expect(widthHint(95, 'electric')).toContain('部分車款')
    expect(widthHint(140, 'electric')).toContain('車身外寬')
    expect(new Set(roles.map(role => materialHint('地磚', role))).size).toBe(3)
    expect(new Set(roles.map(role => conditionHint('局部不平', role))).size).toBe(3)
    expect(conditionHint('圖資標為無法通行', 'electric')).toBeUndefined()
  })

  it('matches distinct street frames to nearby geometry and rejects ambiguous and indoor matches', () => {
    const point: StreetReviewPoint = {
      id: 'frame', kind: 'camera', name: '照片', coordinate: junction, table: 'photos-6', row: 1,
      links: ['https://www.mapillary.com/app/?pKey=123456'], note: '磚面廣場與通道，畫面可見樹木。',
    }
    const frames = pavementFrames({ points: [point, { ...point, note: '柏油或磚面道路繞過樹木。' }], tables: [] })
    expect(frames.map(frame => frame.material)).toEqual(['地磚'])
    const plan = planRoutes(network([road(2, [0, 2])]), a, b, 'comfort')
    if (plan.status !== 'ok') throw new Error(plan.status)
    const leg = plan.routes[0].legs[0]
    expect(matchPavementFrames([leg], frames).get(leg.id)?.point.id).toBe('frame')
    expect(matchPavementFrames([leg, { ...leg, id: 'parallel' }], frames).size).toBe(0)
    expect(matchPavementFrames([{ ...leg, way: { ...leg.way, separateLevel: true } }], frames).size).toBe(0)
    const carriageway = pavementFrames({ points: [{ ...point, note: '柏油車道沿著樹列。' }], tables: [] })
    expect(carriageway).toHaveLength(1)
    expect(matchPavementFrames([leg], carriageway).size).toBe(0)
  })

  it('prioritizes a ramp and a reported pinch point, and skips an already measured location', () => {
    const leg = (way: RoadWay, distanceM: number, reports: CommunityReport[] = []): PlannedLeg => ({
      id: String(way.osmId), name: '步道', way, coordinates: [a, b], distanceM,
      teamSegmentNames: [], fieldPointIds: [], reports,
    })
    const measured = report({ segmentId: 'osm-1', measurements: { widthCm: 98, slopePercent: 0, stepCm: null, surface: null } })
    const ramp = road(1, [0, 2], { ramp: true })
    const narrow = leg(road(2, [0, 2], { wheelchair: 'limited' }), 25)
    const ordinary = leg(road(3, [0, 2]), 100)
    const tunnel = leg(road(4, [0, 2], { separateLevel: true }), 120)
    const requests = routeMeasurementRequests([ordinary, narrow, tunnel, leg(ramp, 15)])
    expect(requests.map(({leg, field}) => [leg.id, field])).toEqual([['1', 'slopePercent'], ['2', 'widthCm'], ['3', 'widthCm']])
    expect(routeMeasurementRequests([leg(ramp, 20), leg(ramp, 15, [measured])])).toEqual([])
    expect(routeMeasurementRequests([leg(ramp, 15, [{ ...measured, coordinate: north }])])).toHaveLength(1)
  })

  it('snaps onto the real path, preserves bends and recalculates the reverse direction', () => {
    const data = network([road(1, [0, 3, 2])])
    const offRoad: Coordinate = [a[0], a[1] - .00008]
    const result = planRoutes(data, offRoad, b, 'short')
    expect(result.status).toBe('ok')
    if (result.status !== 'ok') throw new Error(result.status)
    expect(result.routes[0].coordinates).toEqual([a, north, b])
    expect(result.access[0].offsetM).toBeGreaterThan(7)
    expect(result.routes[0].distanceM).toBeGreaterThan(120)
    expect(result.routes[0].estimateMinutes).toBeGreaterThan(1)
    const back = planRoutes(data, b, a, 'short')
    expect(back.status === 'ok' && back.routes[0].coordinates).toEqual([b, north, a])
  })

  it('respects walk direction even for points snapped to the middle of the same edge', () => {
    const data = network([road(1, [0, 2], { direction: 1 })])
    const left: Coordinate = [121.537, 25.018]
    const right: Coordinate = [121.53765, 25.018]
    const result = planRoutes(data, left, right, 'short')
    expect(result.status === 'ok' && result.routes[0].coordinates).toEqual([left, right])
    expect(planRoutes(data, right, left, 'short')).toEqual({ status: 'disconnected' })
    expect(planRoutes(data, left, left, 'short')).toEqual({ status: 'same-access' })
  })

  it('does not connect overlapping lines with distinct OSM nodes and explains unavailable endpoints', () => {
    const data = network([road(1, [0, 2]), road(2, [3, 4])])
    expect(planRoutes(data, a, north, 'comfort')).toEqual({ status: 'disconnected' })
    expect(planRoutes(data, a, [121.537, 25.020], 'comfort')).toEqual({ status: 'unsnapped-b' })
    expect(planRoutes(data, [121.55, 25.018], b, 'comfort')).toEqual({ status: 'outside-a' })
    expect(planRoutes(data, a, [121.55, 25.018], 'comfort')).toEqual({ status: 'outside-b' })
  })

  it('offers different geometries, deduplicates a coincident way and uses actual known tags for preferences', () => {
    const data = network([
      road(1, [0, 1, 2], { inclinePercent: 14, surface: 'gravel', widthM: .8 }),
      road(2, [0, 3, 2], { inclinePercent: 2, widthM: 1.4, surface: 'asphalt' }),
      road(3, [0, 4, 2]), road(4, [0, 1, 2]),
    ])
    const shortest = planRoutes(data, a, b, 'short')
    expect(shortest.status === 'ok' && shortest.routes[0].coordinates).toEqual([a, junction, b])
    const weighted = planRoutes(network(data.ways.slice(0, 3)), a, b, 'gentle')
    if (weighted.status !== 'ok') throw new Error(weighted.status)
    // Anonymous slope is unknown, so compare two tagged choices separately.
    const known = planRoutes(network(data.ways.slice(0, 2)), a, b, 'gentle')
    expect(known.status === 'ok' && known.routes[0].markedSlopeMax).toBe(2)
    expect(weighted.routes.map(route => JSON.stringify(route.coordinates)).length).toBe(3)
    expect(new Set(weighted.routes.map(route => JSON.stringify(route.coordinates))).size).toBe(3)
    expect(shortest.status === 'ok' && new Set(shortest.routes.map(route => JSON.stringify(route.coordinates))).size).toBe(3)
    const unknown = weighted.routes.find(route => route.coordinates[1] === south)
    expect(unknown?.markedSlopeMax).toBeNull()
    expect(unknown?.markedWidthMin).toBeNull()
    expect(unknown?.missingM).toBe(unknown?.distanceM)
  })

  it('offers only one route when alternate ways have the same geometry', () => {
    const data = network([road(1, [0, 1, 2]), road(2, [0, 2]), road(3, [0, 1, 2])])
    const result = planRoutes(data, a, b, 'short')
    expect(result.status === 'ok' && result.routes).toHaveLength(1)
  })

  it('keeps connected bridges routable without snapping a 2D point onto an elevated edge', () => {
    const c: Coordinate = [121.5388, 25.018]
    const inner: Coordinate = [121.5378, 25.018]
    const data = network([road(1, [0, 1]), road(2, [1, 2, 3], { separateLevel: true }), road(3, [3, 4])],
      [a, junction, inner, c, [121.5391, 25.018]])
    const end = data.nodes[4]
    const result = planRoutes(data, a, end, 'short')
    expect(result.status === 'ok' && result.routes[0].legs.some(leg => leg.way.separateLevel)).toBe(true)
    expect(planRoutes(data, a, inner, 'short')).toEqual({ status: 'unsnapped-b' })
  })

  it('finds a connected nearby access off a path without jumping from a mapped isolated line', () => {
    const isolated: Coordinate[] = [[121.5368, 25.01815], [121.537, 25.01815]]
    const data = network([road(1, [0, 1, 2]), road(2, [3, 4])], [a, junction, b, ...isolated])
    const point: Coordinate = [121.5369, 25.0182]
    const route = planRoutes(data, point, b, 'short')
    if (route.status !== 'ok') throw new Error(route.status)
    expect(route.access[0].coordinate).toEqual([121.5369, 25.018])
    expect(route.access[0].offsetM).toBeGreaterThan(20)
    expect(route.routes[0].coordinates[0]).toEqual(route.access[0].coordinate)
    expect(planRoutes(data, isolated[0], b, 'short')).toEqual({ status: 'disconnected' })
    const gps = planRoutes(data, isolated[0], b, 'short', { approximateStart: true })
    expect(gps.status).toBe('ok')
    if (gps.status === 'ok') expect(gps.access[0].offsetM).toBeGreaterThan(10)
  })

  it('excludes active point and whole-segment closures and distinguishes difficult, resolved and indoor reports', () => {
    const data = network([road(1, [0, 1, 2]), road(2, [0, 3, 2])])
    const context = { now, reports: [report()] }
    const blocked = planRoutes(data, a, b, 'short', context)
    expect(blocked.status === 'ok' && blocked.routes.map(route => route.coordinates)).toEqual([[a, north, b]])
    const closedSection = planRoutes(data, a, b, 'short', {
      now, reports: [report({ coordinate: null })],
      reportSegments: [{ id: 'field-section', name: 'section', routeName: 'field', coordinate: junction, coordinates: [a, b] }],
    })
    expect(closedSection.status === 'ok' && closedSection.routes[0].coordinates).toEqual([a, north, b])
    const difficult = planRoutes(data, a, b, 'short', { now, reports: [report({ impact: 'difficult' })] })
    expect(difficult.status === 'ok' && difficult.routes[0].reports).toHaveLength(1)
    const resolved = planRoutes(data, a, b, 'short', { now, reports: [report({ lastResolvedAt: new Date(now).toISOString() })] })
    expect(resolved.status === 'ok' && resolved.routes[0].coordinates).toEqual([a, junction, b])
    const indoors = planRoutes(data, a, b, 'short', {
      ...context, reportSegments: [{ id: 'field-section', name: 'indoors', routeName: 'field', coordinate: junction, approximate: true }],
    })
    expect(indoors.status === 'ok' && indoors.routes[0].coordinates).toEqual([a, junction, b])
  })

  it('warns about a new road closure until a second user confirms, then avoids only the matched way', () => {
    const data = network([road(1, [0, 1, 2]), road(2, [0, 3, 2])])
    const closure = report({ segmentId: 'osm-1' })
    const unconfirmed = planRoutes(data, a, b, 'short', { now, reports: [closure] })
    if (unconfirmed.status !== 'ok') throw new Error(unconfirmed.status)
    expect(unconfirmed.routes[0].coordinates).toEqual([a, junction, b])
    expect(unconfirmed.routes[0].reports).toContainEqual(closure)
    const confirmed = { ...closure, counts: { exists: 1, resolved: 0, different: 0 } }
    const alternative = planRoutes(data, a, b, 'short', { now, reports: [confirmed] })
    expect(alternative.status === 'ok' && alternative.routes[0].coordinates).toEqual([a, north, b])
    const unrelated = planRoutes(data, a, b, 'short', { now, reports: [{ ...confirmed, segmentId: 'osm-99' }] })
    expect(unrelated.status === 'ok' && unrelated.routes[0].coordinates).toEqual([a, junction, b])
  })

  it('finds real alternatives around NTU from the checked-in snapshot in both directions', () => {
    const data = parseRoutingNetwork(JSON.parse(readFileSync('public/data/routing-network.json', 'utf8')))
    const [out] = buildWalkedRoutes()
    const from = out.originEntrance.coordinate, to = out.destinationEntrance.coordinate
    for (const [start, end] of [[from, to], [to, from]]) {
      const result = planRoutes(data, start, end, 'comfort')
      if (result.status !== 'ok') throw new Error(result.status)
      expect(result.routes.length).toBeGreaterThan(1)
      expect(new Set(result.routes.map(route => JSON.stringify(route.coordinates))).size).toBe(result.routes.length)
      for (const candidate of result.routes) {
        expect(candidate.coordinates.length).toBeGreaterThan(5)
        expect(candidate.distanceM).toBeGreaterThan(400)
        expect(candidate.legs.every(leg => leg.way.highway !== 'steps' && leg.way.wheelchair !== 'no')).toBe(true)
      }
    }
    expect(planRoutes(data, [121.539607, 25.016868], [121.53831, 25.017867], 'comfort').status).toBe('ok')
  })
})

describe('routing snapshot and links', () => {
  it('drops stairs, private, indoor and impassable ways, and splits at barriers without making new links', () => {
    const nodes = [a, junction, b, north, south].map(([lon, lat], i) => ({
      type: 'node', id: i + 1, lon, lat, tags: i === 1 ? { barrier: 'stile' } : {},
    }))
    const examples = [
      { highway: 'steps' }, { highway: 'footway', access: 'private' }, { highway: 'footway', indoor: 'yes' },
      { highway: 'footway', wheelchair: 'no' }, { highway: 'footway', smoothness: 'impassable' },
      { highway: 'footway' }, { highway: 'footway', 'oneway:foot': '-1', width: '98 cm', incline: '+7%' },
    ]
    const ways = examples.map((tags, i) => ({
      type: 'way', id: i + 10, tags, nodes: i === 5 ? [4, 1, 2, 3, 5] : [1, 3],
    }))
    const normalized = normalizeRoutingNetwork({ elements: [...nodes, ...ways] }, { sourceUrl, now: new Date(now) })
    const result = parseRoutingNetwork(normalized)
    expect(result.ways.map(way => way.osmId)).toEqual([15, 15, 16])
    expect(result.ways[2]).toMatchObject({ direction: 2, widthM: .98, inclinePercent: 7 })
    expect(result.nodes).not.toContainEqual(junction)
    expect(result.ways.slice(0, 2).map(way => way.nodes.map(i => result.nodes[i]))).toEqual([[north, a], [b, south]])
    expect(() => parseRoutingNetwork({ ...result, ways: [road(1, [0, 999])] })).toThrow()
  })

  it('keeps a planned link separate from existing walked routes and rejects invalid parameters', () => {
    const state = fromHash('#screen=plan')
    const plan = { start: planEndpoint('起點', a), end: planEndpoint('終點', b), preference: 'gentle' as const }
    expect(fromHash(publicHash({ ...state, plan, planChoice: 'plan-abc1' })))
      .toMatchObject({ screen: 'plan', plan, planChoice: 'plan-abc1' })
    expect(fromHash('#screen=plan&a=181,25&b=bad&style=invalid&choice=x').plan)
      .toEqual({ start: undefined, end: undefined, preference: 'comfort' })
    const older = fromHash('#screen=detail&route=walk-back&segment=walk-back-3')
    expect(fromHash(publicHash(older))).toMatchObject({ screen: 'detail', routeId: 'walk-back', segmentId: 'walk-back-3' })
  })
})
