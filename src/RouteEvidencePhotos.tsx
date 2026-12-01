import { useEffect, useId, useMemo, useState } from 'react'
import { Play } from 'lucide-react'
import PhotoGallery from './PhotoGallery'
import { mapillaryKey, streetEvidenceDistance, streetEvidenceRadiusM, streetReviewDataRoot } from './street-evidence'
import type { StreetReviewIndex } from './street-evidence'
import type { CatalogPlace, Coordinate } from './types'

interface Props {
  coordinates: Coordinate[]
  places: CatalogPlace[]
  onField: (id: string) => void
  index?: StreetReviewIndex
  failed: boolean
}

// Describe only the visible area in a reviewed frame, not the entire road.
const reviewedPavement: Partial<Record<string, string>> = {
  '808889543377540': '畫面中的車道看起來是柏油鋪面。',
}

export function useStreetReviewIndex(enabled: boolean) {
  const [index, setIndex] = useState<StreetReviewIndex>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!enabled || index || failed) return
    const controller = new AbortController()
    fetch(`${streetReviewDataRoot}/index.json`, { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('Street review index unavailable')
      return response.json() as Promise<StreetReviewIndex>
    }).then(data => {
      if (!controller.signal.aborted) setIndex(data)
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    return () => controller.abort()
  }, [enabled, index, failed])
  return { index, failed }
}

export default function RouteEvidencePhotos({ coordinates, places, onField, index, failed }: Props) {
  const headingId = useId()
  const playbackHintId = useId()
  const { street, field } = useMemo(() => {
    const distance = (point: Coordinate) => streetEvidenceDistance(point, { name: '', coordinates })
    const street = index?.points.flatMap(point => {
      if (point.kind !== 'camera') return []
      const distanceM = distance(point.coordinate)
      if (distanceM > streetEvidenceRadiusM) return []
      const link = point.links.find(link => mapillaryKey(link))
      const key = link && mapillaryKey(link)
      return link && key ? [{ point, link, key, distanceM }] : []
    }).sort((a, b) => a.distanceM - b.distanceM)[0]
    const field = places.filter(place => place.category === 'field' && place.photos.length > 0)
      .map(place => ({ place, distanceM: distance(place.coordinate) }))
      .filter(item => item.distanceM <= 150)
      .sort((a, b) => a.distanceM - b.distanceM)[0]
    return { street, field }
  }, [coordinates, index, places])
  const distanceLabel = (distanceM: number) => distanceM < 1 ? '在路線上' : `距路線約 ${Math.round(distanceM)} 公尺`

  return <section className="planner-route-photos" aria-labelledby={headingId}>
    <h3 id={headingId}>沿途街景與照片</h3>
    {street ? <div className="planner-photo-card" key={street.key}>
      <p><strong>Mapillary 街景</strong> · 取景點{distanceLabel(street.distanceM)}{street.point.date && ` · ${street.point.date}`}</p>
      {reviewedPavement[street.key] && <p><strong>街景判讀</strong> · {reviewedPavement[street.key]}</p>}
      <div className="planner-street-playback" id={playbackHintId}>
        <Play size={17} fill="currentColor" aria-hidden="true" />
        <div><strong>街景可以播放</strong><p>按畫面上方的 ▶，沿拍攝路線往前看。</p></div>
      </div>
      <iframe src={`https://www.mapillary.com/embed?image_key=${street.key}&style=photo`}
        title="Mapillary 街景播放器" aria-describedby={playbackHintId} loading="lazy" referrerPolicy="strict-origin" />
      <a href={street.link} target="_blank" rel="noreferrer">開啟 Mapillary 原圖</a>
    </div> : <p className="planner-source-note" role="status">{failed ? '街景清單暫時無法載入。' : index ? '這條路線附近沒有可直接預覽的街景。' : '正在找路線附近的街景…'}</p>}
    {field && <div className="planner-photo-card" key={field.place.id}>
      <p><strong>{field.place.name}</strong><br />團隊實勘 · 紀錄點{distanceLabel(field.distanceM)}</p>
      <PhotoGallery photos={field.place.photos} />
      <button type="button" className="button secondary" onClick={() => onField(field.place.id)}>查看實勘點</button>
    </div>}
  </section>
}
