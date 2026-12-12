import { ArrowLeft, Camera, ChevronLeft, ChevronRight } from 'lucide-react'
import { mapillaryKey, nearbyPhoto } from './street-evidence'
import type { StreetReviewPoint } from './street-evidence'

export function NearbyPhoto({point}: {point: StreetReviewPoint}) {
  const photo = nearbyPhoto(point)
  if (!photo) return null
  return <figure className="nearby-photo">
    <img src={`/field/${photo.frame}.jpg`} alt={`${photo.name}附近的路面`} />
    <figcaption>{photo.description}</figcaption>
  </figure>
}

export function streetPointLabel(point: StreetReviewPoint) {
  const photo = nearbyPhoto(point)
  if (photo) return photo.name + '附近照片'
  return point.kind === 'camera' ? (point.platform === 'Google' ? 'Google 街景' : 'Mapillary 街景') : point.name
}

export default function StreetMapPanel({ title, points, selected, loading, failed, onChoose, onClose, onSources }: {
  title: string
  points: StreetReviewPoint[]
  selected?: StreetReviewPoint
  loading: boolean
  failed: boolean
  onChoose: (point: StreetReviewPoint) => void
  onClose: () => void
  onSources: (point?: StreetReviewPoint) => void
}) {
  const index = points.findIndex(point => point.id === selected?.id)
  const key = selected?.links.map(mapillaryKey).find(Boolean)
  return <section className="street-map-panel" aria-labelledby="street-map-heading">
    <button className="back-link" onClick={onClose}><ArrowLeft size={17} aria-hidden="true" />關閉街景</button>
    <h1 id="street-map-heading" tabIndex={-1}>{title}</h1>
    {selected && <article className="street-map-photo" aria-label="選取的街景">
      <h2 id="street-map-photo-heading" tabIndex={-1}>{streetPointLabel(selected)}</h2>
      <NearbyPhoto point={selected} />
      {!nearbyPhoto(selected) && selected.date && <p className="street-map-date">拍攝於 {selected.date}</p>}
      {key && <iframe key={key} src={`https://www.mapillary.com/embed?image_key=${key}&style=photo`}
        title="Mapillary 街景照片" referrerPolicy="strict-origin" />}
      {!nearbyPhoto(selected) && selected.note && <p>{selected.note}</p>}
      <div className="street-map-links">
        {selected.links.map((url, i) => <a key={url} href={url} target="_blank" rel="noreferrer">
          {mapillaryKey(url) ? '在 Mapillary 查看' : /google|goo\.gl/.test(url) ? '在 Google 街景查看' : `查看照片 ${i + 1}`}
        </a>)}
        <button className="button plain" onClick={() => onSources(selected)} aria-haspopup="dialog">查看這筆來源</button>
      </div>
      {index >= 0 && <div className="street-map-stepper">
        <button type="button" className="icon-button" aria-label="上一個街景點" disabled={index === 0} onClick={() => onChoose(points[index - 1])}><ChevronLeft aria-hidden="true" size={20} /></button>
        <span aria-live="polite">{index + 1} / {points.length}</span>
        <button type="button" className="icon-button" aria-label="下一個街景點" disabled={index + 1 === points.length} onClick={() => onChoose(points[index + 1])}><ChevronRight aria-hidden="true" size={20} /></button>
      </div>}
    </article>}
    {loading ? <p role="status">載入街景…</p> : failed ? <p role="status">街景暫時無法載入。</p>
      : points.length ? <ol className="street-map-points" aria-label="可查看的街景">
        {points.map((point, i) => <li key={point.id}><button type="button" onClick={() => onChoose(point)} aria-pressed={point.id === selected?.id}>
          <Camera size={17} aria-hidden="true" /><span>{i + 1}. {streetPointLabel(point)}{!nearbyPhoto(point) && point.date && <small>{point.date}</small>}</span>
        </button></li>)}
      </ol> : <p role="status">這一帶沒有可查看的街景。</p>}
    <button className="button plain" onClick={() => onSources()} aria-haspopup="dialog">街景資料來源</button>
  </section>
}
