import { describe, expect, it } from 'vitest'
import { angleTiers, gradeDegrees, gradeTier, standardRampGrade } from '../src/slope-reference'

describe('slope guidance', () => {
  it('compares the exact slope before rounding degrees for display', () => {
    expect(gradeDegrees(5)).toBeCloseTo(2.8624, 4)
    expect(gradeDegrees(standardRampGrade)).toBeCloseTo(4.7636, 4)
    expect([0, 5, 5.0001, standardRampGrade, 8.34, -8.34].map(gradeTier)).toEqual([
      'low', 'low', 'mid', 'mid', 'high', 'high',
    ])
  })

  it('keeps missing slopes unknown and does not average distinct angle readings', () => {
    expect([null, NaN, Infinity].map(gradeTier)).toEqual([null, null, null])
    expect(angleTiers([-7, -5, -6])).toEqual(['high'])
    expect(angleTiers([-4, -5])).toEqual(['mid', 'high'])
    expect(angleTiers([NaN, -90])).toEqual([])
  })
})
