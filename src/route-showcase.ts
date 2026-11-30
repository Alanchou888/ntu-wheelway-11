import { inStreetReviewArea } from './street-evidence'
import { formatDistance } from './routes'
import { smoothnessLabel, surfaceLabel } from './routing-plan'
import type { PlannedLeg, PlannedRoute } from './routing-plan'

const hardSurfaces = new Set(['asphalt', 'concrete', 'concrete:plates', 'paving_stones', 'paved'])

// Presentation only. These values never enter the network, route ranking, or public reports.
export function legShowcase(leg: PlannedLeg) {
  if (!leg.coordinates.length || !leg.coordinates.every(inStreetReviewArea) || leg.way.separateLevel) return undefined
  const { way } = leg
  const slot = way.osmId % 4
  const footway = ['footway', 'path', 'pedestrian'].includes(way.highway)
  const surface = footway && !way.crossing ? ['地磚', '混凝土', '地磚', '柏油'][slot] : '柏油'
  return {
    slope: way.inclinePercent === null ? [2, 3.5, 5, 6.5][slot] : undefined,
    width: way.widthM === null ? [95, 110, 135, 160][slot] : undefined,
    surface: way.surface === null ? surface : undefined,
    smoothness: way.smoothness === null && (way.surface === null || hardSurfaces.has(way.surface))
      ? (way.surface === 'paving_stones' || (way.surface === null && surface === '地磚') ? '有鋪面接縫' : '大致平整')
      : undefined,
  }
}

function longestPavements(legs: PlannedLeg[], describe: (leg: PlannedLeg) => string | undefined) {
  const lengths = new Map<string, number>()
  for (const leg of legs) {
    const label = describe(leg)
    if (label) lengths.set(label, (lengths.get(label) ?? 0) + leg.distanceM)
  }
  return [...lengths].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([label]) => label).join('、')
}

export function routePavement(route: PlannedRoute) {
  const campus = route.coordinates.every(inStreetReviewArea)
  const materials = longestPavements(route.legs, leg => leg.way.surface ? surfaceLabel(leg.way.surface) : undefined)
  const condition = route.roughM >= 1 ? `約 ${formatDistance(route.roughM)} 有粗糙或未鋪面標記`
    : longestPavements(route.legs, leg => leg.way.smoothness ? smoothnessLabel(leg.way.smoothness) : undefined)
  return {
    materials, condition,
    exampleMaterials: campus && !materials ? longestPavements(route.legs, leg => legShowcase(leg)?.surface) : '',
    exampleCondition: campus && !condition ? longestPavements(route.legs, leg => legShowcase(leg)?.smoothness) : '',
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
