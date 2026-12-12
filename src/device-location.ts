import type { Coordinate } from './types'
import type { RoutingBounds } from './routing-network'
import { distance } from './routes'

export const LOCATION_FRESH_MS = 30_000
export interface DeviceFix { coordinate: Coordinate; accuracyM: number; timestamp: number; heading?: number }
export interface LocationSnapshot {
  status: 'off' | 'requesting' | 'tracking' | 'paused' | 'error'
  fix: DeviceFix | null; following: boolean; message: string; now: number; focusRequest: number
}
type Provider = Pick<Geolocation, 'watchPosition' | 'clearWatch'>

export function parseDeviceFix(position: GeolocationPosition, now: number): DeviceFix {
  const { longitude, latitude, accuracy } = position.coords
  if (![longitude, latitude, accuracy, position.timestamp].every(Number.isFinite) || Math.abs(longitude) > 180 || Math.abs(latitude) > 90 || accuracy < 0 || accuracy > 20_000_000) throw new Error('裝置回傳的位置無法使用，請重新定位。')
  if (position.timestamp > now + 5000 || now - position.timestamp > LOCATION_FRESH_MS) throw new Error('裝置回傳的位置已過期，請重新定位。')
  const heading = position.coords.heading
  return { coordinate: [longitude, latitude], accuracyM: accuracy, timestamp: position.timestamp,
    ...(heading !== null && Number.isFinite(heading) && heading >= 0 && heading < 360 ? { heading } : {}) }
}

export function isLiveLocation(state: LocationSnapshot) {
  return state.status === 'tracking' && !!state.fix && state.now - state.fix.timestamp <= LOCATION_FRESH_MS
}
export function locationStatus(state: LocationSnapshot) {
  if (state.status === 'requesting') return '等待裝置定位'
  if (state.status === 'paused') return '定位已暫停'
  if (state.status === 'error') return '定位暫時無法使用'
  if (state.status === 'off') return '定位未開啟'
  return isLiveLocation(state) ? state.following ? '跟隨我的位置' : '定位已開啟' : '位置待更新'
}
export function accuracyLabel(accuracy: number) {
  return accuracy >= 1000 ? `約 ${(accuracy / 1000).toFixed(1)} 公里` : `約 ${Math.max(1, Math.round(accuracy))} 公尺`
}

/** A page-scoped session. No position is written to storage, URLs or APIs. */
export class DeviceLocationSession {
  private value: LocationSnapshot
  private listeners = new Set<() => void>()
  private watchId: number | null = null
  private generation = 0
  private unusableFixTimeout: { deadline: number; run: () => void } | null = null
  constructor(private provider: Provider | undefined, private secure: boolean, private clock: () => number = Date.now) {
    this.value = { status: 'off', fix: null, following: false, message: '', now: this.clock(), focusRequest: 0 }
  }
  snapshot = () => this.value
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private update(patch: Partial<LocationSnapshot>) {
    this.value = { ...this.value, ...patch, now: this.clock() }
    for (const listener of this.listeners) listener()
  }
  private cancel() {
    this.generation++
    this.unusableFixTimeout = null
    if (this.watchId !== null) this.provider?.clearWatch(this.watchId)
    this.watchId = null
  }
  start = () => this.begin(false)
  startTrip = () => {
    if (this.watchId !== null && isLiveLocation({ ...this.value, now: this.clock() })) this.setFollowing(true)
    else if (this.watchId === null || this.value.status !== 'requesting' || (this.value.fix && !this.unusableFixTimeout)) this.begin(true)
  }
  private begin(keepWatching: boolean) {
    this.cancel()
    if (!this.secure) { this.update({ status: 'error', fix: null, following: false, message: '定位需要安全連線，請使用正式網站的 HTTPS 網址。' }); return }
    if (!this.provider) { this.update({ status: 'error', fix: null, following: false, message: '目前瀏覽器未提供定位，請用手機 Chrome 或 Safari 開啟網站。' }); return }
    this.update({ status: 'requesting', following: true, message: '請在瀏覽器提示中允許位置存取。', focusRequest: this.value.focusRequest + 1 })
    this.watch(this.provider, keepWatching, true)
  }
  private watch(provider: Provider, keepWatching: boolean, highAccuracy: boolean) {
    const generation = this.generation
    let receivedFix = false
    const fail = (message: string, denied = false) => {
      if (generation !== this.generation) return
      this.cancel()
      this.update({ status: 'error', following: false, ...(denied ? { fix: null } : {}), message })
    }
    const timeout = highAccuracy ? 12_000 : 20_000
    const tryApproximate = () => {
      this.cancel()
      this.update({ status: 'requesting', message: '正在改用裝置的約略定位。取得位置後，地圖會顯示誤差範圍。' })
      this.watch(provider, keepWatching, false)
    }
    const noFreshPosition = () => {
      if (generation !== this.generation) return
      if (highAccuracy) tryApproximate()
      else fail('裝置沒有回傳新的位置。地圖仍顯示規劃路線，可用地標比對，或按「重新定位」再試。')
    }
    try {
      const id = provider.watchPosition(position => {
        if (generation !== this.generation) return
        const now = this.clock()
        try {
          const fix = parseDeviceFix(position, now)
          if (this.value.fix && fix.timestamp < this.value.fix.timestamp) return
          receivedFix = true
          this.unusableFixTimeout = null
          this.update({ status: 'tracking', fix, message: '' })
        } catch {
          if (!isLiveLocation({ ...this.value, now })) {
            // Some browsers deliver unusable success callbacks without a matching timeout.
            this.unusableFixTimeout ??= { deadline: now + timeout, run: noFreshPosition }
            this.update({ status: 'requesting', message: '收到的定位資料過舊或無法使用，正在等候新位置。' })
          }
        }
      }, error => {
        if (generation !== this.generation) return
        const temporary = error.code === 2 || error.code === 3
        if (temporary && highAccuracy && !receivedFix) {
          tryApproximate()
          return
        }
        const messages: Record<number, string> = {
          1: '定位權限未開啟。請允許瀏覽器存取位置，也檢查裝置的定位服務是否已為該瀏覽器開啟。',
          2: '裝置目前無法提供位置。請確認系統定位與 Wi-Fi 已開啟，再按重新定位。',
          3: '取得位置逾時。請確認系統定位與網路已開啟，再按重新定位。',
        }
        const message = messages[error.code] ?? '定位暫時無法使用，請稍後重試。'
        if (temporary && (receivedFix || keepWatching)) this.update({
          status: receivedFix ? 'requesting' : 'error',
          message: receivedFix ? '定位訊號暫時中斷，正在等候新位置。' : message,
        })
        else fail(message, error.code === 1)
      }, { enableHighAccuracy: highAccuracy, maximumAge: 0, timeout })
      if (generation === this.generation) this.watchId = id
      else provider.clearWatch(id)
    } catch { fail('瀏覽器無法啟動定位，請檢查位置權限，或用手機 Chrome、Safari 開啟。', true) }
  }

  stop = () => {
    this.cancel()
    this.update({ status: 'off', fix: null, following: false, message: '定位已停止，本頁的位置已清除。' })
  }
  pause = () => {
    if (this.watchId === null && this.value.status !== 'requesting') return
    this.cancel()
    this.update({ status: 'paused', following: false, message: '已暫停取得位置。回到頁面後可按「繼續定位」。' })
  }
  setFollowing = (following: boolean) => {
    if (following && !isLiveLocation({ ...this.value, now: this.clock() })) return
    if (!following && !this.value.following) return
    this.update({ following, ...(following ? { focusRequest: this.value.focusRequest + 1 } : {}) })
  }
  tick = () => {
    const pending = this.unusableFixTimeout
    if (pending && this.clock() >= pending.deadline) pending.run()
    else if (this.value.fix) this.update({})
  }
  release = () => { this.cancel(); this.update({ status: 'off', fix: null, following: false, message: '' }) }
}

/** Planning bounds are separate from GPS availability and road connectivity. */
export function locationRoutingArea(fix: DeviceFix, [west, south, east, north]: RoutingBounds) {
  const [longitude, latitude] = fix.coordinate
  const nearest: Coordinate = [Math.max(west, Math.min(east, longitude)), Math.max(south, Math.min(north, latitude))]
  const offsetM = distance(fix.coordinate, nearest)
  if (offsetM === 0) return 'inside'
  return offsetM <= fix.accuracyM ? 'boundary' : 'outside'
}
