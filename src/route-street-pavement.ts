import { mapillaryKey, streetEvidenceDistance } from './street-evidence'
import type { StreetReviewIndex, StreetReviewPoint } from './street-evidence'
import type { PlannedLeg } from './routing-plan'

interface PavementFrame {
  point: StreetReviewPoint
  link: string
  material: string
  description: string
}
export type LocatedPavementFrame = PavementFrame & { distanceM: number }

const reviewedMaterials: Record<string, string> = {
  '808889543377540': '柏油',
  '754778931884964': '柏油',
}
const materialCues = [
  ['柏油', /柏油(?:路|車道|鋪面|面)/],
  ['地磚', /磚面(?:道路|廣場|通道|步道)|(?:地磚|鋪磚)(?:路面|步道|廣場)/],
  ['混凝土', /混凝土(?:路|車道|鋪面|面)/],
  ['碎石', /碎石(?:路面|步道|鋪面)/],
] as const

export function pavementFrames(index: StreetReviewIndex) {
  return index.points.flatMap<PavementFrame>(point => {
    if (point.kind !== 'camera') return []
    const link = point.links.find(mapillaryKey)
    if (!link) return []
    const key = mapillaryKey(link)!
    const firstClause = point.note?.split(/[，。；]/, 1)[0] ?? ''
    const matches = materialCues.filter(([, pattern]) => pattern.test(firstClause))
    const material = reviewedMaterials[key] ?? (matches.length === 1 && !/或|疑似|無法|可能|模糊|待/.test(firstClause)
      ? matches[0][0] : undefined)
    return material ? [{
      point, link, material,
      description: reviewedMaterials[key] ? `該取景畫面中的車道外觀像${material}。` : `街景總表記錄：${firstClause}。`,
    }] : []
  })
}

export function matchPavementFrames(legs: PlannedLeg[], frames: PavementFrame[]) {
  const result = new Map<string, LocatedPavementFrame>()
  for (const frame of frames) {
    const { coordinate } = frame.point
    const nearby = legs.flatMap(leg => {
      if (leg.way.separateLevel || !leg.coordinates.some(([x, y]) =>
        Math.abs(x - coordinate[0]) < .002 && Math.abs(y - coordinate[1]) < .002)) return []
      const distanceM = streetEvidenceDistance(coordinate, { name: leg.name, coordinates: leg.coordinates })
      return distanceM <= 6 ? [{ leg, distanceM }] : []
    }).sort((a, b) => a.distanceM - b.distanceM)
    const [first, second] = nearby
    if (!first || first.distanceM > 4 || (second && second.distanceM - first.distanceM < 1.5)) continue
    if ((result.get(first.leg.id)?.distanceM ?? Infinity) > first.distanceM) {
      result.set(first.leg.id, { ...frame, distanceM: first.distanceM })
    }
  }
  return result
}
