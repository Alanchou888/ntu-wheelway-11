import { inStreetReviewArea } from './street-evidence'
import type { PlannedLeg, PlannedRoute } from './routing-plan'

// Presentation only. These values never enter the network, route ranking, or public reports.
export function legShowcase(leg: PlannedLeg) {
  if (!leg.coordinates.length || !leg.coordinates.every(inStreetReviewArea) || leg.way.separateLevel) return undefined
  const { way } = leg
  const slot = way.osmId % 4
  return {
    slope: way.inclinePercent === null ? [2, 3.5, 5, 6.5][slot] : undefined,
    width: way.widthM === null ? [95, 110, 135, 160][slot] : undefined,
    surface: way.surface === null ? ['柏油', '混凝土', '地磚', '混凝土'][slot] : undefined,
    smoothness: way.smoothness === null ? ['平整', '接縫可感', '局部不平', '平整'][slot] : undefined,
  }
}

export function routeShowcase(route: PlannedRoute) {
  if (!route.coordinates.every(inStreetReviewArea)) return undefined
  const examples = route.legs.flatMap(leg => legShowcase(leg) ?? [])
  const slopes = examples.flatMap(item => item.slope ?? [])
  const widths = examples.flatMap(item => item.width ?? [])
  return {
    slope: slopes.length ? Math.max(...slopes) : undefined,
    width: widths.length ? Math.min(...widths) : undefined,
  }
}
