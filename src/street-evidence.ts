import { distanceToLineM, projectOntoLine } from './road-conditions'
import { distance } from './routes'
import type { Coordinate } from './types'

export interface StreetReviewFocus {
  name: string
  coordinates: Coordinate[]
}

export const streetReviewBounds = [121.532, 25.011, 121.547, 25.022] as const
export const streetEvidenceRadiusM = 35
export const streetReviewBooks = { photos: '完整街景照片總表', issues: '街景問題判讀', survey: '待現勘與量測清單', coverage: '覆蓋圖資料' }
export const streetReviewDataRoot = '/data/street-review'

export interface StreetReviewPoint {
  id: string; kind: 'issue' | 'local' | 'pending' | 'near' | 'camera' | 'measured'; name: string; coordinate: Coordinate
  status?: string; note?: string; check?: string; date?: string; platform?: string; roads?: string
  position?: string; reference?: string; links: string[]; table: string; row: number
}

export interface StreetReviewIndex {
  points: StreetReviewPoint[]
  tables: { id: string; book: keyof typeof streetReviewBooks; title: string; rows: number }[]
}

export type StreetCoverage = { lines: [string, number, number, Coordinate[]][]; roads: Record<string, [string, string]>; stats: number[][] }
export const streetCoverageLabels = ['兩端都無街景', '只有一端有街景', '兩端都有街景']
export const streetCoverageColors = ['#667785', '#ab701b', '#0b7c6b']

export function mapillaryKey(link: string) {
  try {
    const url=new URL(link)
    const key=url.searchParams.get('pKey')
    return url.protocol==='https:' && ['www.mapillary.com','mapillary.com'].includes(url.hostname) && key && /^\d{5,30}$/.test(key) ? key : undefined
  } catch { return undefined }
}

export function inStreetReviewArea([lon, lat]: Coordinate): boolean {
  const [west, south, east, north] = streetReviewBounds
  return west <= lon && lon <= east && south <= lat && lat <= north
}

export function streetEvidenceDistance(point: Coordinate, { coordinates }: StreetReviewFocus): number {
  return coordinates.length === 1 ? distance(point, coordinates[0]) : distanceToLineM(point, coordinates)
}

interface RouteStreetFrame {
  point: StreetReviewPoint
  link: string
  key: string
  distanceM: number
  alongM: number
  score: number
}

export function routeStreetFrames(points: StreetReviewPoint[], coordinates: Coordinate[]) {
  if (coordinates.length < 2) return []
  const cumulative = [0]
  for (let i = 1; i < coordinates.length; i++) cumulative.push(cumulative[i - 1] + distance(coordinates[i - 1], coordinates[i]))
  const total = cumulative.at(-1)!
  const count = Math.max(2, Math.min(8, Math.ceil(total / 65)))
  const slotLength = total / count || 1
  const samples = new Map<number, RouteStreetFrame>()
  let closest: RouteStreetFrame | undefined
  for (const point of points) {
    if (point.kind !== 'camera') continue
    const { offsetM: distanceM, segmentIndex, fraction } = projectOntoLine(point.coordinate, coordinates)
    if (distanceM > streetEvidenceRadiusM) continue
    const link = point.links.find(mapillaryKey)
    const key = link && mapillaryKey(link)
    if (!link || !key) continue
    const alongM = cumulative[segmentIndex] + (cumulative[segmentIndex + 1] - cumulative[segmentIndex]) * fraction
    const slot = Math.min(count - 1, Math.floor(alongM / slotLength))
    const score = distanceM + Math.abs(alongM - (slot + .5) * slotLength) * .12
    const frame = { point, link, key, distanceM, alongM, score }
    if (!closest || distanceM < closest.distanceM) closest = frame
    if (distanceM > 12) continue
    if (score < (samples.get(slot)?.score ?? Infinity)) samples.set(slot, frame)
  }
  const ordered = [...samples.values()].sort((a, b) => a.alongM - b.alongM)
  const unique = [...new Map(ordered.map(frame => [frame.key, frame])).values()]
    .filter((frame, index, all) => !index || frame.alongM - all[index - 1].alongM >= 8)
  return unique.length > 1 ? unique : closest ? [closest] : []
}

// Only manually identified surroundings. Do not use these crops for routing costs.
const nearbyPhotos = new Map([
  ['N1531', { frame: '027-0004', name: '椰林大道西側', description: '轉角處可見路緣與鋪磚步道。' }],
  ['N2418', { frame: '019', name: '醉月湖西側', description: '草坪旁的鋪磚步道有明顯接縫。' }],
])

export function nearbyPhoto(point: StreetReviewPoint) {
  return nearbyPhotos.get(point.id)
}

export function routePhotoPoints(points: StreetReviewPoint[], coordinates: Coordinate[]) {
  if (!coordinates.length) return []
  return points.filter(point => nearbyPhoto(point) &&
    (coordinates.length === 1 ? distance(point.coordinate, coordinates[0]) <= 240
      : distanceToLineM(point.coordinate, coordinates) <= 12))
}

export function streetMapPoints(points: StreetReviewPoint[], coordinates: Coordinate[]) {
  if (coordinates.length === 0) return []
  const seen = new Set<string>()
  const photos = routePhotoPoints(points, coordinates)
  const withLinks = points.filter(point => ['camera', 'near', 'issue', 'local'].includes(point.kind) && point.links.length)
  if (coordinates.length === 1) {
    return [...photos, ...withLinks].map(point => ({ point, distanceM: distance(point.coordinate, coordinates[0]) }))
      .filter(item => item.distanceM <= 240).sort((a, b) => a.distanceM - b.distanceM)
      .map(item => item.point).filter(point => {
        const key = point.links.map(mapillaryKey).find(Boolean) ?? point.links[0]
        if (seen.has(key)) return false
        seen.add(key)
        return true
      }).slice(0, 10)
  }
  const frames = routeStreetFrames(points, coordinates).map(frame => frame.point)
  const candidates = withLinks.filter(point => point.kind === 'issue' || point.kind === 'local' ||
    (point.kind === 'camera' && !point.links.some(mapillaryKey)))
    .map(point => ({ point, ...projectOntoLine(point.coordinate, coordinates) }))
    .filter(item => item.offsetM <= 12).sort((a, b) => a.offsetM - b.offsetM)
    .slice(0, 6).map(item => item.point)
  return [...photos, ...candidates, ...frames].filter(point => {
    const key = point.links.map(mapillaryKey).find(Boolean) ?? point.links[0]
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).map(point => ({ point, ...projectOntoLine(point.coordinate, coordinates) }))
    .sort((a, b) => a.segmentIndex - b.segmentIndex || a.fraction - b.fraction).map(item => item.point)
}

// Join the identifiers from the workbook. A nearby image alone is not a road match.
export function roadEvidence<T extends { id: string; roads?: string; reference?: string }>(points: T[], roadId: string): T[] {
  const nodes = new Set(points.filter(point => point.roads?.split('、').includes(roadId)).map(point => point.id))
  return points.filter(point => nodes.has(point.id) || point.reference?.split('、').some(reference => nodes.has(reference.trim())))
}
