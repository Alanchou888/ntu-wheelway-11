import { distanceToLineM } from './road-conditions'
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

// Join the identifiers from the workbook. A nearby image alone is not a road match.
export function roadEvidence<T extends { id: string; roads?: string; reference?: string }>(points: T[], roadId: string): T[] {
  const nodes = new Set(points.filter(point => point.roads?.split('、').includes(roadId)).map(point => point.id))
  return points.filter(point => nodes.has(point.id) || point.reference?.split('、').some(reference => nodes.has(reference.trim())))
}
