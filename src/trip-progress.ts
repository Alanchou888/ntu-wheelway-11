import { projectOntoLine } from './road-conditions'
import { distance, lineDistance } from './routes'
import type { DeviceFix } from './device-location'
import type { PlannedRoute } from './routing-plan'

/** GPS is matched to the selected road geometry. Repeated crossings prefer nearby progress. */
export function tripProgress(route: PlannedRoute, fix: DeviceFix, previousM?: number) {
  let accumulated = 0
  const matches = route.legs.map((leg, index) => {
    const match = projectOntoLine(fix.coordinate, leg.coordinates)
    const before = lineDistance(leg.coordinates.slice(0, match.segmentIndex + 1))
    const a = leg.coordinates[match.segmentIndex]
    const b = leg.coordinates[match.segmentIndex + 1]
    const alongM = accumulated + before + (a && b ? distance(a, b) * match.fraction : 0)
    const lengthM = lineDistance(leg.coordinates)
    const endM = accumulated + lengthM
    accumulated = endM
    return { leg, index, alongM, endM, offsetM: match.offsetM }
  }).filter(match => Number.isFinite(match.offsetM))
  const nearest = matches.reduce<(typeof matches)[number] | undefined>((best, match) =>
    !best || match.offsetM < best.offsetM ? match : best, undefined)
  if (!nearest) return null
  const candidates = matches.filter(match => match.offsetM <= nearest.offsetM + 3)
  const current = previousM === undefined ? nearest : candidates.reduce((best, match) =>
    Math.abs(match.alongM - previousM) < Math.abs(best.alongM - previousM) ? match : best, nearest)
  const accurate = fix.accuracyM <= 30
  const offRoute = accurate && nearest.offsetM > Math.max(25, fix.accuracyM * 1.5)
  const remainingM = Math.max(0, accumulated - current.alongM)
  const destination = route.coordinates.at(-1)
  const arrived = accurate && !offRoute && remainingM <= 15 && !!destination &&
    distance(fix.coordinate, destination) <= 15
  return { ...current, remainingM, nextM: Math.max(0, current.endM - current.alongM),
    next: route.legs[current.index + 1], accurate, offRoute, arrived }
}
