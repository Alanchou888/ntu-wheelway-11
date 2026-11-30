import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { findPlaces, isOfficialCampusPlace, mergeCampusPlaces, parseCampusPlaces, parsePlaceCatalog } from '../src/places'

const readData = (filename: string) => JSON.parse(readFileSync(`public/data/${filename}.json`, 'utf8'))
const official = parseCampusPlaces(readData('ntu-campus-places'))
const base = parsePlaceCatalog(readData('places'))
const merged = mergeCampusPlaces(base.places, official.places)

describe('NTU main campus places', () => {
  it.each([
    ['森林系館', 'AT2042'], ['生命科學大樓', 'AT4031'], ['地理系館', 'AT4018'],
    ['化工館', 'AT2007'], ['共同教室', 'AT2038'], ['M57', 'AT2038'], ['女三舍', 'AT2018'],
    ['水工試驗所', 'AT2043'], ['氣象館', 'AT4019-C'], ['衛生保健中心', 'AT2045'],
    ['生工系', 'AT2036'], ['農經系', 'AT2037'], ['生機系', 'AT3010'], ['園藝暨景觀學系', 'AT2035'],
  ])('finds %s by the campus name or common alias', (query, code) => {
    const match = findPlaces(merged, query, 'building')[0]
    expect(match?.campusCode).toBe(code)
    expect(match?.campusFootprint?.type).toBe('MultiPolygon')
    expect(match?.wheelchair).toBeNull()
    expect(match?.verifiedAt).toBeNull()
  })

  it('includes the main campus building and landmark layers', () => {
    expect(official.places.filter(place => place.category === 'building').length).toBeGreaterThan(300)
    expect(official.places.filter(place => place.campusFootprint).length).toBeGreaterThan(300)
    expect(official.places.some(place => place.name === '農業試驗場' && place.category === 'landmark')).toBe(true)
    expect(official.places.some(place => place.name.includes('水源舍區'))).toBe(false)
  })

  it('keeps existing place links and the two demo route anchors', () => {
    const ids = new Set(merged.map(place => place.id))
    expect(ids.size).toBe(merged.length)
    expect(base.places.every(place => ids.has(place.id))).toBe(true)
    for (const [id, code] of [['library', 'AT3041'], ['boya', 'AT1044']]) {
      const place = merged.find(place => place.id === id)!
      expect(isOfficialCampusPlace(place)).toBe(true)
      expect(place).toMatchObject({ routePlaceId: id, campusCode: code })
      expect(merged.filter(item => item.campusCode === code)).toHaveLength(1)
    }
    expect(merged.filter(isOfficialCampusPlace)).toHaveLength(official.places.length)
  })

  it('rejects out of bounds official coordinates and invalid footprints', () => {
    const outside = readData('ntu-campus-places')
    outside.places[0].coordinate = [0, 0]
    expect(() => parseCampusPlaces(outside)).toThrow()
    const malformed = readData('ntu-campus-places')
    malformed.places[0].campusFootprint = { type: 'MultiPolygon', coordinates: [[[100, 100]]] }
    expect(() => parseCampusPlaces(malformed)).toThrow()
  })
})
