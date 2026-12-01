import L from 'leaflet'
import type { EndpointSlot, PlanRequest } from './planning-params'
import type { PlannedRoute, RoadAccess } from './routing-plan'
import type { Coordinate } from './types'
import { routeLegCondition, routeConditionStyles } from './route-showcase'

export interface PlannerMapOverlay {
  plan: PlanRequest
  routes: PlannedRoute[]
  access?: [RoadAccess, RoadAccess]
  selectedId?: string
  legId?: string
  picking: EndpointSlot | 'observation' | 'report' | null
  observation?: Coordinate
  onPick: (coordinate: Coordinate) => void
  onRoute: (id: string) => void
  onLeg: (id: string) => void
}

const latlng = ([x, y]: Coordinate): L.LatLngTuple => [y, x]
const edgeKey = (a: Coordinate, b: Coordinate) => {
  const ends = [a.join(','), b.join(',')].sort()
  return ends.join('|')
}
const tooltip = (text: string) => {
  const label = document.createElement('span')
  label.textContent = text
  return label
}

export function drawPlannerMap(layer: L.LayerGroup, overlay: PlannerMapOverlay) {
  const interactive = !overlay.picking
  const selected = overlay.routes.find(route => route.id === overlay.selectedId)
  const alternatives = overlay.routes.filter(route => route !== selected)
  alternatives.forEach(route => L.polyline(route.coordinates.map(latlng), {
    className: 'planner-alternative-line', color: '#536b88', dashArray: '6 7', opacity: .83, weight: 4,
    interactive, bubblingMouseEvents: false,
  }).on('click', () => overlay.onRoute(route.id)).addTo(layer))
  if (selected) {
    const sharedEdges = new Set(alternatives.flatMap(route => route.coordinates.slice(1)
      .map((point, index) => edgeKey(route.coordinates[index], point))))
    L.polyline(selected.coordinates.map(latlng), { color: '#fff', weight: 10, interactive: false }).addTo(layer)
    for (const leg of selected.legs) {
      const active = leg.id === overlay.legId
      const condition = routeLegCondition(leg)
      const style = condition && routeConditionStyles[condition]
      const team = leg.teamSegmentNames.length > 0
      const color = style ? style.color : team ? '#007672' : '#205db6'
      const spans: { distinct: boolean; points: Coordinate[] }[] = []
      for (let index = 1; index < leg.coordinates.length; index++) {
        const start = leg.coordinates[index - 1]
        const end = leg.coordinates[index]
        const distinct = alternatives.length > 0 && !sharedEdges.has(edgeKey(start, end))
        const span = spans.at(-1)
        if (span?.distinct === distinct) span.points.push(end)
        else spans.push({ distinct, points: [start, end] })
      }
      for (const span of spans) {
        L.polyline(span.points.map(latlng), {
          className: `planner-selected-line${span.distinct ? ' planner-distinct-line' : ''}${condition ? ` condition-${condition}` : ''}`,
          dashArray: style ? style.dash : undefined,
          color, weight: active || span.distinct ? 8 : 5.5, interactive, bubblingMouseEvents: false,
        }).bindTooltip(tooltip(`${leg.name}${style ? ` · ${style.label}` : ''}`)).on('click', () => overlay.onLeg(leg.id)).addTo(layer)
      }
    }
  }
  const endpoints = [overlay.plan.start, overlay.plan.end]
  endpoints.forEach((endpoint, i) => {
    if (!endpoint) return
    const label = i ? 'B' : 'A'
    const snap = overlay.access?.[i]
    const icon = L.divIcon({ className: 'endpoint-marker planner-endpoint-marker', iconSize: [30, 30], iconAnchor: [15, 15],
      html: `<span class="endpoint-dot ${i ? 'destination' : ''}">${label}</span>` })
    L.marker(latlng(endpoint.coordinate), { icon, keyboard: false, interactive: false }).bindTooltip(tooltip(endpoint.name), {
      permanent: true, direction: i ? 'top' : 'bottom', offset: [0, i ? -15 : 15], className: 'entrance-label',
    }).addTo(layer)
    if (snap && snap.offsetM >= 2) L.circleMarker(latlng(snap.coordinate), {
      radius: 4, color: '#205db6', weight: 2, fillColor: '#fff', fillOpacity: 1, interactive,
    }).bindTooltip(tooltip(`${label} 路網接入點`)).addTo(layer)
  })
  if (overlay.observation) L.circleMarker(latlng(overlay.observation), {
    radius: 8, color: '#fff', weight: 2, fillColor: '#805124', fillOpacity: 1, interactive: false,
  }).bindTooltip(tooltip('草稿實勘位置'), { permanent: true, direction: 'top' }).addTo(layer)
}
