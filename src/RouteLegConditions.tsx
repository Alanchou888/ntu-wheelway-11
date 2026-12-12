import { useMemo, useState } from 'react'
import { MapPin } from 'lucide-react'
import { fieldObservation } from './field-observations'
import { distance, formatDistance, lineMidpoint } from './routes'
import { legPavement, routeLegCondition, routeConditionStyles } from './route-showcase'
import { gradeTier, uphillLabels } from './slope-reference'
import { conditionHint, materialHint, widthHint } from './travel-condition-hints'
import { matchPavementFrames } from './route-street-pavement'
import type { TravelRole } from './slope-reference'
import type { PlannedLeg } from './routing-plan'
import type { CatalogPlace } from './types'

type StreetMatches = ReturnType<typeof matchPavementFrames>
const filters = { highlights: '重點', rough: '顛簸', smooth: '較平整', incline: '坡道／較陡', all: '全部' } as const
type Filter = keyof typeof filters

export default function RouteLegConditions({ legs, buildings, street, role, activeId, onLocate, onField }: {
  legs: PlannedLeg[]; buildings: CatalogPlace[]; street: StreetMatches; role: TravelRole
  activeId?: string; onLocate: (id: string) => void; onField: (id: string) => void
}) {
  const [filter, setFilter] = useState<Filter>('highlights')
  const rows = useMemo(() => legs.map((leg, index) => {
    const frame = street.get(leg.id)
    const { material, condition, local, roads } = legPavement(leg, frame?.material)
    const midpoint = lineMidpoint(leg.coordinates)
    const nearest = leg.way.name ? undefined : buildings.reduce<{ name: string; meters: number } | undefined>((best, place) => {
      const meters = distance(midpoint, place.coordinate)
      return meters <= 48 && (!best || meters < best.meters) ? { name: place.name, meters } : best
    }, undefined)
    const field = leg.fieldPointIds.flatMap(id => fieldObservation(id) ?? [])
      .find(point => point.attention)
    const widthCm = leg.way.widthM === null ? undefined : Math.round(leg.way.widthM * 100)
    const grade = leg.way.inclinePercent
    const tier = gradeTier(grade)
    const conditionText = condition?.value ?? ''
    return {
      leg, index, frame, field, material, condition, grade, tier, widthCm, local, roads,
      localField: local?.fieldId ? fieldObservation(local.fieldId) : undefined,
      marking: routeLegCondition(leg),
      displayName: local?.name ?? (nearest ? `${nearest.name}附近 · ${leg.name}` : leg.name),
      rough: /顛簸|粗糙|不平/.test(`${conditionText} ${field?.attention ?? ''}`),
      smooth: /平整/.test(conditionText) && !/不平/.test(conditionText) && !field?.attention,
      incline: leg.way.ramp || tier === 'mid' || tier === 'high' || field?.kind === 'ramp',
    }
  }), [legs, buildings, street])

  const priority = [
    rows.find(row => row.rough),
    rows.find(row => row.tier === 'high') ?? rows.find(row => row.tier === 'mid'),
    rows.find(row => (row.widthCm ?? row.local?.widthBandCm?.[0] ?? Infinity) <= 100),
    rows.find(row => row.smooth),
    rows.find(row => row.local || row.frame || row.roads),
  ]
  const highlights = [...new Set([...priority, ...rows].filter(row => row !== undefined))].slice(0, 4)
  const visible = filter === 'highlights' ? highlights : filter === 'all' ? rows : rows.filter(row => row[filter])
  const reading = (value: string, source?: string, hint?: string) => <span className="planner-condition-reading">{value}
    {source && <small>{source}</small>}
    {hint && <span className="planner-travel-hint">{hint}</span>}
  </span>
  return <section className="planner-road-conditions" aria-labelledby="planner-road-conditions-title">
    <h3 id="planner-road-conditions-title">各段路況</h3>
    <div className="planner-condition-filters" role="group" aria-label="依路況查看路段">
      {Object.entries(filters).map(([key, label]) => <button type="button" key={key} aria-pressed={filter === key}
        onClick={() => setFilter(key as Filter)} aria-controls="planner-road-conditions-list">
        {label}{key === 'all' && ` ${rows.length} 段`}
      </button>)}
    </div>
    {!visible.length && <p className="planner-source-note" role="status">這條路線目前沒有這類紀錄。</p>}
    <ol id="planner-road-conditions-list" className="planner-road-condition-list">
      {visible.map(row => <li key={row.leg.id}>
        <button type="button" className={`planner-road-condition${row.marking ? ` condition-${row.marking}` : ''}`} aria-pressed={activeId === row.leg.id} onClick={() => onLocate(row.leg.id)}>
          <span className="planner-condition-heading"><strong>第 {row.index + 1} 段 · {row.displayName}</strong><MapPin size={17} aria-hidden="true" /></span>
          <span className="planner-condition-distance">{formatDistance(row.leg.distanceM)}</span>
          {row.marking && <span className="planner-condition-label">{routeConditionStyles[row.marking].label}</span>}
          <span className="planner-condition-readings">
            {row.material && reading(row.material.value, row.material.source, materialHint(row.material.value, role))}
            {row.condition && reading(row.condition.value, row.condition.source, conditionHint(row.condition.value, role))}
            {row.widthCm !== undefined ? reading(`路寬 ${row.widthCm} 公分`, '地圖標示', widthHint(row.widthCm, role))
              : row.local?.widthBandCm && reading(`局部路寬約 ${row.local.widthBandCm[0]}–${row.local.widthBandCm[1]} 公分`, '展示', widthHint(row.local.widthBandCm[0], role))}
            {row.tier && row.grade !== null && reading(`坡度 ${Math.abs(row.grade)}% · ${uphillLabels[role][row.tier]}`, '地圖標示')}
          </span>
        </button>
        {row.field && <button className="planner-condition-source" type="button" onClick={() => { if (row.field) onField(row.field.id) }}>
          實勘 · {row.field.name} · {row.field.attention}
        </button>}
        {row.local?.street ? <a className="planner-condition-source" href={row.local.street.url} target="_blank" rel="noreferrer">
          街景 · {row.local.name} · {row.local.street.date}
        </a> : row.frame && <a className="planner-condition-source" href={row.frame.link} target="_blank" rel="noreferrer">
          附近街景 · {row.frame.material}{row.frame.point.date && ` · ${row.frame.point.date}`}
        </a>}
        {row.localField && row.localField.id !== row.field?.id && <button className="planner-condition-source" type="button"
          value={row.localField.id} onClick={event => onField(event.currentTarget.value)}>實勘 · {row.localField.name}</button>}
      </li>)}
    </ol>
  </section>
}
