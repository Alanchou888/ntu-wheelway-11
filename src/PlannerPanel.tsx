import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { ArrowDownUp, ArrowLeft, Bookmark, Camera, ChevronDown, Copy, List, LocateFixed, MapPin, Ruler, X } from 'lucide-react'
import { fieldObservation } from './field-observations'
import { reportMeasurementLabels } from './community-model'
import { measurementPrompts, routeMeasurementRequests } from './route-measurement-requests'
import type { RequestedMeasurement } from './route-measurement-requests'
import { findPlaces, isOfficialCampusPlace } from './places'
import { canPlanToPlace, planningPreferences } from './planning-params'
import type { EndpointSlot, PlanEndpoint, PlanRequest, PlanningPreference } from './planning-params'
import { FieldSummary, FieldSymbol } from './PlaceDiscovery'
import { formatDate, formatDistance } from './routes'
import { estimateSpeedKmh, maxSnapM, reportSummary, surfaceLabel } from './routing-plan'
import type { PlannedLeg, PlannedRoute, PlanningResult } from './routing-plan'
import { inRoutingBounds, networkUrl, pilotRoutingBounds } from './routing-network'
import type { RoutingNetwork } from './routing-network'
import type { CatalogPlace } from './types'
import { GradeReading } from './SlopeReference'
import { travelRoles } from './slope-reference'
import type { TravelRole } from './slope-reference'
import { inStreetReviewArea } from './street-evidence'
import { legShowcase, mappedCondition, routePavement, routeShowcase } from './route-showcase'
import { matchPavementFrames, pavementFrames } from './route-street-pavement'
import type { LocatedPavementFrame } from './route-street-pavement'
import RouteEvidencePhotos, { useStreetReviewIndex } from './RouteEvidencePhotos'
import RouteLegConditions from './RouteLegConditions'
import TripNavigation from './TripNavigation'
import type { tripProgress } from './trip-progress'
import { accuracyLabel, isLiveLocation, LOCATION_FRESH_MS } from './device-location'
import type { DeviceLocationSession } from './device-location'
import './planner.css'

function EndpointField({ slot, value, places, onPlace, onMap, onClear }: {
  slot: EndpointSlot; value?: PlanEndpoint; places: CatalogPlace[]
  onPlace: (place: CatalogPlace) => void; onMap: () => void; onClear: () => void
}) {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const from = slot === 'start'
  const label = from ? '起點 A' : '終點 B'
  const [typed, setTyped] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const query = open ? typed : value?.name ?? ''
  const matches = open ? findPlaces(places, query).slice(0, 6) : []
  const choose = (place: CatalogPlace) => { inputRef.current?.focus(); setOpen(false); onPlace(place) }
  return <div className="planner-endpoint" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <div className="planner-input-row">
      <span className={from ? 'planner-pin-a' : 'planner-pin-b'} aria-hidden="true">{from ? 'A' : 'B'}</span>
      <input id={id} ref={inputRef} role="combobox" aria-label={`搜尋${label}`} aria-autocomplete="list" aria-expanded={open}
        aria-controls={open ? `${id}-places` : undefined}
        aria-activedescendant={active >= 0 && matches[active] ? `${id}-place-${active}` : undefined}
        placeholder={`搜尋${label}`} autoComplete="off" value={query}
        onFocus={event => { event.currentTarget.select(); setTyped(value?.name ?? ''); setActive(-1); setOpen(true) }}
        onChange={event => { setTyped(event.target.value); setActive(-1); setOpen(true) }}
        onKeyDown={event => {
          if (event.key === 'Escape' && open) { event.preventDefault(); setOpen(false) }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            if (!open) { setTyped(value?.name ?? ''); setActive(0); setOpen(true); return }
            const direction = event.key === 'ArrowDown' ? 1 : -1
            setActive(n => matches.length ? Math.max(0, Math.min(n + direction, matches.length - 1)) : -1)
          }
          if (event.key === 'Enter' && open && matches.length) {
            event.preventDefault()
            choose(matches[Math.max(0, active)])
          }
        }} />
      {value && <button type="button" className="planner-icon" aria-label={`清除${label}`} title={`清除${label}`} onClick={() => { inputRef.current?.focus(); setTyped(''); setActive(-1); setOpen(true); onClear() }}><X size={17} aria-hidden="true" /></button>}
      <button type="button" className="planner-icon planner-map-pick" aria-label={`用地圖選擇${label}`} title={`用地圖選擇${label}`} onClick={() => { setOpen(false); onMap() }}><MapPin size={18} aria-hidden="true" /></button>
    </div>
    {open && <div className="planner-suggestions">
      <ul id={`${id}-places`} role="listbox" aria-label={`${label}搜尋結果`}>
        {matches.map((place, index) => <li key={place.id} role="presentation">
          <button type="button" role="option" tabIndex={-1} id={`${id}-place-${index}`} aria-selected={active === index}
            onMouseDown={event => event.preventDefault()} onClick={() => choose(place)}>
            <span>{place.name}</span>{place.level && <small>樓層標記 {place.level}</small>}
          </button>
        </li>)}
      </ul>
      {!matches.length && <p role="status">找不到符合的地點。也可以直接在地圖選點。</p>}
    </div>}
  </div>
}

const failures: Record<Exclude<PlanningResult['status'], 'ok'>, string> = {
  'outside-a': '起點 A 在試算區外。請在公館、臺大到大安森林公園一帶選點。',
  'outside-b': '終點 B 在試算區外。請在公館、臺大到大安森林公園一帶選點。',
  'unsnapped-a': `起點 A 的 ${maxSnapM} 公尺內找不到可接入的路網，請改選鄰近的步道或入口。`,
  'unsnapped-b': `終點 B 的 ${maxSnapM} 公尺內找不到可接入的路網，請改選鄰近的步道或入口。`,
  'same-access': '起點和終點接到同一個位置，請選擇不同的起終點。',
  disconnected: '兩點之間沒有可用的連線。路網可能不相通，或受方向、階梯及封閉影響。請試試鄰近的步道或入口。',
}

function RouteCards({ routes, selected, onChoose }: {
  routes: PlannedRoute[]; selected: PlannedRoute; onChoose: (id: string) => void
}) {
  return <ul className="planner-candidates" aria-label="候選路線">
    {routes.map((route, index) => {
      const notes = [
        route.roughM >= 1 && `約 ${formatDistance(route.roughM)} 有不平路面標記`,
        route.reports.length > 0 && `${route.reports.length} 則近期回報`,
        route.teamM >= 1 && `約 ${formatDistance(route.teamM)} 與試走線重疊`,
        route.fieldPointIds.length > 0 && `附近 ${route.fieldPointIds.length} 處實勘點`,
      ].filter(Boolean)
      return <li key={route.id}>
        <button type="button" aria-pressed={route.id === selected.id} onClick={() => onChoose(route.id)}>
          <span className="planner-candidate-title">
            <strong><span className={`legend-line ${route.id === selected.id ? 'planned' : 'alt'}`} aria-hidden="true" />路線 {index + 1}</strong>
            {route.id === selected.id && <span className="planner-selected-label" aria-hidden="true">顯示中</span>}
          </span>
          <span className="planner-candidate-metrics"><strong>{formatDistance(route.distanceM)}</strong><span>約 {route.estimateMinutes} 分鐘</span></span>
          {notes.length > 0 && <small>{notes.join(' · ')}</small>}
        </button>
      </li>
    })}
  </ul>
}

function EvidenceLinks({ ids, onField }: { ids: string[]; onField: (id: string) => void }) {
  const points = ids.flatMap(id => fieldObservation(id) ?? [])
  return points.length ? <ul className="segment-field-links">{points.map(point => <li key={point.id}>
    <button type="button" id={`plan-field-${point.id}`} onClick={() => onField(point.id)}>
      <FieldSymbol kind={point.kind} /><span className="field-link-text"><strong>{point.name}</strong><FieldSummary point={point} /></span>
    </button>
  </li>)}</ul> : null
}

function ShowcaseReading({ children }: { children: ReactNode }) {
  return <span className="planner-showcase-reading"><span className="planner-showcase-badge">展示</span> {children}</span>
}

function LegDetails({ leg, travelRole, street, onReport, onReportLeg, onStreetReview }: {
  travelRole: TravelRole
  street?: LocatedPavementFrame
  leg: PlannedLeg; onReport: (segmentId: string) => void; onReportLeg: (leg: PlannedLeg) => void
  onStreetReview: (leg: PlannedLeg) => void
}) {
  const { way } = leg
  const example = legShowcase(leg, street?.material)
  const inCampus = leg.coordinates.every(inStreetReviewArea)
  const readings = [
    { label: '坡度', actual: way.inclinePercent !== null && <GradeReading grade={way.inclinePercent} role={travelRole} compact />,
      example: example?.slope !== undefined && <GradeReading grade={example.slope} role={travelRole} compact /> },
    { label: '路寬', actual: way.widthM !== null && `${way.widthM} m`, example: example?.width !== undefined && `${example.width} 公分` },
    { label: '路面', actual: way.surface !== null && surfaceLabel(way.surface), example: example?.surface },
    { label: '平整度', actual: mappedCondition(leg), example: example?.smoothness },
  ].filter(reading => reading.actual || reading.example || !inCampus)
  return <div className="planner-leg" id="planner-leg-details">
    <div className="planner-leg-title"><strong>{leg.name}</strong><span>{formatDistance(leg.distanceM)}</span></div>
    {leg.teamSegmentNames.length > 0 && <p className="planner-team-note">此段在圖上與團隊試走線重疊，可對照試走紀錄。</p>}
    {readings.length > 0 && <dl>
      {readings.map(({ label, actual, example }) => <div key={label}>
        <dt>{label}</dt><dd>{actual || (example ? <ShowcaseReading>{example}</ShowcaseReading> : '未知')}</dd>
      </div>)}
    </dl>}
    {(way.ramp || way.crossing) && <p>公開圖資標記為{way.ramp ? '坡道' : '行穿線'}。</p>}
    {street && <p>附近街景 · {street.description} <a href={street.link} target="_blank" rel="noreferrer">看原圖</a></p>}
    {way.wheelchair === 'limited' && <p>公開圖資標記為輪椅通行受限。</p>}
    {leg.reports.length > 0 && <ul className="planner-reports">{leg.reports.map(report =>
      <li key={report.id}><button type="button" onClick={() => onReport(report.segmentId)}>
        <strong>{reportSummary(report)}</strong><span>{report.message}</span>
        {report.measurements && <span>使用者單點量測 · {reportMeasurementLabels(report.measurements).join(' · ')}</span>}
        <small>{report.counts.exists ? '有人確認仍存在' : '待他人確認'}</small>
      </button></li>)}</ul>}
    {!way.separateLevel && <div className="place-evidence-actions">
      {leg.coordinates.some(inStreetReviewArea) && <button type="button" className="button secondary" onClick={() => onStreetReview(leg)} aria-haspopup="dialog"><Camera size={16} aria-hidden="true" />查看沿途街景</button>}
      <button type="button" className="button secondary" onClick={() => onReportLeg(leg)}>回報這一段</button>
    </div>}
    <a href={`https://www.openstreetmap.org/way/${way.osmId}`} target="_blank" rel="noreferrer">查看這段的 OpenStreetMap 資料</a>
  </div>
}

interface Props {
  mobile: boolean
  travelRole: TravelRole; onTravelRole: (role: TravelRole) => void
  plan: PlanRequest; result?: PlanningResult; selected?: PlannedRoute; activeLeg?: PlannedLeg
  network?: RoutingNetwork; networkError: boolean; places: CatalogPlace[]
  reportsNote: string; shareMessage: string; manualLink?: string
  onDeviceStart: (coordinate: PlanEndpoint['coordinate']) => void
  onPlace: (slot: EndpointSlot, place: CatalogPlace) => void
  onMap: (slot: EndpointSlot) => void; onClear: (slot: EndpointSlot) => void
  onSwap: () => void; onPreference: (value: PlanningPreference) => void
  onCandidate: (id: string) => void; onLeg: (id: string) => void; onField: (id: string) => void
  onLocateLeg: (id: string) => void
  locatedLegId: string
  onBack: () => void; onCopy: () => void; onSave: () => void; onReport: (segmentId: string) => void
  onReportLeg: (leg: PlannedLeg, field?: RequestedMeasurement) => void
  onStreetReview: (leg: PlannedLeg) => void
  onRouteEvidence: (route: PlannedRoute) => void
  onRetry: () => void; onDraft: () => void
  locationSession: DeviceLocationSession
  onTripChange: (active: boolean, progress?: ReturnType<typeof tripProgress>) => void
}

export default function PlannerPanel(props: Props) {
  const { plan, network, result, selected, activeLeg, travelRole } = props
  const settingsId = useId()
  const location = useSyncExternalStore(props.locationSession.subscribe, props.locationSession.snapshot, props.locationSession.snapshot)
  const [locatingStart, setLocatingStart] = useState(false)
  const [startLocationNote, setStartLocationNote] = useState('')
  const onDeviceStart = useRef(props.onDeviceStart)
  onDeviceStart.current = props.onDeviceStart
  const useFix = (fix: NonNullable<typeof location.fix>) => {
    if (fix.accuracyM > maxSnapM) {
      setStartLocationNote(`目前定位誤差${accuracyLabel(fix.accuracyM)}。請用地圖選擇你所在的步道作為起點。`)
      return
    }
    setStartLocationNote('')
    onDeviceStart.current(fix.coordinate)
  }
  useEffect(() => {
    if (!locatingStart) return
    if (location.fix && isLiveLocation(location)) {
      setLocatingStart(false)
      useFix(location.fix)
    } else if (location.status === 'error' || location.status === 'paused' || location.status === 'off') {
      setLocatingStart(false)
      setStartLocationNote(location.message || '可在地圖上手動選擇起點。')
    }
  }, [location, locatingStart])
  const locateStart = () => {
    const current = props.locationSession.snapshot()
    if (current.fix && isLiveLocation(current) && Date.now() - current.fix.timestamp <= LOCATION_FRESH_MS) {
      useFix(current.fix)
      return
    }
    setStartLocationNote('')
    setLocatingStart(true)
    if (current.status !== 'requesting') props.locationSession.start()
  }
  const cancelLocationStart = () => {
    setLocatingStart(false)
    setStartLocationNote('')
  }
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const endpointKey = `${plan.start?.coordinate}|${plan.end?.coordinate}`
  const [editingEndpoints, setEditingEndpoints] = useState<string>()
  const mobileResults = props.mobile && !!selected && result?.status === 'ok'
  const compact = mobileResults && editingEndpoints !== endpointKey
  const previousCompact = useRef(compact)
  useEffect(() => {
    if (compact && !previousCompact.current) {
      resultHeading.current?.closest('.panel-main')?.scrollTo({ top: 0 })
      resultHeading.current?.focus({ preventScroll: true })
    }
    previousCompact.current = compact
  }, [compact])
  const routeNumber = selected && result?.status === 'ok' ? result.routes.indexOf(selected) + 1 : 0
  const legIndex = activeLeg && selected ? selected.legs.indexOf(activeLeg) : -1
  const requests = useMemo(() => selected ? routeMeasurementRequests(selected.legs) : [], [selected])
  const showcase = useMemo(() => selected ? routeShowcase(selected) : undefined, [selected])
  const pavement = useMemo(() => selected ? routePavement(selected) : undefined, [selected])
  const inCampus = selected?.coordinates.every(inStreetReviewArea)
  const hasCampusStreetReview = selected?.coordinates.some(inStreetReviewArea)
  const { index: streetIndex, failed: streetFailed } = useStreetReviewIndex(!!hasCampusStreetReview)
  const frames = useMemo(() => streetIndex ? pavementFrames(streetIndex) : [], [streetIndex])
  const street = useMemo(() => matchPavementFrames(selected?.legs ?? [], frames), [selected, frames])
  const buildings = useMemo(() => props.places.filter(place => place.category === 'building' && isOfficialCampusPlace(place)), [props.places])
  const bounds = network?.bounds ?? pilotRoutingBounds
  const places = useMemo(() => props.places.filter(place => canPlanToPlace(place) && inRoutingBounds(place.coordinate,bounds)), [props.places,bounds])
  return <section className={compact ? 'planner-panel planner-compact' : 'planner-panel'} aria-labelledby="panel-heading">
    {!mobileResults && <button className="back-link" type="button" onClick={props.onBack}><ArrowLeft size={16} aria-hidden="true" />返回地圖</button>}
    <h1 id="panel-heading" ref={resultHeading} tabIndex={-1}>{mobileResults ? '規劃結果' : '路線規劃'}</h1>
    {mobileResults && <button className="planner-settings-toggle" type="button"
      aria-expanded={!compact} aria-controls={settingsId} onClick={() => setEditingEndpoints(compact ? endpointKey : undefined)}>
      <span title={`${plan.start?.name} → ${plan.end?.name}`}>{plan.start?.name} → {plan.end?.name}</span>
      <strong>{compact ? '修改' : '收合'}</strong>
    </button>}
    <div id={settingsId} hidden={compact}>
    <p className="planner-source-note">試算區涵蓋公館、臺大到大安森林公園一帶。</p>
    <div className="planner-endpoints">
      {(['start', 'end'] as const).map(slot => <EndpointField key={slot}
        slot={slot} value={plan[slot]} places={places} onPlace={place => { if (slot === 'start') cancelLocationStart(); props.onPlace(slot, place) }}
        onMap={() => { if (slot === 'start') cancelLocationStart(); props.onMap(slot) }} onClear={() => { if (slot === 'start') cancelLocationStart(); props.onClear(slot) }} />)}
      <button type="button" className="planner-icon planner-swap" aria-label="交換起點與終點" title="交換起點與終點"
        disabled={!plan.start && !plan.end} onClick={() => { cancelLocationStart(); props.onSwap() }}><ArrowDownUp size={19} aria-hidden="true" /></button>
    </div>
    <button type="button" className="button secondary" onClick={locatingStart ? cancelLocationStart : locateStart}>
      <LocateFixed size={16} aria-hidden="true" />{locatingStart ? '取消設定定位起點' : '用我的位置當起點'}
    </button>
    {(locatingStart || startLocationNote) && <p className="planner-source-note" role="status">
      {locatingStart ? location.message || '正在等候新的定位。也可在地圖上選起點。' : startLocationNote}
    </p>}
    <label className="planner-preference">通行身分
      <select value={travelRole} onChange={event => props.onTravelRole(event.target.value as TravelRole)}>
        {Object.entries(travelRoles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <label className="planner-preference">選路偏好
      <select value={plan.preference} onChange={event => props.onPreference(event.target.value as PlanningPreference)}>
        {Object.entries(planningPreferences).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    </div>
    {props.networkError ? <div className="planner-message" role="alert">
      <p>路網資料暫時無法載入。地圖與原有試走路線仍可查看。</p>
      <button type="button" className="button secondary" onClick={props.onRetry}>重新載入路網</button>
    </div> : !network ? <p className="planner-message" role="status">載入步行路網中…</p> : !result
      ? <p className="planner-message">選好起終點後，地圖會自動算出路線。</p>
      : result.status !== 'ok' ? <p className="planner-message" role="alert">{failures[result.status]}</p> : selected && <>
        <TripNavigation key={`trip-${selected.id}-${endpointKey}`} route={selected} session={props.locationSession}
          destination={plan.end?.name ?? '終點 B'} onTripChange={props.onTripChange} />
        {mobileResults ? <>
          <div className="planner-current-route" aria-live="polite">
            <div><strong>路線 {routeNumber}</strong><span><strong>{formatDistance(selected.distanceM)}</strong> 約 {selected.estimateMinutes} 分鐘</span></div>
            {selected.reports.length > 0 ? <p>{selected.reports.length} 則近期路況回報</p>
              : selected.roughM >= 1 ? <p>約 {formatDistance(selected.roughM)} 有不平路面標記</p>
              : selected.fieldPointIds.length > 0 ? <p>附近 {selected.fieldPointIds.length} 處實勘點
                {selected.teamM >= 1 && ` · 約 ${formatDistance(selected.teamM)} 與試走線重疊`}</p>
              : selected.teamM >= 1 ? <p>約 {formatDistance(selected.teamM)} 與試走線重疊</p> : null}
          </div>
          {result.routes.length > 1 && <details className="planner-details planner-compare">
            <summary><span><List size={16} aria-hidden="true" />比較 {result.routes.length} 條路線</span><ChevronDown size={15} aria-hidden="true" /></summary>
            <RouteCards routes={result.routes} selected={selected} onChoose={props.onCandidate} />
          </details>}
        </> : <>
          <h2>規劃結果</h2>
          <RouteCards routes={result.routes} selected={selected} onChoose={props.onCandidate} />
        </>}
        <h2>沿途路況</h2>
        {selected.reports.length>0 && <ul className="planner-reports" aria-label="沿途近期路況">
          {selected.reports.slice(0,3).map(report=><li key={report.id}><button type="button" onClick={()=>props.onReport(report.segmentId)}>
            <strong>{reportSummary(report)}</strong><span>{report.message}</span>
          </button></li>)}
        </ul>}
        <dl className="planner-route-metrics">
          {selected.markedSlopeMax !== null || showcase?.slope !== undefined || !inCampus ? <div>
            <dt>{selected.markedSlopeMax === null && showcase?.slope !== undefined ? '最大坡度' : '圖資標記最大坡度'}</dt>
            <dd>{selected.markedSlopeMax === null && showcase?.slope !== undefined
              ? <ShowcaseReading><GradeReading grade={showcase.slope} role={travelRole} compact /></ShowcaseReading>
              : <GradeReading grade={selected.markedSlopeMax} role={travelRole} compact />}</dd>
          </div> : null}
          {selected.markedWidthMin !== null || showcase?.width !== undefined || !inCampus ? <div>
            <dt>{selected.markedWidthMin === null && showcase?.width !== undefined ? '最窄路寬' : '圖資標記最窄路寬'}</dt>
            <dd>{selected.markedWidthMin !== null ? `${selected.markedWidthMin} m` : showcase?.width !== undefined
              ? <ShowcaseReading>{showcase.width} 公分</ShowcaseReading> : '未知'}</dd>
          </div> : null}
          {pavement && (pavement.materials || pavement.exampleMaterials) && <div>
            <dt>{pavement.materials ? '圖資標記材質' : '路面材質'}</dt>
            <dd>{pavement.materials || <ShowcaseReading>{pavement.exampleMaterials}</ShowcaseReading>}</dd>
          </div>}
          {pavement && (pavement.condition || pavement.exampleCondition) && <div>
            <dt>{pavement.condition ? '圖資標記路況' : '路面狀況'}</dt>
            <dd>{pavement.condition || <ShowcaseReading>{pavement.exampleCondition}</ShowcaseReading>}</dd>
          </div>}
        </dl>
        <div className="planner-route-notes">
          {selected.teamM > 0 && <p>約 {formatDistance(selected.teamM)} 與團隊試走線重疊。</p>}
          {props.reportsNote && <p>{props.reportsNote}</p>}
        </div>
        {hasCampusStreetReview && <RouteLegConditions key={`conditions-${selected.id}`} legs={selected.legs} buildings={buildings} street={street}
          role={travelRole} activeId={props.locatedLegId} onLocate={props.onLocateLeg} onField={props.onField} />}
        {hasCampusStreetReview && <RouteEvidencePhotos key={`photos-${selected.id}`} coordinates={selected.coordinates} places={props.places}
          onField={props.onField} index={streetIndex} failed={streetFailed} />}
        {hasCampusStreetReview && <div className="place-evidence-actions">
          <button type="button" className="button secondary" onClick={()=>props.onRouteEvidence(selected)} aria-haspopup="dialog"><Camera size={16} aria-hidden="true" />查看街景點位</button>
        </div>}
        {selected.fieldPointIds.length > 0 && <details className="planner-details">
          <summary><span><Camera size={16} aria-hidden="true" />沿途實勘點與照片（{selected.fieldPointIds.length}）</span><ChevronDown size={15} aria-hidden="true" /></summary>
          <p className="planner-source-note">這些實勘點在路線附近，點開可看現場量測和照片。</p>
          <EvidenceLinks ids={selected.fieldPointIds} onField={props.onField} />
        </details>}
        <details className="planner-details" id="planner-leg-details-panel">
          <summary><span><List size={16} aria-hidden="true" />逐段查看</span><ChevronDown size={15} aria-hidden="true" /></summary>
          <label className="planner-leg-select">路段
            <select value={activeLeg?.id ?? ''} onChange={event => props.onLeg(event.target.value)}>
              {selected.legs.map((leg, index) => <option key={leg.id} value={leg.id}>第 {index + 1} 段 · {leg.name} · {formatDistance(leg.distanceM)}</option>)}
            </select>
          </label>
          {activeLeg && legIndex >= 0 && <LegDetails leg={activeLeg} travelRole={travelRole} street={street.get(activeLeg.id)} onReport={props.onReport} onReportLeg={props.onReportLeg} onStreetReview={props.onStreetReview} />}
        </details>
        {requests.length > 0 && <details className="planner-details planner-measurement-requests">
          <summary><span><Ruler size={16} aria-hidden="true" />幫忙補資料（{requests.length}）</span><ChevronDown size={15} aria-hidden="true" /></summary>
          <p>如果你正好經過，可以補上量測或現場觀察。</p>
          <ul>{requests.map(({ leg, field, reason }) => <li key={leg.id} data-road-id={leg.way.osmId}>
            <div><strong>第 {selected.legs.indexOf(leg) + 1} 段 · {leg.name}</strong><span>{reason}</span></div>
            <button type="button" className="button secondary" onClick={() => props.onReportLeg(leg, field)}>{measurementPrompts[field]}</button>
          </li>)}</ul>
        </details>}
        {!plan.start?.deviceLocation && !plan.end?.deviceLocation && <div className="planner-actions">
          <button type="button" className="button secondary" onClick={props.onCopy}><Copy size={16} aria-hidden="true" />分享</button>
          <button type="button" className="button secondary" onClick={props.onSave}><Bookmark size={16} aria-hidden="true" />收藏</button>
        </div>}
        {props.shareMessage && <p className="planner-message" role="status">{props.shareMessage}</p>}
        {props.manualLink && <input className="copy-fallback" aria-label="路線分享連結" readOnly value={props.manualLink} onFocus={event => event.target.select()} />}
        <button type="button" className="button plain planner-draft-link" onClick={props.onDraft}>記錄沿途實勘</button>
        <details className="planner-details">
          <summary>距離與時間怎麼算<ChevronDown size={15} aria-hidden="true" /></summary>
          <div className="planner-route-notes">
            {result.access.some(access => access.offsetM >= 2) && <p>
              {result.access.map((access, i) => access.offsetM >= 2 ? `${i ? 'B' : 'A'} 接入點距選點 ${formatDistance(access.offsetM)}` : null).filter(Boolean).join('，')}。
            </p>}
            <p>距離從圖上的路網接入點起算。時間以 {estimateSpeedKmh} km/h 估算。已知禁止通行、階梯與封閉路段排除。未有通行標記的路段可參與試算，實際路況仍待確認。</p>
          </div>
        </details>
      </>}
    {network && <p className="planner-copyright"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap 貢獻者</a>
      {' · '}<a href={networkUrl} download>路網快照</a> · {formatDate(network.dataAsOf ?? network.retrievedAt)}</p>}
  </section>
}
