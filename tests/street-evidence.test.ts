import { describe, expect, it } from 'vitest'
import { inStreetReviewArea, roadEvidence, streetEvidenceDistance, streetEvidenceRadiusM } from '../src/street-evidence'
import type { StreetReviewFocus } from '../src/street-evidence'

describe('street evidence lookup', () => {
  it('finds observations around the entire selected leg', () => {
    const focus: StreetReviewFocus = { name: '水杉道', coordinates: [[121.537, 25.0184], [121.54, 25.0184]] }
    expect(inStreetReviewArea(focus.coordinates[0])).toBe(true)
    expect(inStreetReviewArea([121.55, 25.044])).toBe(false)
    expect(streetEvidenceDistance([121.5371, 25.0185], focus)).toBeLessThan(streetEvidenceRadiusM)
    expect(streetEvidenceDistance([121.5399, 25.0185], focus)).toBeLessThan(streetEvidenceRadiusM)
    expect(streetEvidenceDistance([121.5371, 25.019], focus)).toBeGreaterThan(streetEvidenceRadiusM)
  })

  it('matches roads and linked notes by full workbook identifiers', () => {
    const points = [
      { id: 'N0012', roads: '7-1、8-1' }, { id: 'N0013', roads: '17-1' },
      { id: 'issue-1', reference: 'M0101、N0012' }, { id: 'issue-2', reference: 'N00120' },
    ]
    expect(roadEvidence(points, '7-1').map(point => point.id)).toEqual(['N0012', 'issue-1'])
    expect(roadEvidence(points, '81')).toEqual([])
  })
})
