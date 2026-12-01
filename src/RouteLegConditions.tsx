import { useMemo, useState } from 'react'
import { MapPin } from 'lucide-react'
import { fieldObservation } from './field-observations'
import { distance, formatDistance, lineMidpoint } from './routes'
import { legShowcase, mappedCondition, routeLegCondition, routeConditionStyles } from './route-showcase'
import { gradeTier, uphillLabels } from './slope-reference'
import { surfaceLabel } from './routing-plan'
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
    const example = legShowcase(leg, frame?.material)
    const midpoint = lineMidpoint(leg.coordinates)
    const nearest = leg.way.name ? undefined : buildings.reduce<{ name: string; meters: number } | undefined>((best, place) => {
      const meters = distance(midpoint, place.coordinate)
      return meters <= 48 && (!best || meters < best.meters) ? { name: place.name, meters } : best
    }, undefined)
    const field = leg.fieldPointIds.flatMap(id => fieldObservation(id) ?? [])
      .find(point => point.attention)
    const material = leg.way.surface ? surfaceLabel(leg.way.surface) : example?.surface
    const mapped = mappedCondition(leg)
    const condition = mapped ?? example?.smoothness
    const grade = leg.way.inclinePercent ?? example?.slope
    const tier = gradeTier(grade ?? null)
    return {
      leg, index, frame, field, material, condition, grade, tier,
      marking: routeLegCondition(leg),
      displayName: nearest ? `${nearest.name}附近 · ${leg.name}` : leg.name,
      materialExample: !leg.way.surface && !!example?.surface,
      conditionExample: !mapped && !!example?.smoothness,
      slopeExample: leg.way.inclinePercent === null && example?.slope !== undefined,
      rough: /顛簸|粗糙|不平/.test(`${condition ?? ''} ${field?.attention ?? ''}`),
      smooth: /平整/.test(condition ?? '') && !/不平/.test(condition ?? '') && !field?.attention,
      incline: leg.way.ramp || tier === 'mid' || tier === 'high' || field?.kind === 'ramp',
    }
  }), [legs, buildings, street])

  const priority = [
    rows.find(row => row.rough),
    rows.find(row => row.tier === 'high') ?? rows.find(row => row.tier === 'mid'),
    rows.find(row => row.smooth),
    rows.find(row => row.frame),
  ]
  const highlights = [...new Set([...priority, ...rows].filter(row => row !== undefined))].slice(0, 4)
  const visible = filter === 'highlights' ? highlights : filter === 'all' ? rows : rows.filter(row => row[filter])
  const reading = (value: string, example: boolean) => <span className="planner-condition-reading">{value}
    {example && <small>展示</small>}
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
            {row.material && reading(row.material, row.materialExample)}
            {row.condition && reading(row.condition, row.conditionExample)}
            {row.tier && row.grade !== undefined && reading(`${Math.abs(row.grade)}% · ${uphillLabels[role][row.tier]}`, row.slopeExample)}
          </span>
        </button>
        {row.field && <button className="planner-condition-source" type="button" onClick={() => { if (row.field) onField(row.field.id) }}>
          實勘 · {row.field.name} · {row.field.attention}
        </button>}
        {row.frame && <a className="planner-condition-source" href={row.frame.link} target="_blank" rel="noreferrer">
          附近街景 · {row.frame.material}{row.frame.point.date && ` · ${row.frame.point.date}`}
        </a>}
      </li>)}
    </ol>
  </section>
}
