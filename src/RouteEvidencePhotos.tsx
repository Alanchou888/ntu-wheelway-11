import { useEffect, useId, useMemo, useState } from 'react'
import { FastForward, Map, Pause, Play, Rewind } from 'lucide-react'
import PhotoGallery from './PhotoGallery'
import { inStreetReviewArea, routeStreetFrames, streetEvidenceDistance, streetReviewDataRoot } from './street-evidence'
import type { StreetReviewIndex } from './street-evidence'
import type { CatalogPlace, Coordinate } from './types'
import type { TourController } from './useRouteTour'

interface Props {
  coordinates: Coordinate[]
  places: CatalogPlace[]
  onField: (id: string) => void
  index?: StreetReviewIndex
  failed: boolean
  tour: TourController
  onPlayback: () => void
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

function StreetPreview({ imageKey, date, link }: { imageKey: string; date?: string; link: string }) {
  const [photo, setPhoto] = useState<{ imageUrl: string; author: string }>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch(`/api/street-preview/${imageKey}`, { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('Street photo unavailable')
      return response.json() as Promise<{ imageUrl: string; author: string }>
    }).then(setPhoto).catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    return () => controller.abort()
  }, [imageKey])

  return <>
    <div className="planner-street-image">
      {failed ? <span>這段用地圖預覽</span>
        : photo ? <img src={photo.imageUrl} alt="沿途街景" onError={() => setFailed(true)} />
          : <span>載入街景…</span>}
    </div>
    <p className="planner-street-credit">
      <a href={link} target="_blank" rel="noreferrer">Mapillary</a>
      {photo && !failed && <> · {photo.author}</>}
      {date && ` · ${date}`}
      {photo && !failed && <> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a></>}
    </p>
  </>
}

export default function RouteEvidencePhotos({ coordinates, places, onField, index, failed, tour, onPlayback }: Props) {
  const headingId = useId()
  const frames = useMemo(() => routeStreetFrames(index?.points ?? [], coordinates), [coordinates, index])
  const field = useMemo(() => {
    const distance = (point: Coordinate) => streetEvidenceDistance(point, { name: '', coordinates })
    return places.filter(place => place.category === 'field' && place.photos.length > 0)
      .map(place => ({ place, distanceM: distance(place.coordinate) }))
      .filter(item => item.distanceM <= 150)
      .sort((a, b) => a.distanceM - b.distanceM)[0]
  }, [coordinates, places])
  const finished = tour.engaged && tour.distanceM >= tour.model.distanceM
  // Show only local images during the preview. The map covers gaps without jumping ahead.
  const street = tour.engaged
    ? frames.filter(frame => Math.abs(frame.alongM - tour.distanceM) <= 26)
      .reduce<(typeof frames)[number] | undefined>((best, frame) => !best ||
        Math.abs(frame.alongM - tour.distanceM) < Math.abs(best.alongM - tour.distanceM) ? frame : best, undefined)
    : frames[0]
  const distanceLabel = (distanceM: number) => distanceM < 1 ? '在路線上' : `距路線約 ${Math.round(distanceM)} 公尺`

  return <section className="planner-route-photos" aria-labelledby={headingId}>
    <h3 id={headingId}>沿途街景與照片</h3>
    <div className="planner-route-street-controls" role="group" aria-label="街景播放控制">
      <button className="button secondary" type="button" disabled={!tour.engaged || tour.distanceM <= 0}
        aria-label="後退 8 秒" onClick={() => tour.skipContinuous(-8)}>
        <Rewind size={16} aria-hidden="true" />後退
      </button>
      <button className="button primary" type="button" disabled={tour.reducedMotion || !tour.position} onClick={onPlayback}>
        {tour.playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} fill="currentColor" aria-hidden="true" />}
        {tour.playing ? '暫停' : finished ? '重播' : '播放'}
      </button>
      <button className="button secondary" type="button" disabled={!tour.position || finished}
        aria-label="快進 8 秒" onClick={() => tour.skipContinuous(8)}>
        <FastForward size={16} aria-hidden="true" />快進
      </button>
    </div>
    {finished && <p className="planner-source-note" role="status">已到終點 B</p>}
    {tour.reducedMotion && <p className="planner-source-note">裝置已啟用減少動態，可手動後退或快進。</p>}
    {street ? <div className="planner-photo-card">
      <StreetPreview key={street.key} imageKey={street.key} date={street.point.date} link={street.link} />
      {reviewedPavement[street.key] && <p><strong>街景判讀</strong> · {reviewedPavement[street.key]}</p>}
    </div> : tour.engaged ? <div className="planner-map-only" role="status"><Map size={20} aria-hidden="true" />這段用地圖預覽</div>
      : <p className="planner-source-note" role="status">{failed ? '街景暫時無法載入，仍可播放地圖。' : index || !coordinates.some(inStreetReviewArea)
        ? '這條路線可使用地圖預覽。' : '正在找路線附近的街景…'}</p>}
    {field && <div className="planner-photo-card" key={field.place.id}>
      <p><strong>{field.place.name}</strong><br />團隊實勘 · 紀錄點{distanceLabel(field.distanceM)}</p>
      <PhotoGallery photos={field.place.photos} onOpen={tour.pause} />
      <button type="button" className="button secondary" onClick={() => onField(field.place.id)}>查看實勘點</button>
    </div>}
  </section>
}
