import { useEffect, useRef, useState } from 'react'
import { bearingBetween } from './trip-progress'
import { distance } from './routes'
import type { DeviceFix } from './device-location'

type CompassEvent = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number }

export function useTripHeading(active: boolean, fix: DeviceFix | null) {
  const [compass, setCompass] = useState<number>()
  const [course, setCourse] = useState<number>()
  const anchor = useRef<DeviceFix | null>(null)
  useEffect(() => {
    if (!active) { setCompass(undefined); setCourse(undefined); anchor.current = null; return }
    const update = (raw: Event) => {
      const event = raw as CompassEvent
      const value = event.webkitCompassHeading ?? (event.absolute && event.alpha !== null ? 360 - event.alpha : undefined)
      if (value === undefined) return
      if (!Number.isFinite(value) || (event.webkitCompassAccuracy !== undefined &&
        (event.webkitCompassAccuracy < 0 || event.webkitCompassAccuracy > 30))) { setCompass(undefined); return }
      const angle = (value + (window.screen.orientation?.angle ?? 0)) % 360
      setCompass(previous => previous !== undefined && Math.abs((angle - previous + 540) % 360 - 180) < 5 ? previous : angle)
    }
    window.addEventListener('deviceorientationabsolute', update)
    window.addEventListener('deviceorientation', update)
    return () => {
      window.removeEventListener('deviceorientationabsolute', update)
      window.removeEventListener('deviceorientation', update)
    }
  }, [active])
  useEffect(() => {
    if (!active || !fix || fix.accuracyM > 25) { anchor.current = null; setCourse(undefined); return }
    if (fix.heading !== undefined) setCourse(fix.heading)
    const from = anchor.current
    if (!from || fix.timestamp - from.timestamp > 30_000) {
      anchor.current = fix
      if (fix.heading === undefined) setCourse(undefined)
    } else if (distance(from.coordinate, fix.coordinate) >= Math.max(8, fix.accuracyM, from.accuracyM)) {
      anchor.current = fix
      if (fix.heading === undefined) setCourse(bearingBetween(from.coordinate, fix.coordinate))
    }
  }, [active, fix])
  return { heading: compass ?? course, source: compass !== undefined ? '手機指向' : course !== undefined ? '行進方向' : '等待方向' }
}
