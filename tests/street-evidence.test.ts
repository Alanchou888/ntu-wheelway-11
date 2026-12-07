import { describe, expect, it } from 'vitest'
import { inStreetReviewArea, roadEvidence, streetEvidenceDistance, streetEvidenceRadiusM, streetMapPoints } from '../src/street-evidence'
import type { StreetReviewFocus, StreetReviewPoint } from '../src/street-evidence'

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

  it('orders street imagery by route direction and excludes distant points', () => {
    const west = [121.537, 25.0184] as const
    const east = [121.54, 25.0184] as const
    const point = (id: string, longitude: number, latitude: number): StreetReviewPoint => ({
      id, coordinate: [longitude, latitude], name: id, kind: 'issue',
      links: [`https://www.mapillary.com/app/?pKey=${id}`], table: 'issues-2', row: 3,
    })
    const points = [point('20001', 121.5398, west[1]), point('20002', 121.5372, west[1]), point('20003', 121.538, 25.03)]
    expect(streetMapPoints(points, [[...west], [...east]]).map(item => item.id)).toEqual(['20002', '20001'])
    expect(streetMapPoints(points, [[...east], [...west]]).map(item => item.id)).toEqual(['20001', '20002'])
    expect(streetMapPoints(points, [[...west]]).map(item => item.id)).toEqual(['20002'])
  })
})
