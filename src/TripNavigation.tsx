import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { LocateFixed, Navigation, Square, Volume2 } from 'lucide-react'
import { accuracyLabel, isLiveLocation } from './device-location'
import type { DeviceLocationSession } from './device-location'
import { formatDistance } from './routes'
import { tripProgress } from './trip-progress'
import { routeLegCondition, routeConditionStyles } from './route-showcase'
import type { PlannedRoute } from './routing-plan'

export default function TripNavigation({ route, session, destination, onTripChange }: {
  route: PlannedRoute; session: DeviceLocationSession; destination: string
  onTripChange: (active: boolean, progress?: ReturnType<typeof tripProgress>) => void
}) {
  const location = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot)
  const [active, setActive] = useState(false)
  const [voice, setVoice] = useState(false)
  const previous = useRef<number | undefined>(undefined)
  const owned = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const notify = useRef(onTripChange)
  notify.current = onTripChange
  useEffect(() => () => {
    if (owned.current) { session.stop(); notify.current(false) }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
  }, [session])
  const live = isLiveLocation(location)
  const progress = active && live && location.fix ? tripProgress(route, location.fix, previous.current) : null
  useEffect(() => {
    if (progress?.accurate && !progress.offRoute) previous.current = progress.alongM
    if (active) notify.current(true, progress)
  }, [active, location, route])
  const start = () => {
    owned.current = true
    previous.current = undefined
    setActive(true)
    session.startTrip()
  }
  const end = () => {
    session.stop()
    owned.current = false
    setActive(false)
    notify.current(false)
    setVoice(false)
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    previous.current = undefined
    window.requestAnimationFrame(() => trigger.current?.focus())
  }
  useEffect(() => { if (active) heading.current?.focus() }, [active])

  const currentCondition = progress && routeLegCondition(progress.leg)
  const nextCondition = progress?.next && routeLegCondition(progress.next)
  const condition = currentCondition ?? nextCondition
  const needsRetry = location.status === 'paused' || location.status === 'error' || location.status === 'off'
  const message = location.status === 'requesting' ? location.message || '正在取得裝置位置。'
    : needsRetry ? location.message || '定位已停止，請重新開啟。'
    : !live ? '等待新的定位訊號。'
    : !progress?.accurate ? '定位誤差較大，請先比對地標。'
    : progress.offRoute ? '目前位置偏離所選路線，請比對地圖。'
    : progress.arrived ? `已接近終點：${destination}`
    : `目前第 ${progress.index + 1} 段 · ${progress.leg.name}`
  const instruction = progress?.next ? `約 ${formatDistance(progress.nextM)} 後${progress.turn}，接續${progress.next.name}` : '沿所選路線前往終點。'
  const spoken = active && live && progress?.accurate
    ? progress.offRoute || progress.arrived ? message
      : `${message}。${instruction}`
    : ''
  // Announce a new leg or state. Distance changes alone do not interrupt speech.
  const speechKey = active && progress ? `${progress.index}|${progress.offRoute}|${progress.arrived}|${progress.accurate}` : ''
  const lastSpeech = useRef('')
  useEffect(() => {
    if (!spoken && voice) {
      window.speechSynthesis.cancel()
      lastSpeech.current = ''
    }
    if (!voice || !spoken || lastSpeech.current === speechKey) return
    lastSpeech.current = speechKey
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(spoken)
    utterance.lang = 'zh-TW'
    window.speechSynthesis.speak(utterance)
  }, [voice, spoken, speechKey])

  if (!active) return <button ref={trigger} className="button primary trip-start" type="button" onClick={start}>
    <Navigation size={18} aria-hidden="true" />開始行程
  </button>

  return <section className="trip-navigation" aria-labelledby="trip-navigation-title">
    <h3 id="trip-navigation-title" ref={heading} tabIndex={-1}><Navigation size={18} aria-hidden="true" />前往{destination}</h3>
    <p className="trip-instruction" role="status" aria-live="polite">{message}</p>
    {progress?.accurate && !progress.offRoute && !progress.arrived && <>
      <p>{instruction}</p>
      <div className="trip-metrics"><strong>剩餘約 {formatDistance(progress.remainingM)}</strong><span>約 {Math.max(1, Math.ceil(progress.remainingM / 50))} 分鐘</span></div>
      {condition && <p className={`trip-caution condition-${condition}`}>{currentCondition ? '目前路段' : '下一路段'} · {routeConditionStyles[condition].label}</p>}
    </>}
    {location.fix && <small>定位精度 {accuracyLabel(location.fix.accuracyM)}</small>}
    <div className="trip-actions">
      <button className="button secondary" type="button" onClick={() => needsRetry || !live ? session.startTrip() : session.setFollowing(true)}>
        <LocateFixed size={16} aria-hidden="true" />{needsRetry || !live ? '重新定位' : '跟隨我的位置'}
      </button>
      {'speechSynthesis' in window && <button className="button secondary" type="button" aria-pressed={voice}
        onClick={() => { lastSpeech.current = ''; window.speechSynthesis.cancel(); setVoice(!voice) }}>
        <Volume2 size={18} aria-hidden="true" />語音{voice ? '開' : '關'}
      </button>}
      <button className="button secondary" type="button" onClick={end}><Square size={16} aria-hidden="true" />結束行程</button>
    </div>
  </section>
}
