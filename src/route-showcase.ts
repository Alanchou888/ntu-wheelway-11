import { inStreetReviewArea } from './street-evidence'
import { formatDistance } from './routes'
import { smoothnessLabel, surfaceLabel } from './routing-plan'
import type { PlannedLeg, PlannedRoute } from './routing-plan'
import { gradeTier } from './slope-reference'
import { fieldObservation } from './field-observations'

export const routeConditionStyles = {
  report: { label: '障礙回報', color: '#a43468', dash: '3 5' },
  steep: { label: '陡坡', color: '#b43b32', dash: '12 4' },
  rough: { label: '顛簸', color: '#c36a12', dash: '2 5' },
  incline: { label: '較陡／費力', color: '#8052ad', dash: '10 4' },
} as const

export function routeLegCondition(leg: PlannedLeg, streetMaterial?: string): keyof typeof routeConditionStyles | undefined {
  const example = legShowcase(leg, streetMaterial)
  const tier = gradeTier(leg.way.inclinePercent ?? example?.slope ?? null)
  const field = leg.fieldPointIds.flatMap(id => fieldObservation(id) ?? [])
  const rough = /顛簸|顛坡|粗糙|不平/.test([
    mappedCondition(leg) ?? example?.smoothness ?? '', ...field.map(point => point.attention ?? ''),
  ].join(' '))
  if (leg.reports.length) return 'report'
  if (tier === 'high') return 'steep'
  if (rough) return 'rough'
  if (tier === 'mid') return 'incline'
}

const joinedPavement = new Set(['concrete:plates', 'paving_stones'])
const roughPavement = new Set(['sett', 'cobblestone', 'unhewn_cobblestone', 'gravel', 'fine_gravel', 'ground', 'dirt', 'unpaved', 'grass_paver', 'compacted', 'wood', 'sand', 'grass', 'mud'])

export function mappedCondition(leg: PlannedLeg) {
  const { surface, smoothness } = leg.way
  if (smoothness) return smoothnessLabel(smoothness)
  if (surface && roughPavement.has(surface)) return '粗糙或未鋪面'
}

// Presentation only. These values never enter the network, route ranking, or public reports.
export function legShowcase(leg: PlannedLeg, streetMaterial?: string) {
  if (!leg.coordinates.length || !leg.coordinates.every(inStreetReviewArea) || leg.way.separateLevel) return undefined
  const { way } = leg
  const slot = (Math.imul(way.osmId ^ (way.osmId >>> 9), 2654435761) >>> 0) % 8
  const footway = ['footway', 'path', 'pedestrian'].includes(way.highway)
  const surface = streetMaterial ?? (footway && !way.crossing
    ? ['地磚', '混凝土', '地磚', '柏油', '混凝土', '地磚', '混凝土', '地磚'][slot] : '柏油')
  const jointed = way.surface ? joinedPavement.has(way.surface) : surface === '地磚'
  const crossing = way.crossing || way.ramp
  const slope = way.ramp ? [5, 6, 7, 8, 5.5, 6.5, 7.5, 8][slot]
    : way.crossing ? [1.5, 2, 3, 4, 2.5, 5, 6, 3.5][slot]
    : footway ? [0.5, 1, 2, 2.5, 1.5, 3.5, 4.5, 5.5][slot]
    : [0.5, 1.5, 2.5, 1, 2, 3, 1.5, 2.5][slot]
  const smoothness = !way.surface && surface === '碎石' ? '碎石路面，通過可能顛簸'
    : jointed ? (slot >= 5 ? '局部磚縫不齊，可能顛簸' : '有鋪面接縫')
    : crossing ? '路緣銜接，留意接縫'
    : slot >= 6 ? '大致平整，局部有接縫' : '大致平整'
  return {
    slope: way.inclinePercent === null ? slope : undefined,
    width: way.widthM === null ? [95, 110, 135, 160][slot % 4] : undefined,
    surface: way.surface === null ? surface : undefined,
    smoothness: mappedCondition(leg) ? undefined : smoothness,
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
