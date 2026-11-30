import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ENDPOINTS, inBbox, validCoordinate } from './data-normalization.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outputPath = resolve(root, 'public/data/ntu-campus-places.json')
const bbox = [121.529, 25.009, 121.549, 25.025]
const wfs = 'https://map.ntu.edu.tw/geoNtuPublic/wfs'
const guideUrl = 'https://map.ntu.edu.tw/ntuga/login.htm'
const sourceId = 'ntu-campus-places'
const extras = {
  AT1009: ['普通', '普通教室'],
  AT1044: ['博雅', 'Boya'],
  AT2008: ['土木系館', '土木工程學系'],
  AT2007: ['化工館', '化工系館', '化學工程學系'],
  AT2035: ['園藝系館', '園藝暨景觀學系'],
  AT2036: ['生工系', '農工系館', '生物環境系統工程學系'],
  AT2037: ['農經系', '農業經濟學系', '農業綜合館'],
  AT2038: ['共同', '共同教室', '共同教學樓'],
  AT2042: ['森林系', '森林系館', '森林環境暨資源學系'],
  AT2045: ['衛生保健中心', '臺大保健中心'],
  AT3001: ['資工系館', '資訊工程學系'],
  AT3010: ['生機系', '生物機電工程學系', '生物產業機電工程學系'],
  AT3041: ['總圖', '臺大總圖書館', 'Main Library', 'NTU Library'],
  AT4019: ['大氣系', '大氣系館', '大氣科學系'],
  AT4031: ['生命科學大樓', '生科館', '生命科學系'],
}

export const campusPlaceUrls = {
  centroids: ENDPOINTS.ntu,
  campus: layerUrl('ntu_campus'),
  buildings: layerUrl('building_incamp'),
  labels: layerUrl('ntu_build_name'),
  landmarks: layerUrl('ntu_mark_name'),
}

function layerUrl(layer) {
  return `${wfs}?${new URLSearchParams({
    service: 'WFS', version: '1.0.0', request: 'GetFeature', typeName: `gis:${layer}`,
    srsName: 'EPSG:4326', outputFormat: 'application/json', bbox: `${bbox.join(',')},EPSG:4326`,
  })}`
}

const clean = value => typeof value === 'string' ? value.trim() : ''
const key = value => clean(value).normalize('NFKC').toLowerCase().replaceAll('臺', '台').replace(/[\s\p{P}]/gu, '')
const round = point => point.map(value => Math.round(value * 1e7) / 1e7)
const code = value => /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(clean(value).toUpperCase()) ? clean(value).toUpperCase() : ''
const unique = values => [...new Set(values.map(clean).filter(Boolean))]
const distance = (a, b) => Math.hypot((a[0] - b[0]) * 101_000, (a[1] - b[1]) * 111_000)

function features(payload) {
  if (payload?.type !== 'FeatureCollection' || !Array.isArray(payload.features)
    || (Number.isFinite(payload.totalFeatures) && payload.totalFeatures > payload.features.length)) {
    throw new Error('臺大 WFS 圖層不完整。')
  }
  return payload.features
}

function polygonParts(geometry) {
  const parts = geometry?.type === 'MultiPolygon' ? geometry.coordinates
    : geometry?.type === 'Polygon' ? [geometry.coordinates] : []
  return parts.filter(polygon => polygon.length && polygon.every(ring => ring.length >= 4 && ring.every(validCoordinate)))
}

function inRing([x, y], ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j]
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside
  }
  return inside
}

const contains = (point, polygons) => polygons.some(([outer, ...holes]) =>
  inRing(point, outer) && !holes.some(ring => inRing(point, ring)))

function representative(polygons) {
  const part = polygons.reduce((largest, candidate) => candidate.area > largest.area ? candidate : largest)
  const center = [(part.bounds[0] + part.bounds[2]) / 2, (part.bounds[1] + part.bounds[3]) / 2]
  return contains(center, [part.rings]) ? center : part.rings[0][0]
}

function extent(ring) {
  const xs = ring.map(point => point[0]), ys = ring.map(point => point[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

function shapePart(rings) {
  const bounds = extent(rings[0])
  return { rings, bounds, area: (bounds[2] - bounds[0]) * (bounds[3] - bounds[1]) }
}

function catalogEntry({ id, name, aliases, category, coordinate, campusCode, footprint, url, retrievedAt, note }) {
  return {
    id, name, aliases: unique(aliases).filter(alias => alias !== name), category,
    coordinate: round(coordinate), sourceId, sourceUrl: url, retrievedAt, verifiedAt: null,
    address: null, openingHours: null, wheelchair: null, level: null, indoor: null,
    widthM: null, slopePercent: null, photos: [], note, routePlaceId: null, contextId: null,
    ...(campusCode ? { campusCode } : {}),
    ...(footprint?.length ? { campusFootprint: { type: 'MultiPolygon', coordinates: footprint } } : {}),
  }
}

export function buildCampusPlaces(input, now = new Date()) {
  const retrievedAt = now.toISOString()
  const campus = features(input.campus).filter(feature => feature.properties.NAME === '校總區')
    .flatMap(feature => polygonParts(feature.geometry)).map(shapePart)
  if (!campus.length || !Array.isArray(input.centroids?.data)) throw new Error('缺少校總區範圍或建物座標。')
  const inCampus = point => campus.some(({ bounds, rings }) => inBbox(point, bounds) && contains(point, [rings]))
  const official = new Map()
  for (const row of input.centroids.data) {
    const uid = code(row.uid), name = clean(row.name)
    const coordinate = [Number(row.lon), Number(row.lat)]
    if (uid && name && inBbox(coordinate, bbox)) official.set(uid, { name, english: clean(row.name_en), coordinate })
  }
  const groups = new Map()
  for (const { properties, geometry } of features(input.buildings)) {
    const name = clean(properties.name)
    const shapes = polygonParts(geometry).filter(([ring]) => ring.some(inCampus))
    if (!name || !shapes.length) continue
    const sameNameCode = [...official].find(([, row]) => key(row.name) === key(name)
      && inCampus(row.coordinate) && shapes.some(([ring]) => distance(row.coordinate, ring[0]) < 180))?.[0]
    const uid = code(properties.uid) || sameNameCode || `GIS-${properties.gid}`
    const group = groups.get(uid) ?? { names: [], polygons: [] }
    group.names.push(name)
    group.polygons.push(...shapes.map(shapePart))
    groups.set(uid, group)
  }
  for (const [uid, row] of official) {
    if (inCampus(row.coordinate) && !groups.has(uid)) groups.set(uid, { names: [], polygons: [] })
  }
  if (!['AT3041', 'AT1044'].every(id => official.has(id) && groups.has(id))) throw new Error('官方資料缺少校園起終點。')

  const places = [...groups].map(([uid, group]) => {
    const row = official.get(uid)
    const name = row?.name ?? group.names[0]
    return catalogEntry({
      id: `ntu-building-${uid.toLowerCase()}`, name,
      aliases: [row?.english, ...group.names, ...name.split('/'), uid, ...(extras[uid] ?? [])],
      category: 'building', coordinate: row?.coordinate ?? representative(group.polygons),
      campusCode: uid.startsWith('GIS-') ? undefined : uid,
      footprint: group.polygons.map(({ rings }) => rings.map(ring => ring.map(round))),
      url: row ? `${ENDPOINTS.ntu}&buildId=${encodeURIComponent(uid)}` : campusPlaceUrls.buildings,
      note: '校方標示的建物位置。規劃路線會從附近道路接入，入口與通行條件請另外確認。',
      retrievedAt,
    })
  })
  const footprintBounds = new Map(places.flatMap(place => place.campusFootprint
    ? [[place.id, place.campusFootprint.coordinates.map(shapePart)]] : []))
  for (const { properties, geometry } of features(input.labels)) {
    const [labelCode, ...labelParts] = clean(properties.bldg_ch).split('*')
    const name = labelParts.length ? labelParts.join('*').trim() : labelCode
    const coordinate = geometry?.coordinates
    if (!name || geometry?.type !== 'Point' || !validCoordinate(coordinate) || !inCampus(coordinate)) continue
    const matchingName = place => [place.name, ...place.aliases].some(alias => key(alias) === key(name))
    const within = places.filter(place => footprintBounds.get(place.id)?.some(({ bounds, rings }) =>
      inBbox(coordinate, bounds) && contains(coordinate, [rings])))
    const exact = places.filter(place => matchingName(place) && distance(coordinate, place.coordinate) < 85)
      .sort((a, b) => distance(coordinate, a.coordinate) - distance(coordinate, b.coordinate))[0]
    const match = within.find(matchingName) ?? exact ?? (within.length === 1 ? within[0] : undefined)
    const aliases = [name, labelParts.length ? labelCode : '', clean(properties.bldg_en).split('*').at(-1)]
    if (match) match.aliases = unique([...match.aliases, ...aliases]).filter(alias => alias !== match.name)
    else places.push(catalogEntry({
      id: `ntu-building-label-${properties.gid}`, name, aliases, category: 'building', coordinate,
      campusCode: labelParts.length ? code(labelCode) : undefined, url: campusPlaceUrls.labels, retrievedAt,
      note: '校方校園地圖的建物標示位置。入口與通行條件請另外確認。',
    }))
  }
  for (const { properties, geometry } of features(input.landmarks)) {
    const name = clean(properties.mark_ch), coordinate = geometry?.coordinates
    if (!name || geometry?.type !== 'Point' || !validCoordinate(coordinate) || !inCampus(coordinate)) continue
    places.push(catalogEntry({
      id: `ntu-campus-label-${properties.gid}`, name, aliases: [properties.mark_en], category: 'landmark',
      coordinate, url: campusPlaceUrls.landmarks, retrievedAt,
      note: '校方校園地圖的設施或地標位置，通行條件請查看附近實勘與街景。',
    }))
  }
  places.sort((a, b) => a.id.localeCompare(b.id))
  if (new Set(places.map(place => place.id)).size !== places.length) throw new Error('校園地點編號重複。')
  return { version: 1, bbox, sources: [{
    id: sourceId, label: '臺大校總區校方圖資', url: guideUrl, retrievedAt, status: 'ok',
    note: '建物座標 API 與臺大公開地圖圖層。涵蓋校總區內有名稱的館舍及地標，建物位置與出入口分開記錄。',
  }], places }
}

export async function refreshCampusPlaces({ target = outputPath, fetchImpl = fetch, now = new Date() } = {}) {
  let previous
  try { previous = JSON.parse(await readFile(target, 'utf8')) } catch {}
  let snapshot
  try {
    const responses = await Promise.all(Object.entries(campusPlaceUrls).map(async ([kind, url]) => {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(30_000), headers: { 'User-Agent': 'NTU-Wheelway/2.5 (campus POI snapshot)' } })
      if (!response.ok) throw new Error(`${kind} HTTP ${response.status}`)
      return [kind, await response.json()]
    }))
    snapshot = buildCampusPlaces(Object.fromEntries(responses), now)
  } catch (error) {
    if (previous?.version === 1 && previous.sources?.[0]?.id === sourceId && previous.places?.length) {
      return { snapshot: previous, cached: true, note: error.message }
    }
    throw error
  }
  const temp = `${target}.${process.pid}.tmp`
  try {
    await writeFile(temp, JSON.stringify(snapshot) + '\n', 'utf8')
    await rename(temp, target)
  } finally { await rm(temp, { force: true }).catch(() => {}) }
  return { snapshot, cached: false }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { snapshot, cached, note } = await refreshCampusPlaces()
    console.log(JSON.stringify({
      buildings: snapshot.places.filter(place => place.category === 'building').length,
      withFootprint: snapshot.places.filter(place => place.campusFootprint).length,
      landmarks: snapshot.places.filter(place => place.category === 'landmark').length, cached, note,
    }))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
