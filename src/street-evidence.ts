import { distanceToLineM } from './road-conditions'
import { distance } from './routes'
import type { Coordinate } from './types'

export interface StreetReviewFocus {
  name: string
  coordinates: Coordinate[]
}

export const streetReviewBounds = [121.532, 25.011, 121.547, 25.022] as const
export const streetEvidenceRadiusM = 35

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
