import L from 'leaflet'
import { fieldObservation } from './field-observations'
import type { Coordinate } from './types'

interface LegendExample {
  id: string
  kind: 'report' | 'ramp' | 'uneven' | 'curb'
  label: string
  name: string
  coordinate: Coordinate
  note: string
  fieldId?: string
}

const fieldExamples = [
  { id: 'field-boya-ramp', kind: 'ramp', label: '坡道' },
  { id: 'field-bricks', kind: 'uneven', label: '顛簸路面' },
  { id: 'field-curb-incline', kind: 'curb', label: '路緣高低差' },
] as const

const conditionPaths = {
  report: '<path d="M21 11a8 8 0 0 1-8 8H7l-5 3 2-6a8 8 0 0 1-2-5 9 9 0 0 1 19 0Z"/><path d="M7 10h10M7 14h6"/>',
  ramp: '<path d="M3 20h18L21 7 3 20ZM4 12l12-8M11 4h5v5"/>',
  uneven: '<path d="M2 17h4l3-6 4 8 3-5h6M3 6h18"/>',
  curb: '<path d="M2 18h10V8h10M6 7v6M3 10l3 3 3-3"/>',
} as const

export function conditionIcon(kind: keyof typeof conditionPaths) {
  return `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${conditionPaths[kind]}</svg>`
}

export const legendExamples: LegendExample[] = [
  {
    id: 'example-bike-parking', kind: 'report', label: '使用者回報',
    name: '共同教學館南側步道', coordinate: [121.5376064, 25.0156079],
    note: '單車停在樹旁，讓可用的通道變窄。',
  },
  ...fieldExamples.flatMap(({ id, kind, label }) => {
    const point = fieldObservation(id)
    if (!point) return []
    const width = point.width ? `${point.width.label}約 ${point.width.cm} 公分。` : ''
    return [{
      id, kind, label, fieldId: id,
      name: point.name, coordinate: point.coordinate, note: width + point.note,
    }]
  }),
]

export function drawLegendExamples(map: L.Map, onField?: (id: string) => void) {
  const layer = L.layerGroup().addTo(map)
  const markers = new Map<string, L.Marker>()
  for (const example of legendExamples) {
    const title = `展示資料，${example.label}，${example.name}`
    const icon = L.divIcon({
      className: `legend-example-pin map-example-${example.kind}`,
      html: `<span class="map-example-symbol" aria-hidden="true">${conditionIcon(example.kind)}</span><small aria-hidden="true">展示</small>`,
      iconSize: [44, 51], iconAnchor: [22, 17], popupAnchor: [0, -17],
    })
    const marker = L.marker([example.coordinate[1], example.coordinate[0]], {
      icon, title, keyboard: true, bubblingMouseEvents: false, zIndexOffset: 650,
    }).addTo(layer)
    const trigger = marker.getElement()
    trigger?.setAttribute('role', 'button')
    trigger?.setAttribute('aria-label', title)

    const content = document.createElement('article')
    const label = document.createElement('small')
    label.textContent = `展示資料 · ${example.label}`
    const heading = document.createElement('h3')
    heading.textContent = example.name
    heading.tabIndex = -1
    const note = document.createElement('p')
    note.textContent = example.note
    content.append(label, heading, note)
    if (example.fieldId && onField) {
      const fieldId = example.fieldId
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = '查看現場照片'
      button.onclick = () => { marker.closePopup(); onField(fieldId) }
      content.append(button)
    }
    marker.bindPopup(content, {className: 'map-example-popup', maxWidth: 260, autoPanPadding: [16, 24]})
    marker.on('popupopen', ({ popup }: L.PopupEvent) => {
      popup.getElement()?.querySelector('.leaflet-popup-close-button')?.setAttribute('aria-label', '關閉展示內容')
      heading.focus({ preventScroll: true })
    })
    content.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        marker.closePopup()
        trigger?.focus({ preventScroll: true })
      }
    })
    trigger?.addEventListener('keydown', event => {
      if (event.key === ' ') { event.preventDefault(); marker.openPopup() }
    })
    markers.set(example.id, marker)
  }
  return { layer, markers }
}
