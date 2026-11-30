import { angleTiers, gradeDegrees, gradeTier, slopeTiers, uphillLabels } from './slope-reference'
import type { SlopeTier, TravelRole } from './slope-reference'
import { formatFieldAngle } from './field-observations'
import type { FieldObservation } from './field-observations'
import './slope-reference.css'

function SlopeTag({ tier, role }: { tier: SlopeTier; role?: TravelRole }) {
  return <span className={`slope-tag slope-tag-${tier}`}>{role ? uphillLabels[role][tier] : slopeTiers[tier].label}</span>
}

export function GradeReading({ grade, role, compact }: { grade: number | null; role?: TravelRole; compact?: boolean }) {
  const tier = gradeTier(grade)
  if (grade === null || !tier) return <span>未知</span>
  return <span className="slope-reading">
    <strong>{Math.abs(grade)}%</strong>{!compact && <span>（約 {gradeDegrees(grade).toFixed(2)}°）</span>}<SlopeTag tier={tier} role={role} />
  </span>
}

export function PointSlopeReference({ readings }: { readings: number[] }) {
  const tiers = angleTiers(readings)
  if (!tiers.length) return null
  return <span className="slope-point-reference">
    <small>若沿行進方向量測，可對照</small>
    <span className="slope-tag-list">{tiers.map(tier => <SlopeTag tier={tier} key={tier} />)}</span>
  </span>
}

export function FieldSlopeReading({ point }: { point: FieldObservation }) {
  const readings = point.angles?.flatMap(reading => reading.degrees ?? []) ?? []
  if (!readings.length) return point.facilityCategory === 'ramp' || point.angles
    ? <p className="field-grade">坡度尚無可確認讀值。</p> : null
  const min = Math.min(...readings)
  const max = Math.max(...readings)
  const range = min !== max
  return <dl className="field-readings"><div>
    <dt>手機單點傾角{range && '範圍'} · 方向未記錄</dt>
    <dd><strong>{range ? `${formatFieldAngle(min)} 至 ${formatFieldAngle(max)}` : formatFieldAngle(min)}</strong></dd>
    {point.facilityCategory === 'ramp' && <dd><PointSlopeReference readings={readings} /></dd>}
  </div></dl>
}

export function SlopeGuide() {
  return <details className="slope-guide">
    <summary>坡度標籤怎麼看</summary>
    <ul>{Object.entries(slopeTiers).map(([key, tier]) => <li key={key}>
      <strong>{tier.label}</strong><span>{tier.range}{key === 'mid' && '（約 8.33% 為上限）'} · {tier.angleRange}</span>
    </li>)}</ul>
    <p>標籤參考無障礙通路的 5% 縱坡設計建議，以及一般坡道 1:12 的設計基準。實際上坡難度也受坡長、路面與輪椅規格影響。</p>
    <p>手動輪椅與陪同者會看到推行費力程度，電動輪椅會看到坡度與控制提示。身分會記在這個瀏覽器，路線排序使用「選路偏好」。</p>
    <p>單點傾角用手機讀值。量測方向未記錄時，只能以「若沿行進方向量測」對照上述標籤。</p>
    <ul className="slope-sources">
      <li><a href="https://www.nlma.gov.tw/filesys/file/chinese/law/c1130912-1.pdf" target="_blank" rel="noreferrer">市區道路及附屬工程設計規範 14.2</a></li>
      <li><a href="https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=D0070156&flno=20" target="_blank" rel="noreferrer">市區道路及附屬工程設計標準第 20 條</a></li>
      <li><a href="https://www.nlma.gov.tw/uploads/files/e9abb44ff171074d23a7d1d5ee35b4a4.pdf#page=25" target="_blank" rel="noreferrer">建築物無障礙設施設計規範 206.2.3</a></li>
    </ul>
  </details>
}
