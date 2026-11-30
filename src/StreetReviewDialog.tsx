import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import { Camera, ExternalLink, MessageSquare, X } from 'lucide-react'
import { fieldObservation } from './field-observations'
import { inRoutingBounds, pilotRoutingBounds } from './routing-network'
import { FieldSlopeReading } from './SlopeReference'
import { roadEvidence, streetEvidenceDistance, streetEvidenceRadiusM, streetReviewBounds } from './street-evidence'
import type { StreetReviewFocus } from './street-evidence'
import type { Coordinate } from './types'
import type { ContributionTask } from './Community'
import type { CommunityReport } from './community-model'
import PhotoGallery from './PhotoGallery'
import WorkbookImages from './WorkbookImages'

const dataRoot = '/data/street-review'
const kinds = {
  issue: ['街景可見問題', '#a0452b'], local: ['局部障礙與旁通', '#8a3d66'], pending: ['優先補照', '#805312'],
  near: ['有近照，待量測', '#185985'], camera: ['照片取景位置', '#5e4e8e'],
  measured: ['現地紀錄', '#17685e'],
} as const
const books = { photos: '完整街景照片總表', issues: '街景問題判讀', survey: '待現勘與量測清單', coverage: '覆蓋圖資料' }
const coverageLabels = ['缺近照支持', '僅一端有近照', '兩端有近照']
const coverageColors = ['#667785', '#ab701b', '#0b7c6b']
function StreetImage({ links }: { links: string[] }) {
  const [opened,setOpened]=useState(false)
  const imageKey=links.flatMap(link=>{
    try {
      const url=new URL(link)
      const key=url.searchParams.get('pKey')
      return url.protocol==='https:' && ['www.mapillary.com','mapillary.com'].includes(url.hostname) && key && /^\d{5,30}$/.test(key) ? [key] : []
    } catch { return [] }
  })[0]
  if (!imageKey) return null
  return <div className="street-review-image">
    {!opened ? <button type="button" className="button secondary" onClick={()=>setOpened(true)}><Camera size={16} aria-hidden="true" />站內預覽 Mapillary</button>
      : <><iframe src={`https://www.mapillary.com/embed?image_key=${imageKey}&style=photo`} title="Mapillary 街景原始影像" loading="lazy" referrerPolicy="strict-origin" />
        <p>由 Mapillary 提供影像。若預覽無法顯示，可用下方連結開啟原圖。</p></>}
  </div>
}
type Kind = keyof typeof kinds
type KindFilter = Kind | 'all'
type Point = { id:string; kind:Kind; name:string; coordinate:Coordinate; status?:string; note?:string; check?:string
  date?:string; platform?:string; roads?:string; position?:string; reference?:string; links:string[]; table:string; row:number }
type Table = {id:string; book:keyof typeof books; title:string; rows:number}
type Index = { points:Point[]; tables:Table[] }
type Coverage = { lines:[string,number,number,Coordinate[]][]; roads:Record<string,[string,string]>; stats:number[][] }
type Row = [number, Record<string,string|[string,string]>]
const sitePhotosByRecord: Partial<Record<string, string>> = {
  F01: 'field-curb-incline', F03: 'field-library-ramp', F04: 'field-library-ramp',
  F05: 'field-bricks', F06: 'field-boya-ramp', F09: 'field-tile-incline',
  F10: 'field-redline-incline', F11: 'field-road-incline',
}
const kindPriority: Record<Kind, number> = { measured: 0, local: 0, issue: 0, near: 1, pending: 1, camera: 2 }

async function read<T>(file:string, signal:AbortSignal):Promise<T> {
  const response = await fetch(`${dataRoot}/${file}.json`,{signal})
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

const latLng = ([lon, lat]:Coordinate):L.LatLngTuple => [lat,lon]
const [west, south, east, north] = streetReviewBounds
const campusBounds: L.LatLngBoundsExpression = [[south,west],[north,east]]

function ReviewMap({ coverage, mode, points, selected, focus, onSelect, onRoad }: {
  coverage:Coverage; mode:0|1; points:Point[]; selected?:Point; onSelect:(point:Point)=>void; onRoad:(id:string,state:number)=>void
  focus?: StreetReviewFocus
}) {
  const target = useRef<HTMLDivElement>(null)
  const view = useRef<L.Map|null>(null)
  const roads = useRef<L.LayerGroup|null>(null)
  const markers = useRef<L.LayerGroup|null>(null)
  const select = useRef({onSelect,onRoad})
  useEffect(()=>{select.current={onSelect,onRoad}},[onSelect,onRoad])
  useEffect(()=>{
    const map = L.map(target.current!, {maxZoom:20}).fitBounds(campusBounds)
    view.current=map
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxNativeZoom:19,maxZoom:20,
      attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map)
    roads.current=L.layerGroup().addTo(map)
    markers.current=L.layerGroup().addTo(map)
    const observer = new ResizeObserver(()=>map.invalidateSize())
    observer.observe(target.current!)
    return ()=>{observer.disconnect();map.remove();view.current=null;roads.current=null;markers.current=null}
  },[])
  useEffect(()=>{
    const map=view.current
    if (!map) return
    if (!focus) { map.fitBounds(campusBounds, {animate:false}); return }
    const coordinates=focus.coordinates.map(latLng)
    const area=coordinates.length===1
      ? L.circle(coordinates[0], {radius:streetEvidenceRadiusM, color:'#275177', weight:2, dashArray:'4 4', fillOpacity:.06, interactive:false})
      : L.polyline(coordinates, {color:'#275177', weight:6, opacity:.55, interactive:false})
    area.addTo(map).bringToBack()
    map.fitBounds(area.getBounds().pad(.25),{maxZoom:18,padding:[22,22],animate:false})
    return ()=>{area.remove()}
  },[focus])
  useEffect(()=>{
    const layer=roads.current
    if (!layer) return
    layer.clearLayers()
    const paths = new Map<string, { road:string; state:number; lines:L.LatLngTuple[][] }>()
    for (const [road,before,after,coords] of coverage.lines) {
      const state=mode===0?before:after
      const key=`${road}/${state}`
      const line=coords.map(latLng)
      const existing=paths.get(key)
      if (existing) existing.lines.push(line)
      else paths.set(key,{road,state,lines:[line]})
    }
    for (const {road,state,lines} of paths.values()) {
      L.polyline(lines,{className:'street-coverage-line',color:coverageColors[state],weight:3,opacity:.75,
        dashArray:state===0?'4 5':state===1?'9 4':undefined}).on('click',()=>select.current.onRoad(road,state)).addTo(layer)
    }
    markers.current?.eachLayer(marker=>{if(marker instanceof L.CircleMarker) marker.bringToFront()})
  },[coverage,mode])
  useEffect(()=>{
    const layer=markers.current
    if (!layer) return
    layer.clearLayers()
    for (const point of points) {
      const color=kinds[point.kind][1]
      L.circleMarker(latLng(point.coordinate),{radius:5,color:'#fff',weight:1.5,fillColor:color,fillOpacity:1})
        .on('click',()=>select.current.onSelect(point)).addTo(layer)
    }
  },[points])
  useEffect(()=>{
    const map=view.current
    if (!map || !selected) return
    const point=latLng(selected.coordinate)
    const halo=L.circleMarker(point,{radius:9,color:'#17283a',weight:3,fill:false,interactive:false}).addTo(map)
    if (!map.getBounds().pad(-.08).contains(point)) map.panTo(point,{animate:false})
    return ()=>{halo.remove()}
  },[selected])
  return <div className="street-review-map" ref={target} role="region" aria-label="臺大室外道路街景覆蓋地圖" />
}

function Records({tables, initialTable, initialRow}: {tables:Table[]; initialTable?:string; initialRow?:number}) {
  const [table,setTable]=useState(initialTable??tables[0]?.id??'')
  const [query,setQuery]=useState('')
  const [focusRow,setFocusRow]=useState(initialRow)
  const [pictureRow,setPictureRow]=useState<number>()
  const [rows,setRows]=useState<Row[]>([])
  const [limit,setLimit]=useState(24)
  const [status,setStatus]=useState('')
  useEffect(()=>{
    const controller=new AbortController()
    setRows([]);setLimit(24);setStatus('讀取工作表…')
    read<Row[]>(table,controller.signal).then(data=>{if(!controller.signal.aborted){setRows(data);setStatus('')}})
      .catch(()=>{if(!controller.signal.aborted)setStatus('工作表無法載入，請稍後重開。')})
    return ()=>controller.abort()
  },[table])
  const matches=useMemo(()=>{
    const word=query.trim().toLocaleLowerCase()
    return rows.filter(([number,cells])=>focusRow!==undefined ? number===focusRow :
      !word || String(number)===word || Object.values(cells).some(cell=>(Array.isArray(cell)?cell[0]:cell).toLocaleLowerCase().includes(word)))
  },[rows,query,focusRow])
  const columns=useMemo(()=>[...new Set(rows.flatMap(([,cells])=>Object.keys(cells)))].sort((a,b)=>a.length-b.length||a.localeCompare(b)),[rows])
  return <section className="street-review-tables" aria-label="來源工作表">
    <div className="street-review-inputs">
      <label>工作表<select aria-label="工作表" value={table} onChange={event=>{setTable(event.target.value);setFocusRow(undefined);setPictureRow(undefined);setQuery('')}}>
        {Object.entries(books).map(([id,label])=>{
          const group=tables.filter(item=>item.book===id)
          return group.length>0 && <optgroup key={id} label={label}>{group.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</optgroup>
        })}
      </select></label>
      <label>搜尋表內資料<input value={query} onChange={event=>{setQuery(event.target.value);setFocusRow(undefined);setLimit(24)}} placeholder="例如 N0123 或 水杉道" /></label>
    </div>
    {focusRow!==undefined && <button className="button plain" onClick={()=>setFocusRow(undefined)}>顯示整張工作表</button>}
    <p role="status">{status || `${matches.length.toLocaleString()} 列`}</p>
    {pictureRow!==undefined && tables.filter(item=>item.id===table).map(item=><WorkbookImages key={`${table}-${pictureRow}`} sheet={item.title} row={pictureRow} book={books[item.book]} />)}
    <div className="street-review-table-scroll" tabIndex={0} role="region" aria-label="工作表內容">
      <table><thead><tr><th scope="col">原列</th>{columns.map(column=><th scope="col" key={column}>{column}</th>)}</tr></thead><tbody>
        {matches.slice(0,limit).map(([number,cells])=><tr key={number}><th scope="row"><button type="button" className="button plain" aria-label={`選擇第 ${number} 列的圖片`} onClick={()=>setPictureRow(number)}>{number}</button></th>{columns.map(column=>{
          const cell=cells[column]
          return <td key={column}>{Array.isArray(cell)?<a href={cell[1]} target="_blank" rel="noreferrer">{cell[0]===cell[1]?'查看來源':cell[0]}</a>:cell}</td>
        })}</tr>)}
      </tbody></table>
    </div>
    {matches.length>limit && <button className="button secondary" onClick={()=>setLimit(limit+24)}>顯示更多列</button>}
  </section>
}

export default function StreetReviewDialog({focus: initialFocus,tasks,onClose,onField,onReport,reports,onViewReport}:{
  focus?:StreetReviewFocus; tasks?:boolean; onClose:()=>void; onField?:(id:string)=>void; onReport?:(coordinate:Coordinate,task?:ContributionTask)=>void
  reports:CommunityReport[]; onViewReport?:(segmentId:string)=>void
}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const detailTitle=useRef<HTMLHeadingElement>(null)
  const [data,setData]=useState<{index:Index;coverage:Coverage}>()
  const [error,setError]=useState(false)
  const [attempt,setAttempt]=useState(0)
  const [tab,setTab]=useState<'map'|'tables'>('map')
  const [focus,setFocus]=useState(initialFocus)
  const [kind,setKind]=useState<KindFilter>(tasks?'pending':initialFocus?'all':'issue')
  const [mode,setMode]=useState<0|1>(1)
  const [query,setQuery]=useState('')
  const [limit,setLimit]=useState(24)
  const [selected,setSelected]=useState<Point>()
  const [road,setRoad]=useState<{id:string;state:number}>()
  const [selectedRow,setSelectedRow]=useState<Point>()
  useEffect(()=>{dialog.current?.showModal()},[])
  useEffect(()=>{
    const controller=new AbortController()
    setError(false)
    Promise.all([read<Index>('index',controller.signal),read<Coverage>('coverage',controller.signal)])
      .then(([index,coverage])=>{if(!controller.signal.aborted)setData({index,coverage})})
      .catch(()=>{if(!controller.signal.aborted)setError(true)})
    return ()=>controller.abort()
  },[attempt])
  const scopedPoints=useMemo(()=>{
    const points=data?.index.points??[]
    if (road) return roadEvidence(points,road.id).map(point=>({point,distanceM:null}))
    if (!focus) return points.map(point=>({point,distanceM:null}))
    return points.map(point=>({point,distanceM:streetEvidenceDistance(point.coordinate,focus)}))
      .filter(({distanceM})=>distanceM<=streetEvidenceRadiusM)
      .sort((a,b)=>kindPriority[a.point.kind]-kindPriority[b.point.kind]||a.distanceM-b.distanceM)
  },[data,focus,road])
  const counts=useMemo(()=>{
    const values: Partial<Record<Kind,number>> = {}
    for (const {point} of scopedPoints) values[point.kind]=(values[point.kind]??0)+1
    return values
  },[scopedPoints])
  const matches=useMemo(()=>{
    const term=query.trim().toLocaleLowerCase()
    return scopedPoints.filter(({point})=>(kind==='all'||point.kind===kind)&&(!term||[point.id,point.name,point.roads,point.reference,point.status]
      .some(value=>value?.toLocaleLowerCase().includes(term))))
  },[scopedPoints,kind,query])
  const points=useMemo(()=>matches.map(({point})=>point),[matches])
  const stats=data?.coverage.stats[mode]
  const pct=stats ? (100*stats[2]/stats.reduce((a,b)=>a+b,0)).toFixed(1) : ''
  const choose=(point:Point)=>{
    setSelected(point)
    requestAnimationFrame(()=>{
      detailTitle.current?.focus({preventScroll:true})
      detailTitle.current?.scrollIntoView({block:'nearest'})
    })
  }
  const resetScope=()=>{setFocus(undefined);setRoad(undefined);setSelected(undefined);setKind('issue');setQuery('');setLimit(24)}
  const fieldId=selected?.kind==='measured' && selected.reference ? sitePhotosByRecord[selected.reference] : undefined
  const field=fieldId ? fieldObservation(fieldId) : undefined
  const status=selected?.status?.replace(/^(?:超過|等於|低於) 4°｜/, '')
  const showReport=selected && onReport && selected.kind!=='camera' && selected.position!=='相機位置' &&
    inRoutingBounds(selected.coordinate,pilotRoutingBounds)
  const task:ContributionTask | undefined = selected?.kind === 'pending' || selected?.kind === 'near'
    ? {name:selected.name, reference:selected.id,kind:selected.kind==='pending'?'photo':'width'} : undefined
  const update = task && reports.find(report => report.message.startsWith(`點位 ${task.reference}｜`) &&
    (task.kind==='photo' ? !!report.photoUrl : report.measurements?.widthCm!=null))
  return <dialog ref={dialog} className="street-review" data-context={!!focus} aria-labelledby="street-review-title" onCancel={event=>{event.preventDefault();onClose()}}>
    <header className="street-review-head"><div><h1 id="street-review-title">{tasks?'幫忙補校園路況':'臺大校園街景'}</h1>
      <p>{tasks?'從待現勘工作表選一個你會經過的點，補上照片或量測。':'街景是拍攝當時的參考。點位只代表畫面觀察或單點量測，整段路的通行條件仍需確認。'}</p></div>
      <button type="button" className="icon-button" aria-label="關閉校園街景" onClick={onClose}><X aria-hidden="true" size={22}/></button>
    </header>
    <nav className="street-review-tabs" aria-label="街景資料檢視">
      <button className="button secondary" aria-pressed={tab==='map'} onClick={()=>setTab('map')}>覆蓋地圖</button>
      <button className="button secondary" aria-pressed={tab==='tables'} onClick={()=>{setSelectedRow(undefined);setTab('tables')}}>來源工作表{data?`（${data.index.tables.length}）`:''}</button>
    </nav>
    {error ? <p role="alert">街景資料無法載入。 <button className="button secondary" onClick={()=>setAttempt(n=>n+1)}>重新載入</button></p>
      : !data ? <p role="status">載入街景資料…</p>
      : tab==='tables' ? <Records tables={data.index.tables} initialTable={selectedRow?.table} initialRow={selectedRow?.row}/>
      : <div className="street-review-layout">
        <section className="street-review-map-section" aria-label="道路近照覆蓋">
          {!focus&&<div className="street-review-map-tools"><label>覆蓋版本 <select value={mode} onChange={event=>{
            setMode(event.target.value==='0'?0:1)
            if(road){setRoad(undefined);setSelected(undefined);setKind('issue')}
          }}><option value="1">補照後</option><option value="0">補照前</option></select></label>
            <strong>約 {pct}% 的樣本道路長度兩端有近照</strong></div>}
          <ReviewMap coverage={data.coverage} mode={mode} points={points} selected={selected} focus={focus} onSelect={choose}
            onRoad={(id,state)=>{setRoad({id,state});setSelected(undefined);setQuery('');setKind('all');setLimit(24)}} />
          <ul className="street-review-legend" aria-label="覆蓋圖例">{coverageLabels.map((label,i)=><li key={label}>
            <span style={{borderTopColor:coverageColors[i],borderTopStyle:i===2?'solid':'dashed'}} aria-hidden="true"/>{label}</li>)}</ul>
        </section>
        <section className="street-review-panel" aria-label="街景點位查詢">
          {(road||focus)&&<div className="street-review-scope">
            <h2>{road ? data.coverage.roads[road.id]?.[0]||'未命名道路' : focus?.name}</h2>
            <p>{road ? [`路段 ${road.id}`,coverageLabels[road.state],data.coverage.roads[road.id]?.[1]].filter(Boolean).join(' · ')
              : `${focus?.coordinates.length===1?'地點':'路段'}周圍 ${streetEvidenceRadiusM} 公尺內`}</p>
            <button type="button" className="button plain" onClick={resetScope}>查看全校街景</button>
          </div>}
          <div className="street-review-inputs"><label>點位類型<select value={kind} onChange={event=>{setKind(event.target.value as KindFilter);setSelected(undefined);setLimit(24)}}>
            <option value="all">所有類型（{scopedPoints.length.toLocaleString()}）</option>
            {Object.entries(kinds).map(([value,[label]])=><option key={value} value={value}>{label}（{(counts[value as Kind]??0).toLocaleString()}）</option>)}
          </select></label><label>搜尋點位<input placeholder="例如 N0123 或 水杉道" value={query}
            onChange={event=>{setQuery(event.target.value);setSelected(undefined);setLimit(24)}} /></label></div>
          {selected&&<div className="street-review-detail"><h2 tabIndex={-1} ref={detailTitle}>{selected.name||selected.id}</h2>
            <p>{[kinds[selected.kind][0],selected.position,selected.date,selected.platform].filter(Boolean).join(' · ')}</p>
            {status&&<p><strong>{status}</strong></p>}
            {field ? <>
              <p>{field.note}</p>
              <FieldSlopeReading point={field} />
              <details><summary>這筆工作表的紀錄</summary><p>{selected.note}</p></details>
            </> : selected.note&&<p>{selected.note}</p>}
            {field?.photos.length ? <PhotoGallery key={field.id} photos={field.photos} /> : null}
            <StreetImage key={selected.id} links={selected.links} />
            {data.index.tables.filter(item=>item.id===selected.table).map(item=><WorkbookImages key={selected.id} sheet={item.title} row={selected.row} book={books[item.book]} />)}
            {selected.check&&<p>{selected.check}</p>}
            <p>{[selected.id,selected.roads,selected.reference].filter(Boolean).join(' · ')}</p>
            <div className="street-review-links">{selected.links.map((url,i)=><a className="button secondary" key={url} href={url} target="_blank" rel="noreferrer">
              {url.includes('mapillary.com')?'開啟 Mapillary':url.includes('google')||url.includes('goo.gl')?'開啟 Google 街景':`查看影像來源 ${i+1}`}<ExternalLink size={15} aria-hidden="true"/></a>)}
            {field && onField && <button type="button" className="button secondary" onClick={()=>onField(field.id)}><Camera size={16} aria-hidden="true"/>查看現場照片與量測</button>}
            {showReport && <button type="button" className="button secondary" onClick={()=>onReport(selected.coordinate,task)}><MessageSquare size={16} aria-hidden="true"/>{task?.kind==='photo'?'補這一點的近照':task?.kind==='width'?'補這一點的淨寬':'回報附近路況'}</button>}
            {update && onViewReport && <button type="button" className="button secondary" onClick={()=>onViewReport(update.segmentId)}>查看使用者補充</button>}
            <button className="button secondary" onClick={()=>{setSelectedRow(selected);setTab('tables')}}>對照原表</button></div>
          </div>}
          <p role="status">{points.length.toLocaleString()} 筆點位</p>
          {!points.length&&<p>{query||kind!=='all'?'可換個關鍵字或選擇所有類型。':road?'工作表沒有這段道路的關聯點。':'這個範圍內暫無街景紀錄。'}</p>}
          <ul className="street-review-points">{matches.slice(0,limit).map(({point,distanceM})=><li key={point.id}>
            <button aria-pressed={selected?.id===point.id} onClick={()=>choose(point)}><strong>{point.name||point.id}</strong>
              <span>{[kinds[point.kind][0],point.id,point.position,distanceM===null?null:`約 ${Math.round(distanceM)} 公尺`].filter(Boolean).join(' · ')}</span></button>
          </li>)}</ul>
          {points.length>limit&&<button className="button secondary" onClick={()=>setLimit(limit+24)}>顯示更多點位</button>}
        </section>
      </div>}
  </dialog>
}
