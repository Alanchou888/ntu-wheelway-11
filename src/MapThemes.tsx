import { MapPin, MessageSquare, Mountain, Route } from 'lucide-react'
import type { MapTheme } from './types'
import { slopeTiers } from './slope-reference'

export const mapThemes = [
  { id: 'routes' as const, label: '路線', Icon: Route, description: '查看規劃路線與試走紀錄' },
  { id: 'conditions' as const, label: '路況', Icon: MessageSquare, description: '近期回報與障礙位置' },
  { id: 'slope' as const, label: '坡度', Icon: Mountain, description: '查看各段最大坡度' },
  { id: 'facilities' as const, label: '設施', Icon: MapPin, description: '查找附近設施' },
]

export function ThemeChooser({ theme, onChange, showSlope = true }: { theme: MapTheme; onChange: (theme: MapTheme) => void; showSlope?: boolean }) {
  return <div className="map-theme-options" role="group" aria-label="地圖主題">{mapThemes.filter(item => showSlope || item.id !== 'slope').map(({ id, label, Icon, description }) => <button key={id} type="button" aria-pressed={theme === id} onClick={() => onChange(id)}><Icon size={19} aria-hidden="true" /><strong>{label}</strong><small>{description}</small></button>)}</div>
}

export function ThemeLegend({ theme, simulatedSlopes }: { theme: MapTheme; simulatedSlopes: boolean }) {
  if (theme === 'routes') return null
  return <div className="theme-legend-content" aria-label={`${mapThemes.find(t => t.id === theme)?.label}圖例`}>
    <strong>{theme === 'slope' ? `路段最大坡度${simulatedSlopes ? '（示範）' : ''}` : theme === 'conditions' ? '使用者回報' : '設施'}</strong>
    {theme === 'slope' ? <><div className="theme-legend-keys">{Object.entries(slopeTiers).map(([key, tier]) =>
      <span key={key}><i className={`theme-line slope-${key}`} aria-hidden="true" />{tier.range}</span>)}
      <span><i className="theme-line slope-unknown" aria-hidden="true" />全段坡度未記錄</span></div><p>顏色代表該段已記錄的最大坡度。</p></> : theme === 'conditions' ? <><div className="theme-legend-keys"><span><i className="theme-line condition-blocked" />近期回報無法通行</span><span><i className="theme-line condition-difficult" />近期回報通行困難</span><span><i className="theme-line slope-unknown" />其他或尚無回報</span></div><p>數字標記可看整段路的回報，驚嘆號可看使用者標出的位置。</p></> : <p>點選設施可查看位置與資料來源。</p>}
  </div>
}
