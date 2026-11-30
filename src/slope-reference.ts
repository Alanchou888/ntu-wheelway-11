export const slopeTiers = {
  low: { label: '坡度較緩', range: '≤ 5%', angleRange: '約 2.86° 以下', color: '#205db6', dashArray: undefined },
  mid: { label: '較陡，推行可能費力', range: '> 5% 至 1:12', angleRange: '約 2.86° 至 4.76°', color: '#98601e', dashArray: '10 4' },
  high: { label: '超過一般坡道基準', range: '> 1:12', angleRange: '約 4.76° 以上', color: '#973628', dashArray: '3 4' },
} as const

export type SlopeTier = keyof typeof slopeTiers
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
