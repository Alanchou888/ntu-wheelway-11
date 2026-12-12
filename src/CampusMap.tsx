import { useEffect, useMemo, useRef, useState } from 'react'
import {createPortal} from 'react-dom'
import L from 'leaflet'
import '@tomickigrzegorz/leaflet-rotate'
import { Compass } from 'lucide-react'
import { useTripHeading } from './trip-heading'
import type { tripProgress } from './trip-progress'
import { Layers3, MapPin, Minus, Plus, Scan, X, CloudOff } from 'lucide-react'
import type { Campus, CatalogCategory, CatalogPlace, Coordinate, MapTheme, Mode, Route, Screen } from './types'
import { bottlenecks, lineMidpoint, routeCoordinates } from './routes'
import { categories, reportState } from './community-model'
import type { CommunityReport, CommunitySegment } from './community-model'
import { isLiveLocation } from './device-location'
import type { DeviceLocationSession } from './device-location'
import { useDeviceLocation } from './useDeviceLocation'
import LocationControls from './LocationControls'
import {categoryLabels,findPlaces,isOfficialCampusPlace,isTaipeiCityPlace} from './places'
import { reportMatchesSegment, slopeStyle } from './road-conditions'
import { mapThemes, ThemeChooser, ThemeLegend } from './MapThemes'
import { groupFieldMarkers } from './field-marker-groups'
import { fieldKinds, fieldObservation } from './field-observations'
import { drawPlannerMap } from './planner-map'
import { routeConditionStyles } from './route-showcase'
import { isCoordinate } from './routing-network'
import type { PlannerMapOverlay } from './planner-map'
import { streetCoverageColors, streetCoverageLabels, streetReviewDataRoot } from './street-evidence'
import type { StreetCoverage, StreetReviewPoint } from './street-evidence'
import { streetPointLabel } from './StreetMapPanel'
import { conditionIcon, drawLegendExamples, legendExamples } from './map-legend-examples'

interface Props {
  campus: Campus; routes: Route[]; selectedId: string; segmentId: string; mode: Mode; screen: Screen
  onSelectRoute: (id: string) => void; onSelectSegment: (id: string) => void
  pickingEntrance?: boolean; onPickEntrance?: (coordinate: Coordinate) => void
  layoutKey?: string; onMapDrag?: () => void
  mapObscured?: boolean
  preview?: { coordinate: Coordinate; following: boolean; reducedMotion: boolean; playing?: boolean }
  communityReports?: CommunityReport[]; communitySegments?: CommunitySegment[]; onSelectCommunity?: (segmentId:string)=>void
  communityPicker?: { error: string; onPick: (point: Coordinate) => void; onCancel: () => void }
  onLocationActivity?:()=>void; locationSession?:DeviceLocationSession
  trip?: { progress?: ReturnType<typeof tripProgress> }
  catalogPlaces?:CatalogPlace[];catalogCategory?:CatalogCategory;catalogQuery?:string;selectedPlaceId?:string;discoveryActive?:boolean
  onSelectPlace?:(id:string)=>void;onReturnRoutes?:()=>void
  placeGroupIds?: string[]; onSelectPlaceGroup?: (ids: string[], category: 'field' | 'building') => void
  mapTheme?:MapTheme;onThemeChange?:(theme:MapTheme)=>void
  communityFocus?:{coordinate:Coordinate;request:number}
  planner?: PlannerMapOverlay
  plannerPickError?: string
  onCancelPlannerPick?: () => void
  street?: { points: StreetReviewPoint[]; selected?: StreetReviewPoint; onSelect: (point: StreetReviewPoint) => void; onCenter: (point: Coordinate) => void }
}
const latlng = (p: Coordinate): L.LatLngTuple => [p[1], p[0]]
const placeGroupIncludes = (place: CatalogPlace, ids?: string[]) => !ids || ids.includes(place.id)
export const colors = { 'walk-out': '#205db6', 'walk-back': '#985a23', gentle: '#205db6', direct: '#985a23', survey: '#205db6' }

export default function CampusMap(props: Props) {
  const device = useDeviceLocation(props.locationSession)
  const tripActive = !!props.trip
  const tripLive = tripActive && isLiveLocation(device.state)
  const { heading, source: headingSource } = useTripHeading(tripActive, tripLive ? device.state.fix : null)
  const [orientation, setOrientation] = useState<'heading' | 'north' | 'south'>('heading')
  const [showCompass, setShowCompass] = useState(false)
  const reducedMotion = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const locationActions=useRef(device)
  locationActions.current=device
  const rootRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const routesRef = useRef<L.LayerGroup | null>(null)
  const facilitiesRef = useRef<L.LayerGroup | null>(null)
  const communityRef = useRef<L.LayerGroup | null>(null)
  const placesRef=useRef<L.LayerGroup|null>(null)
  const buildingClicksRef=useRef<L.LayerGroup|null>(null)
  const wmsRef = useRef<L.TileLayer.WMS | null>(null)
  const previewRef = useRef<L.Marker | null>(null)
  const ownMarkerRef=useRef<L.Marker|null>(null)
  const accuracyRef=useRef<L.Circle|null>(null)
  const ownFocusRef=useRef(0)
  const tripZoomUntil=useRef(0)
  const tripLine = useRef<L.Polyline | null>(null)
  const fittedView = useRef('')
  const inspectedSegment = useRef('')
  const actions = useRef(props)
  actions.current = props
  const layerButton=useRef<HTMLButtonElement>(null)
  const layerPanel = useRef<HTMLDivElement>(null)
  const [layersOpen, setLayersOpen] = useState(false)
  const [showLegendExamples, setShowLegendExamples] = useState(false)
  const [exampleRequest, setExampleRequest] = useState<string>()
  const exampleMarkers = useRef<Map<string, L.Marker> | null>(null)
  const [showStreetCoverage, setShowStreetCoverage] = useState(false)
  const [streetCoverageError, setStreetCoverageError] = useState(false)
  useEffect(()=>{if(!layersOpen)return;const close=(event:KeyboardEvent)=>{if(event.key==='Escape'){setLayersOpen(false);layerButton.current?.focus()}};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[layersOpen])
  useEffect(() => {
    if (props.mapObscured) setLayersOpen(false)
    else if (layersOpen) layerPanel.current?.querySelector('button')?.focus({ preventScroll: true })
  }, [layersOpen, props.mapObscured])
  const [showCampus, setShowCampus] = useState(true)
  const [showRamps, setShowRamps] = useState(false)
  const [showCommunity, setShowCommunity] = useState(true)
  const [baseError, setBaseError] = useState(false)
  const [campusError, setCampusError] = useState(false)
  const [zoom,setZoom]=useState(17)
  const [viewRevision,setViewRevision]=useState(0)
  const theme=props.mapTheme??'routes'
  const showFacilities=theme==='facilities'||(theme==='routes'&&showRamps)
  const catalogMatches=useMemo(() => {
    const matches = props.catalogPlaces ? findPlaces(props.catalogPlaces, props.catalogQuery, props.catalogCategory) : []
    return matches.filter(place => placeGroupIncludes(place, props.placeGroupIds))
  },[props.catalogPlaces,props.catalogQuery,props.catalogCategory,props.placeGroupIds])
  const showWalkedPoints = props.mode === 'demo' && props.routes.some(route => route.walked)
  const simulatedSlopes = props.routes.some(route => route.kind === 'demo' && !route.walked)
  const viewingFieldPoints = props.catalogCategory === 'field' ||
    props.catalogPlaces?.some(place => place.id === props.selectedPlaceId && place.category === 'field')
  const hideRouteLines = props.discoveryActive && !(showWalkedPoints && viewingFieldPoints)
  const geometryKey = useMemo(() => JSON.stringify(props.routes.map(routeCoordinates)), [props.routes])
  const overviewRouteId = ['detail', 'confirm', 'editor'].includes(props.screen) ? props.selectedId : ''
  const mapPicking = props.communityPicker ? 'report' : props.planner?.picking
  const canShowExamples = props.screen !== 'editor' && !mapPicking && !props.pickingEntrance && !tripActive && !props.street
  const mapPick = useRef<HTMLButtonElement>(null)
  const plannerFitKey = props.planner
    ? `plan|${props.planner.selectedId ?? ''}|${props.planner.plan.start?.coordinate ?? ''}|${props.planner.plan.end?.coordinate ?? ''}`
    : ''
  const fitKey = plannerFitKey || `${theme}|${overviewRouteId}|${geometryKey}`

  const visiblePadding = () => {
    const rect = rootRef.current!.getBoundingClientRect()
    const workspace = rootRef.current?.closest('.route-workspace')
    const sheet = workspace?.querySelector('.map-sheet')?.getBoundingClientRect()
    const dock = workspace?.querySelector('.experience-dock')?.getBoundingClientRect()
    const mobile = window.matchMedia('(max-width: 760px), (max-height: 540px) and (max-width: 1000px)').matches
    const left = sheet && !mobile ? Math.max(24, sheet.right - rect.left + 24) : 24
    const bottom = sheet && mobile ? rect.bottom - sheet.top + 24 : dock ? rect.bottom - dock.top + 24 : 66
    const right = mobile ? 24 : 76
    const toolbar = workspace?.querySelector('.map-actions')?.getBoundingClientRect()
    const top = mobile ? Math.max(28, (toolbar?.height ? toolbar.bottom - rect.top + 24 : 28)) : 78
    return { mobile, topLeft: [left, top] as L.PointTuple, bottomRight: [right, bottom] as L.PointTuple,
      usable: rect.width - left - right > 100 && rect.height - bottom - top > 44 }
  }

  const focusMyLocation = (resetZoom=false) => {
    const map=mapRef.current, current=locationActions.current.state
    if(!map||!current.fix||!isLiveLocation(current))return
    const padding=visiblePadding()
    if (resetZoom && padding.usable && current.fix.accuracyM > 100) {
      map.fitBounds(L.latLng(latlng(current.fix.coordinate)).toBounds(current.fix.accuracyM * 2), {
        maxZoom: 17, paddingTopLeft: padding.topLeft, paddingBottomRight: padding.bottomRight, animate: false,
      })
      return
    }
    if(resetZoom && actions.current.trip && padding.usable) {
      const zoom = 19
      const point = map.project(latlng(current.fix.coordinate), zoom)
      const offset = L.point((padding.topLeft[0] - padding.bottomRight[0]) / 2,
        (padding.topLeft[1] - padding.bottomRight[1]) / 2 + 20)
      const center = map.unproject(point.subtract(offset), zoom)
      if (reducedMotion) map.setView(center, zoom, { animate: false })
      else { tripZoomUntil.current = performance.now() + 700; map.flyTo(center, zoom, { duration: .65 }) }
      return
    }
    if(resetZoom){
      const position = latlng(current.fix.coordinate)
      if (!padding.usable) map.setView(position, 17, { animate: false })
      else {
        const shift = L.point(padding.topLeft).subtract(L.point(padding.bottomRight)).divideBy(2)
        map.setView(map.unproject(map.project(position, 17).subtract(shift), 17), 17, { animate: false })
      }
      return
    }
    if (actions.current.trip && performance.now() < tripZoomUntil.current) return
    if(padding.usable)map.panInside(latlng(current.fix.coordinate),{paddingTopLeft:padding.topLeft,paddingBottomRight:padding.bottomRight,animate:false})
  }

  const focusPlace=(fitResults = true)=>{
    const map=mapRef.current,current=actions.current
    if(!map||!current.discoveryActive||!current.catalogPlaces)return false
    const place=current.catalogPlaces.find(p=>p.id===current.selectedPlaceId)
    const points=place?[place]:fitResults ? findPlaces(current.catalogPlaces,current.catalogQuery,current.catalogCategory)
      .filter(point => placeGroupIncludes(point, current.placeGroupIds)) : []
    if(!points.length)return false
    const padding=visiblePadding()
    if(!padding.usable)return false
    if(place)map.panInside(latlng(place.coordinate),{paddingTopLeft:padding.topLeft,paddingBottomRight:padding.bottomRight,animate:false})
    else map.fitBounds(L.latLngBounds(points.map(p=>latlng(p.coordinate))),{paddingTopLeft:padding.topLeft,paddingBottomRight:padding.bottomRight,maxZoom:18,animate:false})
    return true
  }
  const fitRoutes = () => {
    const map = mapRef.current
    if (!map) return
    const current = actions.current
    if(current.mapTheme==='facilities'&&!current.discoveryActive){
      const points=current.catalogPlaces?.filter(place=>place.category!=='building'&&place.category!=='landmark')??[]
      const padding=visiblePadding()
      if(points.length&&padding.usable){map.fitBounds(L.latLngBounds(points.map(place=>latlng(place.coordinate))),{paddingTopLeft:padding.topLeft,paddingBottomRight:padding.bottomRight,maxZoom:18,animate:false});return}
    }
    const route = ['detail', 'confirm', 'editor'].includes(current.screen) ? current.routes.find(item => item.id === current.selectedId) : undefined
    const planned = current.planner?.routes.find(candidate => candidate.id === current.planner?.selectedId)
    const pins = [current.planner?.plan.start, current.planner?.plan.end].flatMap(endpoint => endpoint ? [endpoint.coordinate] : [])
    const points = planned ? [...planned.coordinates, ...pins] : pins.length ? pins : route ? routeCoordinates(route) : current.routes.flatMap(routeCoordinates)
    const padding = visiblePadding()
    const options = padding.usable ? { paddingTopLeft: padding.topLeft, paddingBottomRight: padding.bottomRight } : { padding: [35, 40] as L.PointTuple }
    if (points.length) map.fitBounds(L.latLngBounds(points.map(latlng)), { ...options, maxZoom: 18, animate: false })
    else {
      map.fitBounds([[25.0108,121.5329],[25.0223,121.5488]], { ...options, maxZoom: 18, animate: false })
      if (padding.mobile && padding.usable && current.screen === 'compare' && !current.planner) {
        map.setZoom(Math.min(18, Math.max(16, map.getZoom() + 1)), { animate: false })
      }
    }
  }

  useEffect(() => {
    if (!rootRef.current) return
    const map = L.map(rootRef.current, { zoomControl: false, minZoom: 11, maxZoom: 20, scrollWheelZoom: true,
      attributionControl: true, rotate: true, rotateControl: false, touchRotate: false }).setView([25.0182, 121.5386], 17)
    mapRef.current = map
    fittedView.current = ''
    inspectedSegment.current = ''
    map.on('zoomend',()=>setZoom(map.getZoom()))
    map.on('moveend',()=>setViewRevision(value=>value+1))
    map.on('dragstart', () => {locationActions.current.session.setFollowing(false);actions.current.onMapDrag?.()})
    map.on('click', (event: L.LeafletMouseEvent) => {
      const point: Coordinate = [event.latlng.lng, event.latlng.lat]
      if (actions.current.communityPicker) actions.current.communityPicker.onPick(point)
      else if (actions.current.planner?.picking) actions.current.planner.onPick(point)
      else if (actions.current.pickingEntrance) actions.current.onPickEntrance?.(point)
    })
    L.control.zoom({ position: 'bottomright' }).addTo(map)
    map.attributionControl.setPrefix(false)
    const base = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxNativeZoom: 19, maxZoom: 20, className: 'base-tiles',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map)
    base.on('tileerror', () => setBaseError(true))
    // Keep a small attributed vector backdrop usable when external tiles fail.
    const rotatedPanes = map.getPane('overlayPane')?.parentElement ?? undefined
    const pane = map.createPane('campusContext', rotatedPanes)
    pane.style.zIndex = '210'
    pane.style.pointerEvents = 'none'
    map.createPane('campusBuildings', rotatedPanes).style.zIndex = '370'
    map.createPane('streetCoverage', rotatedPanes).style.zIndex = '390'
    if (props.campus.context) {
      L.geoJSON(props.campus.context, {
        pane: 'campusContext', interactive: false,
        style: feature => {
          const kind = feature?.properties?.kind
          if (kind === 'road') return { color: '#fffdf8', opacity: .74, weight: 5, fillOpacity: .1 }
          if (kind === 'green') return { color: '#b8cfaa', weight: 1, fillColor: '#c5d8b8', fillOpacity: .35, opacity: .4 }
          if (kind === 'water') return { color: '#93bdc3', weight: 1, fillColor: '#a8cdd0', fillOpacity: .6 }
          return { color: '#b7c3bc', weight: 1, fillColor: '#d7dfd6', fillOpacity: .38, opacity: .6 }
        },
      }).addTo(map)
    }
    wmsRef.current = L.tileLayer.wms('https://map.ntu.edu.tw/geoNtuPublic/wms', {
      layers: 'gis:building_incamp,gis:ntu_road', format: 'image/png', transparent: true,
      bounds: L.latLngBounds([25.009, 121.529], [25.025, 121.549]),
      version: '1.1.1', opacity: .26, maxZoom: 20, attribution: '<a href="https://map.ntu.edu.tw/" target="_blank" rel="noopener noreferrer">臺大校園 WMS</a>',
    })
    wmsRef.current.on('tileerror', () => setCampusError(true))
    routesRef.current = L.layerGroup().addTo(map)
    facilitiesRef.current = L.layerGroup().addTo(map)
    communityRef.current = L.layerGroup().addTo(map)
    placesRef.current=L.layerGroup().addTo(map)
    buildingClicksRef.current=L.layerGroup().addTo(map)
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: true, debounceMoveend: true }))
    observer.observe(rootRef.current)
    return () => { observer.disconnect(); map.remove(); mapRef.current = null; routesRef.current = null; facilitiesRef.current = null; wmsRef.current = null; previewRef.current = null; ownMarkerRef.current=null;accuracyRef.current=null;ownFocusRef.current=0;placesRef.current=null;buildingClicksRef.current=null }
  }, [props.campus])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !showLegendExamples || !canShowExamples) return
    const { layer, markers } = drawLegendExamples(map, id => actions.current.onSelectPlace?.(id))
    exampleMarkers.current = markers
    return () => { layer.remove(); exampleMarkers.current = null }
  }, [showLegendExamples, canShowExamples, props.campus])

  useEffect(() => {
    if (!exampleRequest) return
    const map = mapRef.current
    const marker = exampleMarkers.current?.get(exampleRequest)
    setExampleRequest(undefined)
    if (!map || !marker) return
    const padding = visiblePadding()
    const zoom = Math.max(19, map.getZoom())
    const point = marker.getLatLng()
    const shift = L.point(padding.topLeft).subtract(L.point(padding.bottomRight)).divideBy(2)
    if (padding.mobile) shift.y += 45
    const center = padding.usable ? map.unproject(map.project(point, zoom).subtract(shift), zoom) : point
    map.setView(center, zoom, { animate: false })
    marker.openPopup()
  }, [exampleRequest])

  const streetActive = !!props.street
  const panningToStreetPoint = useRef(false)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !streetActive) return
    const reportCenter = () => {
      if (panningToStreetPoint.current) return
      const padding = visiblePadding()
      const size = map.getSize()
      const center = padding.usable ? map.containerPointToLatLng([
        (size.x + padding.topLeft[0] - padding.bottomRight[0]) / 2,
        (size.y + padding.topLeft[1] - padding.bottomRight[1]) / 2,
      ]) : map.getCenter()
      actions.current.street?.onCenter([center.lng, center.lat])
    }
    reportCenter()
    map.on('moveend', reportCenter)
    return () => { map.off('moveend', reportCenter) }
  }, [streetActive, props.campus])

  const streetPoints = props.street?.points
  const selectedStreetPoint = props.street?.selected
  useEffect(() => {
    const map = mapRef.current
    if (!map || !streetPoints) return
    const layer = L.layerGroup().addTo(map)
    for (const [index, point] of streetPoints.entries()) {
      const active = selectedStreetPoint?.id === point.id
      const marker = L.marker(latlng(point.coordinate), {
        icon: L.divIcon({ className: `street-map-marker${active ? ' active' : ''}`, html: String(index + 1), iconSize: [34, 34] }),
        title: `街景 ${index + 1}，${streetPointLabel(point)}`,
        zIndexOffset: active ? 1500 : 1000,
      }).on('click', () => actions.current.street?.onSelect(point)).addTo(layer)
      marker.getElement()?.setAttribute('aria-label', `街景 ${index + 1}，${streetPointLabel(point)}`)
    }
    return () => { layer.remove() }
  }, [streetPoints, selectedStreetPoint, props.campus])

  useEffect(() => {
    if (!selectedStreetPoint || props.mapObscured) return
    const padding = visiblePadding()
    if (!padding.usable) return
    panningToStreetPoint.current = true
    mapRef.current?.panInside(latlng(selectedStreetPoint.coordinate), {
      paddingTopLeft: padding.topLeft, paddingBottomRight: padding.bottomRight, animate: false,
    })
    panningToStreetPoint.current = false
  }, [selectedStreetPoint, props.layoutKey, props.mapObscured])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !showStreetCoverage) return
    const layer = L.layerGroup().addTo(map)
    const controller = new AbortController()
    setStreetCoverageError(false)
    fetch(`${streetReviewDataRoot}/coverage.json`, { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('Street coverage unavailable')
      return response.json() as Promise<StreetCoverage>
    }).then(coverage => {
      if (controller.signal.aborted) return
      for (const state of [0, 1, 2]) {
        const lines = coverage.lines.filter(([, , after]) => after === state).map(([, , , points]) => points.map(latlng))
        L.polyline(lines, { pane: 'streetCoverage', color: streetCoverageColors[state], weight: 4,
          dashArray: state === 0 ? '3 5' : state === 1 ? '9 4' : undefined, interactive: false }).addTo(layer)
      }
    }).catch(() => { if (!controller.signal.aborted) setStreetCoverageError(true) })
    return () => { controller.abort(); layer.remove() }
  }, [showStreetCoverage, props.campus])

  useEffect(() => {
    const map = mapRef.current, wms = wmsRef.current
    if (!map || !wms) return
    if (showCampus) wms.addTo(map)
    else wms.removeFrom(map)
  }, [showCampus, props.campus])

  useEffect(() => {
    const group = routesRef.current
    if (!group) return
    group.clearLayers()
    if (actions.current.planner) {
      drawPlannerMap(group, {
        ...actions.current.planner,
        picking: mapPicking ?? null,
        onLeg: id => actions.current.planner?.onLeg(id),
        onRoute: id => actions.current.planner?.onRoute(id),
      })
      return
    }
    if(hideRouteLines || mapPicking === 'report')return
    const focus = props.screen === 'detail' || props.screen === 'confirm'
    const selected = props.routes.find(r => r.id === props.selectedId) ?? props.routes[0]
    props.routes.forEach(route => {
      const isSelected = route.id === props.selectedId
      const color = theme==='slope'||theme==='conditions' ? '#718096' : props.mode === 'survey' ? '#82918a' : colors[route.id as keyof typeof colors] ?? colors.survey
      const spans = route.walked ? route.segments : [{ coordinates: routeCoordinates(route), approximate: false }]
      for (const span of spans) {
        if (span.approximate) {
          if (!focus || isSelected) {
            const label = document.createElement('span')
            label.textContent = '博雅館內概略動線'
            const icon = L.divIcon({ className: 'indoor-map-label', html: label, iconSize: [122, 24], iconAnchor: [61, 12] })
            L.marker(latlng(lineMidpoint(span.coordinates)), { icon, interactive: false, keyboard: false }).addTo(group)
          }
          continue
        }
        const points = span.coordinates.map(latlng)
        L.polyline(points, { color: '#ffffff', weight: isSelected ? 10 : 8, opacity: focus && !isSelected ? .4 : .9, interactive: false, lineCap: 'round' }).addTo(group)
        const line = L.polyline(points, { color, weight: isSelected ? 5.5 : 4, opacity: focus && !isSelected ? .22 : isSelected ? 1 : .78, dashArray: ['direct', 'walk-back'].includes(route.id) ? '8 7' : undefined })
        line.bindTooltip(route.name).on('click', () => actions.current.onSelectRoute(route.id)).addTo(group)
      }
      if(theme==='slope'||theme==='conditions')route.segments.forEach(segment=>{
        if (segment.approximate) return
        const reports=(props.communityReports??[]).filter(r=>reportMatchesSegment(r,segment,props.communitySegments))
        const active=reports.filter(r=>reportState(r).kind==='active')
        const blocked=active.some(r=>r.impact==='blocked'),difficult=active.some(r=>r.impact==='difficult')
        const style=theme==='slope'?slopeStyle(segment.maxSlopePercent):{color:blocked?'#973628':difficult?'#a55d16':'#67778a',dashArray:blocked?'3 4':difficult?'10 4':'3 6',label:blocked?'近期有人回報無法通行':difficult?'近期有人回報通行困難':reports.length?'其他使用者回報':'尚無路況回報'}
        const label=document.createElement('span');label.textContent=`${segment.name}：${theme==='slope'?(segment.maxSlopePercent===null?'坡度未知':`最大坡度 ${segment.maxSlopePercent}%${props.mode==='demo'?'（示範）':''}`):style.label}`
        L.polyline(segment.coordinates.map(latlng),{color:style.color,weight:segment.id===props.segmentId?8:isSelected?6:4,opacity:focus&&!isSelected?0.5:1,dashArray:style.dashArray}).bindTooltip(label).on('click',()=>actions.current.onSelectSegment(segment.id)).addTo(group)
      })
      if (theme==='routes' && isSelected && (props.screen === 'detail' || props.screen === 'editor')) {
        route.segments.forEach(segment => {
          if (segment.approximate) return
          const active = segment.id === props.segmentId
          L.polyline(segment.coordinates.map(latlng), { color: active ? '#e09c37' : color, weight: active ? 8 : 5, opacity: 1 })
            .on('click', () => actions.current.onSelectSegment(segment.id)).addTo(group)
          if (active) L.circleMarker(latlng(segment.coordinates[0]), { radius: 6, color: '#fff', weight: 2, fillColor: '#d18b21', fillOpacity: 1 }).addTo(group)
        })
      }
    })
    if (theme==='routes' && selected && ['compare', 'detail', 'confirm'].includes(props.screen)) {
      const hints = bottlenecks(selected)
      selected.segments.forEach(segment => {
        const matches = hints.filter(h => h.segmentIds.includes(segment.id))
        if (!matches.length) return
        const label = matches.map(h => `${h.kind === 'slope' ? '最陡路段' : '最窄路段'} ${h.value}${h.kind === 'slope' ? '%' : ' m'}`).join('、')
        const title = `${segment.name}：${label}${selected.kind === 'demo' ? '（示範）' : ''}，點選查看路段`
        const icon = L.divIcon({ className: 'bottleneck-marker', html: `<span>${matches.map(h => h.kind === 'slope' ? '坡' : '窄').join(' / ')}</span>`, iconSize: [matches.length > 1 ? 66 : 44, 44], iconAnchor: [matches.length > 1 ? 33 : 22, 22] })
        const tooltip = document.createElement('span')
        tooltip.textContent = title
        const marker = L.marker(latlng(lineMidpoint(segment.coordinates)), { icon, title, keyboard: true, zIndexOffset: 200, bubblingMouseEvents: false }).bindTooltip(tooltip)
        marker.on('click', () => actions.current.onSelectSegment(segment.id)).addTo(group)
        const element = marker.getElement()
        if (element) {
          element.setAttribute('aria-label', title)
          L.DomEvent.on(element, 'keydown', event => {
            const key = (event as KeyboardEvent).key
            if (key === 'Enter' || key === ' ') {
              L.DomEvent.stop(event)
              actions.current.onSelectSegment(segment.id)
            }
          })
        }
      })
    }
    if (selected) {
      ;[selected.originEntrance, selected.destinationEntrance].forEach((entrance, i) => {
        const icon = L.divIcon({ className: 'endpoint-marker', html: `<span class="endpoint-dot ${i ? 'destination' : ''}">${i ? 'B' : 'A'}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] })
        const label = document.createElement('span')
        label.textContent = entrance.name
        L.marker(latlng(entrance.coordinate), { icon, keyboard: false }).bindTooltip(label, { permanent: true, direction: i ? 'top' : 'bottom', offset: [0, i ? -17 : 17], className: 'entrance-label' }).addTo(group)
      })
    }
  }, [props.routes, props.selectedId, props.segmentId, props.mode, props.screen, props.campus,hideRouteLines,theme,
    props.communityReports,props.communitySegments,props.planner?.routes,props.planner?.plan,props.planner?.access,
    props.planner?.selectedId,props.planner?.legId,props.planner?.observation,mapPicking])

  useEffect(() => {
    const group = facilitiesRef.current
    if (!group) return
    group.clearLayers()
    if (showFacilities&&!props.catalogPlaces) props.campus.facilities.forEach(facility => {
      const content = document.createElement('div')
      const title = document.createElement('strong')
      title.textContent = facility.name
      const body = document.createElement('p')
      body.textContent = '地圖標示的坡道'
      content.append(title, body)
      L.circleMarker(latlng(facility.coordinate), { radius: 6, color: '#fff', weight: 2, fillColor: '#c38a39', fillOpacity: .9 }).bindPopup(content).addTo(group)
    })
  }, [showFacilities, props.campus,props.catalogPlaces])

  useEffect(()=>{
    const group=buildingClicksRef.current
    if(!group)return
    group.clearLayers()
    if(!props.catalogPlaces||mapPicking||props.mapObscured)return
    const official:GeoJSON.FeatureCollection = {type:'FeatureCollection',features:props.catalogPlaces.flatMap(place=>place.campusFootprint ? [{
      type:'Feature' as const, id:place.id, geometry:place.campusFootprint, properties:{name:place.name},
    }] : [])}
    const open = (id:string, name:string, layer:L.Layer) => {
      const label = document.createElement('span')
      label.textContent = name
      layer.bindTooltip(label, { className: 'catalog-place-label', sticky: true })
      layer.on('click',(event:L.LeafletMouseEvent)=>{
        L.DomEvent.stopPropagation(event)
        actions.current.onSelectPlace?.(id)
      })
    }
    if (official.features.length) L.geoJSON(official,{
      pane:'campusBuildings', attribution:'<a href="https://map.ntu.edu.tw/ntuga/login.htm" target="_blank" rel="noopener noreferrer">臺大建物圖資</a>',
      style:{className:'campus-building-shape', color:'#7d8b97', weight:1, opacity:baseError ? .55 : 0, fillColor:'#316096', fillOpacity:baseError ? .12 : .01},
      onEachFeature:(feature,layer)=>open(String(feature.id), feature.properties.name, layer),
    }).addTo(group)
    if (!props.campus.context) return
    const byContext=new Map(props.catalogPlaces.filter(place=>place.contextId&&!place.campusFootprint)
      .map(place=>[place.contextId,place]))
    const endpoints=props.catalogPlaces.filter(place=>place.routePlaceId&&!place.campusFootprint)
    const placeFor=(feature:GeoJSON.Feature)=>byContext.get(String(feature.id))??
      endpoints.find(place=>place.name===feature.properties?.name||place.aliases.includes(feature.properties?.name))
    L.geoJSON(props.campus.context,{
      pane:'campusBuildings',
      filter:feature=>!!placeFor(feature),
      style:{stroke:false,fillColor:'#205db6',fillOpacity:.015},
      onEachFeature:(feature,layer)=>{
        const place=placeFor(feature)
        if(place)open(place.id,place.name,layer)
      },
    }).addTo(group)
  },[props.catalogPlaces,props.campus,mapPicking,props.mapObscured,baseError])

  useEffect(()=>{
    const group=placesRef.current
    const map=mapRef.current
    if(!group||!map)return
    group.clearLayers()
    if(!props.catalogPlaces || props.mapObscured || !rootRef.current || mapPicking)return
    // Keep markers behind the search or sheet out of the tab order and hit testing.
    const canvas = rootRef.current.getBoundingClientRect()
    const workspace = rootRef.current.closest('.route-workspace')
    const overlays = Array.from(workspace?.querySelectorAll(
      '.map-sheet, .place-search-field, .place-category-strip, .map-actions, .location-status-chip, .layer-popover, .leaflet-control-zoom',
    ) ?? []).map(el => el.getBoundingClientRect()).filter(rect => rect.width && rect.height)
    const markerFits = (coordinate: L.LatLngExpression) => {
      const point = map.latLngToContainerPoint(coordinate)
      const x = canvas.left + point.x
      const y = canvas.top + point.y
      const half = 22
      return x - half >= canvas.left && x + half <= canvas.right && y - half >= canvas.top && y + half <= canvas.bottom &&
        overlays.every(rect => x + half <= rect.left || x - half >= rect.right || y + half <= rect.top || y - half >= rect.bottom)
    }
    const selected=props.catalogPlaces.find(p=>p.id===props.selectedPlaceId)
    if(selected){
      const feature=selected.campusFootprint??props.campus.context?.features.find(f=>selected.contextId===String(f.id)||selected.routePlaceId&&(selected.name===f.properties?.name||selected.aliases.includes(f.properties?.name)))
      if(feature)L.geoJSON(feature,{interactive:false,style:{color:'#205db6',weight:2,fillColor:'#5798e2',fillOpacity:.17}}).addTo(group)
    }
    const filtered=!!props.catalogCategory||!!props.catalogQuery?.trim()
    const quiet = !filtered && theme !== 'facilities'
    const activeRoute = overviewRouteId ? props.routes.find(route => route.id === overviewRouteId) : undefined
    const activeFieldIds = activeRoute ? new Set(activeRoute.segments.flatMap(segment => segment.fieldPointIds ?? [])) : undefined
    const bounds=map.getBounds().pad(.05)
    const matchingIds = new Set(filtered ? catalogMatches.map(place => place.id) : [])
    const shown = props.catalogPlaces.filter(place => {
      if (place.id === props.selectedPlaceId) return true
      if (!bounds.contains(latlng(place.coordinate))) return false
      if (filtered) return matchingIds.has(place.id)
      if (theme === 'facilities') return place.category !== 'building' && place.category !== 'landmark'
      if (place.category === 'field') return activeFieldIds ? activeFieldIds.has(place.id) : zoom >= 18
      if (showFacilities && place.category === 'ramp') return true
      return zoom >= 19 && place.category === 'building' && isOfficialCampusPlace(place) && !place.campusFootprint
    })
    const groups=props.onSelectPlaceGroup ? (['field','building'] as const).flatMap(category=>{
      const clusterable=shown.filter(place=>place.category===category && !place.routePlaceId &&
        place.id!==props.selectedPlaceId && markerFits(latlng(place.coordinate)))
      return groupFieldMarkers(clusterable, coordinate=>map.latLngToLayerPoint(latlng(coordinate)))
        .filter(members=>members.length>1).map(members=>({category,members}))
    }) : []
    const groupedIds = new Set<string>()
    for (const {category,members} of groups) {
      const center = L.point(0, 0)
      for (const place of members) {
        const pixel = map.latLngToLayerPoint(latlng(place.coordinate))
        center.x += pixel.x / members.length
        center.y += pixel.y / members.length
      }
      const coordinate = map.layerPointToLatLng(center)
      if (!markerFits(coordinate)) continue
      const kinds = category==='field' ? [...new Set(members.map(place => fieldObservation(place.id)?.kind ?? 'general'))] : []
      const label = category==='building' ? `查看 ${members.length} 棟校園建物`
        : `查看 ${members.length} 個實勘點，${kinds.map(kind => fieldKinds[kind].label).join('、')}`
      const badge = document.createElement('span')
      badge.setAttribute('aria-hidden', 'true')
      const count = document.createElement('b')
      count.textContent = String(members.length)
      const symbols = document.createElement('small')
      symbols.textContent = category==='building' ? '館' : kinds.map(kind => fieldKinds[kind].symbol).join('')
      badge.append(count, symbols)
      const icon = L.divIcon({
        className: `catalog-map-marker field-cluster ${category==='building'?'building-cluster':''} ${quiet?'catalog-marker-quiet':''}`, html: badge,
        iconSize: [44, 44], iconAnchor: [22, 22],
      })
      const marker = L.marker(coordinate, { icon, keyboard: true, title: label, zIndexOffset: category==='building'?80:270, bubblingMouseEvents: false }).addTo(group)
      const ids = members.map(place => place.id)
      ids.forEach(id => groupedIds.add(id))
      const open = () => actions.current.onSelectPlaceGroup?.(ids,category)
      marker.on('click', open)
      const target = marker.getElement()
      target?.setAttribute('aria-label', label)
      target?.setAttribute('role', 'button')
      if (target) L.DomEvent.on(target, 'keydown', event => {
        const key = (event as KeyboardEvent).key
        if (key === 'Enter' || key === ' ') {
          L.DomEvent.stop(event)
          open()
        }
      })
    }
    const cityCells = new Set<string>()
    for(const place of shown){
      if (groupedIds.has(place.id) || !markerFits(latlng(place.coordinate))) continue
      const active=place.id===props.selectedPlaceId
      if (!active && zoom < 18 && isTaipeiCityPlace(place)) {
        const point = map.latLngToLayerPoint(latlng(place.coordinate))
        const cell = `${Math.floor(point.x / 48)},${Math.floor(point.y / 48)}`
        if (cityCells.has(cell)) continue
        cityCells.add(cell)
      }
      const field = fieldObservation(place.id)
      const kind = field ? fieldKinds[field.kind] : undefined
      const element=document.createElement('span')
      element.textContent=kind?.symbol ?? ({building:'館',toilet:'廁',elevator:'梯',water:'水',rest:'休',ramp:'坡',landmark:'景',field:'記'} as const)[place.category]
      element.setAttribute('aria-hidden','true')
      const icon=L.divIcon({className:`catalog-map-marker ${field ? `field-marker field-kind-${field.kind}` : place.category==='building'?'building-marker':''} ${active?'selected':quiet?'catalog-marker-quiet':''}`,html:element,iconSize:[44,44],iconAnchor:[22,22]})
      const label=document.createElement('span')
      label.textContent=place.level && field ? `${place.name}（${place.level}示意）` : place.name
      const marker=L.marker(latlng(place.coordinate),{icon,keyboard:true,title:place.name,zIndexOffset:active?850:place.routePlaceId?240:place.category==='building'?60:100,bubblingMouseEvents:false}).bindTooltip(label,{permanent:active,direction:'top',offset:[0,-18],className:'catalog-place-label'}).addTo(group)
      marker.on('click',()=>actions.current.onSelectPlace?.(place.id))
      const target=marker.getElement()
      target?.setAttribute('aria-label',`開啟${field ? '實勘點' : '地點'} ${label.textContent}，${kind?.label ?? categoryLabels[place.category]}`)
      target?.setAttribute('role', 'button')
      if(target)L.DomEvent.on(target,'keydown',event=>{const key=(event as KeyboardEvent).key;if(key==='Enter'||key===' '){L.DomEvent.stop(event);actions.current.onSelectPlace?.(place.id)}})
    }
  },[props.catalogPlaces,props.catalogCategory,props.catalogQuery,props.selectedPlaceId,props.campus,props.routes,props.layoutKey,props.mapObscured,overviewRouteId,catalogMatches,showFacilities,showWalkedPoints,layersOpen,theme,zoom,viewRevision,mapPicking])

  useEffect(()=>{
    if(!props.discoveryActive)return
    device.session.setFollowing(false)
    const timer=window.setTimeout(() => focusPlace(), 220)
    return()=>clearTimeout(timer)
  },[props.selectedPlaceId,props.catalogCategory,props.catalogQuery,props.catalogPlaces,props.discoveryActive,props.placeGroupIds,device.session])

  useEffect(()=>{
    const group=communityRef.current
    if(!group)return
    group.clearLayers()
    if(mapPicking || theme!=='conditions'&&(theme!=='routes'||!showCommunity))return
    for(const segment of props.communitySegments??[]){
      const reports=(props.communityReports??[]).filter(r=>r.segmentId===segment.id&&!isCoordinate(r.coordinate))
      if(!reports.length || !isCoordinate(segment.coordinate))continue
      const active=reports.filter(r=>reportState(r).kind==='active')
      const blocked=active.some(r=>r.impact==='blocked')
      const title=`${segment.name}：${reports.length} 則社群路況，${active.length} 則近期回報，點選查看。標記代表整段道路。`
      const icon=L.divIcon({className:`community-map-marker ${blocked?'blocked':!active.length?'stale':''}`,html:`<span>${reports.length}</span>`,iconSize:[44,44],iconAnchor:[-10,44]})
      const label=document.createElement('span');label.textContent=title
      const marker=L.marker(latlng(segment.coordinate),{icon,title,keyboard:true,zIndexOffset:350,bubblingMouseEvents:false}).bindTooltip(label).addTo(group)
      marker.on('click',()=>actions.current.onSelectCommunity?.(segment.id))
      const element=marker.getElement()
      if(element){element.setAttribute('aria-label',title);element.setAttribute('role','button');L.DomEvent.on(element,'keydown',event=>{const key=(event as KeyboardEvent).key;if(key===' '||key==='Enter'){L.DomEvent.stop(event);actions.current.onSelectCommunity?.(segment.id)}})}
    }
    for(const report of props.communityReports??[]){
      if (!isCoordinate(report.coordinate)) continue
      const state=reportState(report),segment=props.communitySegments?.find(s=>s.id===report.segmentId)
      const title=`${segment?.name??'路段'}：${categories[report.category]}，${state.label}。使用者標記位置，未經實勘。`
      const content=document.createElement('span');content.textContent='!'
      const icon=L.divIcon({className:`community-map-marker precise ${state.kind!=='active'?'stale':report.impact==='blocked'?'blocked':''}`,html:content,iconSize:[44,44],iconAnchor:[22,22]})
      const label=document.createElement('span');label.textContent=title
      const marker=L.marker(latlng(report.coordinate),{icon,title,keyboard:true,zIndexOffset:400,bubblingMouseEvents:false}).bindTooltip(label).addTo(group)
      marker.on('click',()=>actions.current.onSelectCommunity?.(report.segmentId))
      const element=marker.getElement();element?.setAttribute('aria-label',title);element?.setAttribute('role','button')
      if(element)L.DomEvent.on(element,'keydown',event=>{const key=(event as KeyboardEvent).key;if(key===' '||key==='Enter'){L.DomEvent.stop(event);actions.current.onSelectCommunity?.(report.segmentId)}})
    }
  },[props.communityReports,props.communitySegments,showCommunity,props.campus,theme,mapPicking])

  useEffect(()=>{
    if(!props.communityFocus)return
    setShowCommunity(true)
    const timer=window.setTimeout(()=>{
      const map=mapRef.current,point=props.communityFocus?.coordinate
      if(!map||!point)return
      const padding=visiblePadding()
      device.session.setFollowing(false)
      if(mapPicking==='report'){
        map.setView(latlng(point),19,{animate:false})
        if(padding.usable)map.panBy([
          (padding.bottomRight[0]-padding.topLeft[0])/2,
          (padding.bottomRight[1]-padding.topLeft[1])/2,
        ],{animate:false})
      }else{
        map.setZoom(19,{animate:false})
        if(padding.usable)map.panInside(latlng(point),{paddingTopLeft:padding.topLeft,paddingBottomRight:padding.bottomRight,animate:false})
        else map.panTo(latlng(point),{animate:false})
      }
    },300)
    return()=>clearTimeout(timer)
  },[props.communityFocus,props.layoutKey,props.screen,device.session,mapPicking])

  useEffect(() => {
    if (tripActive || props.discoveryActive || mapPicking || fittedView.current === fitKey || (theme === 'facilities' && !props.catalogPlaces)) return
    const timer = window.setTimeout(() => {
      if (actions.current.trip) return
      fittedView.current = fitKey
      if (locationActions.current.state.following) return
      fitRoutes()
    }, 220)
    return () => clearTimeout(timer)
  }, [fitKey, theme, props.catalogPlaces, props.campus, props.discoveryActive, device.session, mapPicking, tripActive])

  useEffect(() => { if (mapPicking) mapPick.current?.focus({ preventScroll: true }) }, [mapPicking])

  const locatedLegId = props.planner?.legId
  useEffect(() => {
    if (!locatedLegId || props.mapObscured || props.discoveryActive || mapPicking) return
    const timer = window.setTimeout(() => {
      const planner = actions.current.planner
      const leg = planner?.routes.find(route => route.id === planner.selectedId)?.legs.find(leg => leg.id === locatedLegId)
      const padding = visiblePadding()
      if (leg && padding.usable) mapRef.current?.panInside(latlng(lineMidpoint(leg.coordinates)), {
        paddingTopLeft: padding.topLeft, paddingBottomRight: padding.bottomRight, animate: false,
      })
    }, 220)
    return () => clearTimeout(timer)
  }, [locatedLegId, props.layoutKey, props.mapObscured, props.discoveryActive, mapPicking])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (locationActions.current.state.following) focusMyLocation()
      else focusPlace(false)
      setViewRevision(previous => previous + 1)
    }, 220)
    return () => clearTimeout(timer)
  }, [props.layoutKey])

  useEffect(() => {
    if (props.screen !== 'detail' || props.discoveryActive || inspectedSegment.current === props.segmentId) return
    inspectedSegment.current = props.segmentId
    const segment = props.routes.find(route => route.id === props.selectedId)?.segments.find(item => item.id === props.segmentId)
    const padding = visiblePadding()
    if (segment && padding.usable) {
      mapRef.current?.panInside(latlng(lineMidpoint(segment.coordinates)), {
        paddingTopLeft: padding.topLeft, paddingBottomRight: padding.bottomRight, animate: false,
      })
    }
  }, [props.screen, props.discoveryActive, props.segmentId, props.selectedId, props.routes])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!props.preview) { previewRef.current?.remove(); previewRef.current = null; return }
    const { coordinate, following, reducedMotion } = props.preview
    if (!previewRef.current) {
      const icon = L.divIcon({ className: 'tour-position-marker', html: '<span class="tour-position-dot"></span><span class="tour-position-label">預演位置</span>', iconSize: [36, 36], iconAnchor: [18, 18] })
      previewRef.current = L.marker(latlng(coordinate), { icon, interactive: false, keyboard: false, zIndexOffset: 600 }).addTo(map)
      previewRef.current.getElement()?.setAttribute('aria-hidden', 'true')
    } else previewRef.current.setLatLng(latlng(coordinate))
    const padding = visiblePadding()
    if (following && padding.usable) map.panInside(latlng(coordinate), { paddingTopLeft: padding.topLeft, paddingBottomRight: padding.bottomRight, animate: !reducedMotion, duration: .2 })
  }, [props.preview, props.layoutKey, props.campus])

  useEffect(()=>{
    if(props.preview?.playing||props.preview?.following)device.session.setFollowing(false)
  },[props.preview?.playing,props.preview?.following,device.session])

  useEffect(()=>{
    const map=mapRef.current
    if(!map)return
    const state=device.state
    if(!state.fix){ownMarkerRef.current?.remove();accuracyRef.current?.remove();ownMarkerRef.current=null;accuracyRef.current=null;return}
    const live=isLiveLocation(state),color=live?'#146cda':'#6c7c8c'
    const directional = tripLive && heading !== undefined
    const icon=L.divIcon({className:`device-location-marker ${live?'':'stale'}${directional ? ' has-heading' : ''}`,
      html:directional ? '<span></span><i></i>' : '<span></span>',iconSize:[32,32],iconAnchor:[16,16]})
    const label=document.createElement('span');label.textContent=live?'我的位置':'上次位置，待更新'
    if(!ownMarkerRef.current){
      ownMarkerRef.current=L.marker(latlng(state.fix.coordinate),{icon,keyboard:false,interactive:false,zIndexOffset:700,rotateWithView:true}).bindTooltip(label,{permanent:true,direction:'top',offset:[0,-15],className:'device-location-label'}).addTo(map)
      ownMarkerRef.current.getElement()?.setAttribute('aria-hidden','true')
      accuracyRef.current=L.circle(latlng(state.fix.coordinate),{radius:state.fix.accuracyM,color,weight:1,fillColor:color,fillOpacity:.12,interactive:false}).addTo(map)
    }else{
      ownMarkerRef.current.setLatLng(latlng(state.fix.coordinate)).setIcon(icon).setTooltipContent(label)
      accuracyRef.current?.setLatLng(latlng(state.fix.coordinate)).setRadius(state.fix.accuracyM).setStyle({color,fillColor:color})
    }
    ownMarkerRef.current.options.rotation = directional ? heading : 0
    ownMarkerRef.current.setLatLng(latlng(state.fix.coordinate))
    if(state.following&&live&&!props.preview?.playing&&!props.preview?.following){
      const resetZoom=ownFocusRef.current!==state.focusRequest
      ownFocusRef.current=state.focusRequest
      focusMyLocation(resetZoom)
    }
  },[device.state,props.campus,props.layoutKey,props.preview?.playing,props.preview?.following,tripLive,heading])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const target = !tripActive ? 0 : orientation === 'south' ? 180 : orientation === 'heading' ? heading ?? 0 : 0
    if (reducedMotion || !tripActive) { map.stopHeadingUp(); map.setBearing(-target) }
    else if (orientation !== 'heading' || device.state.following) map.setHeading(target)
    else map.stopHeadingUp()
    if (!tripActive) { setOrientation('heading'); setShowCompass(false) }
  }, [tripActive, orientation, heading, device.state.following, reducedMotion])

  useEffect(() => {
    const map = mapRef.current
    const progress = props.trip?.progress
    tripLine.current?.remove()
    tripLine.current = null
    if (!map || !progress?.accurate || progress.offRoute || progress.arrived || progress.ahead.length < 2) return
    const pane = map.getPane('tripPath') ?? map.createPane('tripPath', map.getPane('overlayPane')?.parentElement ?? undefined)
    pane.style.zIndex = '440'
    pane.style.pointerEvents = 'none'
    tripLine.current = L.polyline(progress.ahead.map(latlng), {
      pane: 'tripPath', color: '#084fb9', weight: 11, interactive: false, className: 'trip-ahead-line',
    }).addTo(map)
    return () => { tripLine.current?.remove(); tripLine.current = null }
  }, [props.trip?.progress, props.campus])

  useEffect(() => {
    mapRef.current?.closePopup()
  }, [props.screen, props.planner?.selectedId])

  return <section className={`map-shell${tripActive ? ' trip-map' : ''}`} aria-label="臺大校園路線地圖" inert={props.mapObscured}>
    <div className={`map-canvas ${props.pickingEntrance ? 'picking-entrance' : ''} ${mapPicking ? 'planner-picking' : ''}`} ref={rootRef} role="group" aria-label="校園地圖，所有路線與路段亦可使用旁邊的清單操作" />
    {props.pickingEntrance && <div className="map-pick-note" role="status">點選入口位置，座標會填入目前草稿</div>}
    {mapPicking && <div className="planner-pick-note">
      <p role="status">請在地圖上選{mapPicking === 'start' ? '起點 A' : mapPicking === 'end' ? '終點 B' : mapPicking === 'report' ? '回報位置' : '實勘位置'}</p>
      <button ref={mapPick} type="button" className="button secondary" onClick={() => {
        const map = mapRef.current
        const pad = visiblePadding()
        const size = map?.getSize()
        if (!map || !size) return
        const point = pad.usable ? map.containerPointToLatLng([
          (size.x + pad.topLeft[0] - pad.bottomRight[0]) / 2,
          (size.y + pad.topLeft[1] - pad.bottomRight[1]) / 2,
        ]) : map.getCenter()
        const handle = props.communityPicker?.onPick ?? props.planner?.onPick
        handle?.([point.lng, point.lat])
      }}>使用畫面中央</button>
      <button type="button" className="button plain" onClick={props.communityPicker?.onCancel ?? props.onCancelPlannerPick}>取消選點</button>
      {(props.communityPicker?.error || props.plannerPickError) && <p className="planner-pick-error" role="alert">{props.communityPicker?.error ?? props.plannerPickError}</p>}
    </div>}
    {!props.planner && <div className="map-title-pill"><span>臺大公館校區</span><span className="map-title-divider" /><span className="muted">總圖書館與博雅教學館</span></div>}
    <div className="map-actions">
      {tripActive && <div className="trip-compass">
        <button type="button" className="map-tool" aria-label="地圖方向" aria-expanded={showCompass} onClick={() => setShowCompass(!showCompass)}><Compass size={20} aria-hidden="true" /></button>
        {showCompass && <div className="trip-orientations" role="group" aria-label="地圖方向">
          <small>{headingSource}</small>
          {(['heading', 'north', 'south'] as const).map(mode => <button key={mode} type="button" aria-pressed={orientation === mode}
            onClick={() => { setOrientation(mode); if (mode === 'heading') device.session.setFollowing(true) }}>
            {mode === 'heading' ? '前方朝上' : mode === 'north' ? '北朝上' : '南朝上'}
          </button>)}
          <button type="button" onClick={() => {
            const api = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> }
            void api?.requestPermission?.().catch(() => {})
          }}>啟用手機指南針</button>
        </div>}
      </div>}
      <button ref={layerButton} className={`map-tool map-theme-tool ${layersOpen ? 'active' : ''}`} onClick={() => setLayersOpen(!layersOpen)} aria-label="地圖圖例與圖層" aria-expanded={layersOpen} title="圖例與圖層"><Layers3 size={20} aria-hidden="true" /><span>{showWalkedPoints ? '圖例' : (mapThemes.find(t=>t.id===theme)?.label ?? '圖層')}</span></button>
      <button className="map-tool" onClick={()=>{device.session.setFollowing(false);if(props.discoveryActive)props.onReturnRoutes?.();fitRoutes()}} aria-label={props.routes.length||props.planner?'回到完整路線':'回到校園總覽'} title={props.routes.length||props.planner?'回到完整路線':'回到校園總覽'}><Scan size={20} aria-hidden="true" /></button>
      {props.screen!=='editor'&&<LocationControls state={device.state} session={device.session} onActivity={()=>actions.current.onLocationActivity?.()}/>}
      <div className="mobile-map-zoom" role="group" aria-label="縮放地圖">
        <button className="map-tool" onClick={() => mapRef.current?.zoomIn()} disabled={zoom >= 20} aria-label="放大地圖"><Plus size={19} aria-hidden="true" /></button>
        <button className="map-tool" onClick={() => mapRef.current?.zoomOut()} disabled={zoom <= 15} aria-label="縮小地圖"><Minus size={19} aria-hidden="true" /></button>
      </div>
    </div>
    {layersOpen && !props.mapObscured && createPortal(<div className="layer-popover" ref={layerPanel}>
      <div className="layer-title">圖例與圖層<button className="icon-button" onClick={() => { setLayersOpen(false); layerButton.current?.focus() }} aria-label="關閉圖例與圖層"><X size={17} aria-hidden="true" /></button></div>
      <div className="layer-mobile-zoom" role="group" aria-label="縮放地圖">
        <button className="map-tool" onClick={() => mapRef.current?.zoomIn()} disabled={zoom >= 20} aria-label="放大地圖"><Plus size={19} aria-hidden="true" /></button>
        <button className="map-tool" onClick={() => mapRef.current?.zoomOut()} disabled={zoom <= 11} aria-label="縮小地圖"><Minus size={19} aria-hidden="true" /></button>
      </div>
      {canShowExamples && <section className="layer-examples" aria-label="展示資料">
        <label><input type="checkbox" checked={showLegendExamples} onChange={event => setShowLegendExamples(event.target.checked)} /><span>顯示展示標記</span></label>
        <ul>{legendExamples.map(example => <li key={example.id}>
          <button type="button" className={`map-example-${example.kind}`} aria-label={`查看${example.label}展示`} onClick={() => {
            setLayersOpen(false)
            device.session.setFollowing(false)
            actions.current.onLocationActivity?.()
            setShowLegendExamples(true)
            setExampleRequest(example.id)
          }}><span className="map-example-symbol" aria-hidden="true" dangerouslySetInnerHTML={{ __html: conditionIcon(example.kind) }} />{example.label}</button>
        </li>)}</ul>
      </section>}
      {props.planner && <ul className="planner-layer-key" aria-label="規劃路線圖例">
        <li><i className="legend-line planned" />規劃路線</li>
        {props.planner.routes.length > 1 && <li><i className="legend-line planned distinct" />加粗處為所選路線獨有路段</li>}
        <li><i className="legend-line alt" />替代路線</li>
        <li><i className="legend-line overlap" />試走線重疊處</li>
        {Object.entries(routeConditionStyles).map(([key, style]) => <li key={key}><i className={`legend-line condition-${key}`} />{style.label}</li>)}
      </ul>}
      {showWalkedPoints && <div className="field-map-key">
        <ul className="field-legend" aria-label="實勘點圖例">{Object.entries(fieldKinds).map(([kind, item]) =>
          <li key={kind}><span className={`field-symbol field-kind-${kind}`} aria-hidden="true">{item.symbol}</span>{item.label}</li>
        )}</ul>
        <p>點選有數字的標記可查看多筆實勘。白色標記來自地圖資料。</p>
      </div>}
      {props.onThemeChange&&<><ThemeChooser theme={theme} showSlope={props.routes.some(route => route.segments.some(segment => segment.maxSlopePercent !== null))} onChange={next=>{props.onThemeChange?.(next);setLayersOpen(false);layerButton.current?.focus()}} /><ThemeLegend theme={theme} simulatedSlopes={simulatedSlopes}/></>}
      <label><input type="checkbox" checked={showCampus} onChange={e => setShowCampus(e.target.checked)} /><span>臺大校園建物與道路</span></label>
      <label><input type="checkbox" checked={showStreetCoverage} onChange={e => setShowStreetCoverage(e.target.checked)} /><span>街景分布</span></label>
      {showStreetCoverage && (streetCoverageError ? <p role="status">街景分布暫時無法載入。</p> :
        <ul className="street-coverage-key">{streetCoverageLabels.map((label, index) =>
          <li key={label}><i style={{ borderColor: streetCoverageColors[index], borderTopStyle: index === 0 ? 'dotted' : index === 1 ? 'dashed' : 'solid' }} />{label}</li>)}</ul>)}
      <label><input type="checkbox" checked={showFacilities} disabled={theme!=='routes'} onChange={e => setShowRamps(e.target.checked)} /><span>坡道 <small>{props.campus.facilities.length} 個</small></span></label>
      <label><input type="checkbox" checked={theme==='conditions'||theme==='routes'&&showCommunity} disabled={theme!=='routes'} onChange={e=>setShowCommunity(e.target.checked)}/><span>使用者回報 <small>{props.communityReports?.length??0} 則</small></span></label>
    </div>,rootRef.current?.closest('.route-workspace')??document.body)}
    {(baseError || (showCampus && campusError)) && <div className="map-network-note" role="status"><CloudOff size={15} />{baseError ? '底圖暫時無法顯示，仍可查看路線與清單。' : '校園建物與道路圖層暫時無法顯示，仍可查看路線。'}</div>}
    <div className={`map-legend ${props.planner ? 'planner-map-key' : theme!=='routes'?'theme-legend':''}`} aria-live="polite">
      {props.planner ? <><span><i className="legend-line planned" />規劃路線</span><span><i className="legend-line alt" />替代路線</span>{Object.entries(routeConditionStyles).map(([key, style]) => <span key={key}><i className={`legend-line condition-${key}`} />{style.label}</span>)}</>
        : theme!=='routes'?<ThemeLegend theme={theme} simulatedSlopes={simulatedSlopes}/>:props.screen === 'editor' ? <span><MapPin size={15} />實勘草稿，尚未發布</span> : !props.routes.length ? <span><MapPin size={15} />臺大校園</span> : props.mode === 'demo' ? <><span><i className="legend-line gentle" />去程</span><span><i className="legend-line direct" />回程</span>{showWalkedPoints && <span>博雅館內概略動線</span>}</> : <span><MapPin size={15} />已查核動線</span>}
    </div>
    <div className="map-north" aria-hidden="true"><span>↑</span>N</div>
  </section>
}
