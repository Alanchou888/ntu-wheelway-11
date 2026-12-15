import { inStreetReviewArea } from './street-evidence'
import { formatDistance } from './routes'
import { smoothnessLabel, surfaceLabel } from './routing-plan'
import type { PlannedLeg, PlannedRoute } from './routing-plan'
import { gradeTier } from './slope-reference'
import { fieldObservation } from './field-observations'
import { campusPathObservation, campusRoadwayWidth } from './campus-path-evidence'
import campusPavement from './campus-pavement.json'

const campusMaterials: Record<string, { material: string; roads: string[] }> = campusPavement

export const routeConditionStyles = {
  report: { label: '障礙回報', color: '#a43468', dash: '3 5' },
  steep: { label: '陡坡', color: '#b43b32', dash: '12 4' },
  rough: { label: '顛簸', color: '#c36a12', dash: '2 5' },
  incline: { label: '較陡／費力', color: '#8052ad', dash: '10 4' },
} as const

export function routeLegCondition(leg: PlannedLeg): keyof typeof routeConditionStyles | undefined {
  const tier = gradeTier(leg.way.inclinePercent)
  const field = leg.fieldPointIds.flatMap(id => fieldObservation(id) ?? [])
  const rough = /顛簸|顛坡|粗糙|不平/.test([
    legPavement(leg).condition?.value ?? '', ...field.map(point => point.attention ?? ''),
  ].join(' '))
  if (leg.reports.length) return 'report'
  if (tier === 'high') return 'steep'
  if (rough) return 'rough'
  if (tier === 'mid') return 'incline'
}

const roughPavement = new Set(['sett', 'cobblestone', 'unhewn_cobblestone', 'gravel', 'fine_gravel', 'ground', 'dirt', 'unpaved', 'grass_paver', 'compacted', 'wood', 'sand', 'grass', 'mud'])

export function mappedCondition(leg: PlannedLeg) {
  const { surface, smoothness } = leg.way
  if (smoothness) return smoothnessLabel(smoothness)
  if (surface && roughPavement.has(surface)) return '粗糙或未鋪面'
}

export function legPavement(leg: PlannedLeg, streetMaterial?: string) {
  const { way } = leg
  const local = campusPathObservation(leg)
  const matched = !way.separateLevel && !way.crossing ? campusMaterials[String(way.osmId)] : undefined
  const localSource = local?.fieldId ? '現場紀錄' : '街景照片'
  const mapped = mappedCondition(leg)
  const material = way.surface ? { value: surfaceLabel(way.surface), source: 'OpenStreetMap' }
    : local ? { value: local.material, source: localSource }
    : matched ? { value: matched.material, source: '臺大校園地圖' }
    : streetMaterial ? { value: streetMaterial, source: '附近街景' } : undefined
  const condition = local?.condition ? { value: local.condition, source: localSource }
    : mapped ? { value: mapped, source: 'OpenStreetMap' } : undefined
  return { material, condition, local, roads: !way.surface && !local ? matched?.roads : undefined }
}

function longestPavements(legs: PlannedLeg[], describe: (leg: PlannedLeg) => string | undefined) {
  const lengths = new Map<string, number>()
  for (const leg of legs) {
    const label = describe(leg)
    if (label) lengths.set(label, (lengths.get(label) ?? 0) + leg.distanceM)
  }
  return [...lengths].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([label]) => label).join('、')
}

export function routePavement(route: PlannedRoute, streetMaterials: ReadonlyMap<string, { material: string }> = new Map()) {
  const records = route.legs.map(leg => legPavement(leg, streetMaterials.get(leg.id)?.material))
  const localMaterials = records.flatMap(({ material }) => material?.source.includes('街景') || material?.source === '現場紀錄'
    ? [material.value] : [])
  const mappedMaterials = longestPavements(route.legs, leg => {
    const material = legPavement(leg).material
    return material?.source === 'OpenStreetMap' || material?.source === '臺大校園地圖' ? material.value : undefined
  })
  const localConditions = [...new Set(records.flatMap(({ local }) => local?.condition ? [local.condition] : []))]
  return {
    mappedMaterials,
    localMaterials: [...new Set(localMaterials)].filter(value => !mappedMaterials.split('、').includes(value)).slice(0, 3).join('、'),
    mappedCondition: route.roughM >= 1 ? `約 ${formatDistance(route.roughM)} 有粗糙或未鋪面標記`
      : longestPavements(route.legs, leg => leg.way.smoothness ? smoothnessLabel(leg.way.smoothness) : undefined),
    localConditions,
  }
}

export function routeWidthExample(route: PlannedRoute) {
  const local = route.legs.flatMap(leg => {
    const point = leg.way.widthM === null ? campusPathObservation(leg) : undefined
    return point?.widthBandCm ? [{ point, band: point.widthBandCm }] : []
  }).sort((a, b) => a.band[0] - b.band[0])[0]
  return {
    local,
    roadway: route.legs.map(leg => ({ distance: leg.distanceM, width: campusRoadwayWidth(leg) }))
      .filter(item => item.width).sort((a, b) => b.distance - a.distance)[0]?.width,
  }
}

// v64 presentation values only. Never write these into the routing network.
export function routeShowcase(route: PlannedRoute) {
  if (!route.coordinates.every(inStreetReviewArea)) return
  const slopes: number[] = []
  const widths: number[] = []
  for (const { way } of route.legs) {
    if (way.separateLevel) continue
    const slot = (Math.imul(way.osmId ^ (way.osmId >>> 9), 2654435761) >>> 0) % 8
    const footway = ['footway', 'path', 'pedestrian'].includes(way.highway)
    const slope = way.ramp ? [5, 6, 7, 8, 5.5, 6.5, 7.5, 8][slot]
      : way.crossing ? [1.5, 2, 3, 4, 2.5, 5, 6, 3.5][slot]
      : footway ? [0.5, 1, 2, 2.5, 1.5, 3.5, 4.5, 5.5][slot]
      : [0.5, 1.5, 2.5, 1, 2, 3, 1.5, 2.5][slot]
    if (way.inclinePercent === null) slopes.push(slope)
    if (way.widthM === null) widths.push([95, 110, 135, 160][slot % 4])
  }
  return {
    slope: route.markedSlopeMax === null && slopes.length ? Math.max(...slopes) : undefined,
    width: route.markedWidthMin === null && widths.length ? Math.min(...widths) : undefined,
  }
}
