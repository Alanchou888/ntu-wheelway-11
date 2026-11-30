export const slopeTiers = {
  low: { label: '坡度較緩', range: '≤ 5%', angleRange: '約 2.86° 以下', color: '#205db6', dashArray: undefined },
  mid: { label: '較陡，推行可能費力', range: '> 5% 至 1:12', angleRange: '約 2.86° 至 4.76°', color: '#98601e', dashArray: '10 4' },
  high: { label: '超過一般坡道基準', range: '> 1:12', angleRange: '約 4.76° 以上', color: '#973628', dashArray: '3 4' },
} as const

export type SlopeTier = keyof typeof slopeTiers
export const travelRoles = { manual: '手動輪椅', electric: '電動輪椅', companion: '陪同者' } as const
export type TravelRole = keyof typeof travelRoles

export const uphillLabels: Record<TravelRole, Record<SlopeTier, string>> = {
  manual: { low: '上坡較省力', mid: '上坡較費力', high: '上坡很吃力' },
  electric: { low: '坡度較緩', mid: '較陡，留意控速', high: '陡坡，核對車款坡度上限' },
  companion: { low: '協助推行較省力', mid: '協助推行較費力', high: '協助推行很吃力' },
}

export const gentleGrade = 5
export const standardRampGrade = 100 / 12
export const gradeDegrees = (grade: number) => Math.atan(Math.abs(grade) / 100) * 180 / Math.PI

export function gradeTier(grade: number | null): SlopeTier | null {
  if (grade === null || !Number.isFinite(grade)) return null
  const magnitude = Math.abs(grade)
  return magnitude <= gentleGrade ? 'low' : magnitude <= standardRampGrade ? 'mid' : 'high'
}

export function angleTiers(readings: number[]): SlopeTier[] {
  const tiers = new Set<SlopeTier>()
  for (const reading of readings) {
    const magnitude = Math.abs(reading)
    if (Number.isFinite(magnitude) && magnitude < 90) {
      tiers.add(magnitude <= gradeDegrees(gentleGrade) ? 'low'
        : magnitude <= gradeDegrees(standardRampGrade) ? 'mid' : 'high')
    }
  }
  return (Object.keys(slopeTiers) as SlopeTier[]).filter(tier => tiers.has(tier))
}
