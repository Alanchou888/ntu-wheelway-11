import { describe, expect, it } from 'vitest'
import { tripProgress } from '../src/trip-progress'
import { planRoutes } from '../src/routing-plan'
import type { RoadWay, RoutingNetwork } from '../src/routing-network'
import type { Coordinate } from '../src/types'

const a: Coordinate = [121.537, 25.018]
const b: Coordinate = [121.538, 25.018]
const c: Coordinate = [121.538, 25.019]
const way: RoadWay = { osmId: 1, nodes: [0, 1], direction: 3, highway: 'footway', name: '東西步道',
  surface: null, smoothness: null, wheelchair: null, inclinePercent: null, widthM: null,
  crossing: false, ramp: false, separateLevel: false }
const network: RoutingNetwork = { version: 1, sourceUrl: 'https://www.openstreetmap.org/',
  nodes: [a, b, c], ways: [way, { ...way, osmId: 2, nodes: [1, 2], name: '南北步道' }],
  bounds: [121.53, 25.01, 121.55, 25.03], license: 'ODbL-1.0', dataAsOf: null, retrievedAt: '2026-12-01' }
const result = planRoutes(network, a, c, 'short')
if (result.status !== 'ok') throw Error('Fixture should route')
const route = result.routes[0]
const fix = (coordinate: Coordinate, accuracyM = 5) => ({ coordinate, accuracyM, timestamp: Date.now() })

describe('GPS route progress', () => {
  it('matches along real edges, decreases remaining distance, and changes legs at the corner', () => {
    const start = tripProgress(route, fix(a))!
    const midpoint = tripProgress(route, fix([121.5375, 25.018]))!
    const later = tripProgress(route, fix([121.538, 25.0185]))!
    expect(start.arrived).toBe(false)
    expect(midpoint.next?.name).toBe('南北步道')
    expect(midpoint.remainingM).toBeLessThan(start.remainingM)
    expect(later.leg.name).toBe('南北步道')
    expect(later.remainingM).toBeLessThan(midpoint.remainingM)
    expect(tripProgress(route, fix(c))?.arrived).toBe(true)
  })
  it('flags off-route GPS and refuses arrival when accuracy is poor', () => {
    expect(tripProgress(route, fix([121.54, 25.0185]))?.offRoute).toBe(true)
    expect(tripProgress(route, fix(c, 100))?.accurate).toBe(false)
    expect(tripProgress(route, fix(c, 100))?.arrived).toBe(false)
  })
  it('handles reversed travel and missing road geometry', () => {
    const reversed = planRoutes(network, c, a, 'short')
    if (reversed.status !== 'ok') throw Error('Reverse fixture should route')
    expect(tripProgress(reversed.routes[0], fix(c))?.arrived).toBe(false)
    expect(tripProgress(reversed.routes[0], fix(a))?.arrived).toBe(true)
    expect(tripProgress({ ...route, legs: [] }, fix(a))).toBeNull()
  })
})
