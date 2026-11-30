import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import { ExternalLink, X } from 'lucide-react'
import type { Coordinate } from './types'

const dataRoot = '/data/street-review'
const kinds = {
  issue: ['街景可見問題', '#a0452b'], local: ['局部障礙與旁通', '#8a3d66'], pending: ['優先補照', '#805312'],
  near: ['有近照，待量測', '#185985'], camera: ['照片取景位置', '#5e4e8e'],
  measured: ['現地紀錄', '#17685e'],
} as const
const books = { photos: '完整街景照片總表', issues: '街景問題判讀', survey: '待現勘與量測清單', coverage: '覆蓋圖資料' }
const coverageLabels = ['缺近照支持', '僅一端有近照', '兩端有近照']
const coverageColors = ['#667785', '#ab701b', '#0b7c6b']
type Kind = keyof typeof kinds
type Point = { id:string; kind:Kind; name:string; coordinate:Coordinate; status?:string; note?:string; check?:string
  date?:string; platform?:string; roads?:string; position?:string; reference?:string; links:string[]; table:string; row:number }
type Table = {id:string; book:keyof typeof books; title:string; rows:number}
type Index = { points:Point[]; tables:Table[] }
type Coverage = { lines:[string,number,number,Coordinate[]][]; roads:Record<string,[string,string]>; stats:number[][] }
type Row = [number, Record<string,string|[string,string]>]

async function read<T>(file:string, signal:AbortSignal):Promise<T> {
  const response = await fetch(`${dataRoot}/${file}.json`,{signal})
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

const latLng = ([lon, lat]:Coordinate):L.LatLngTuple => [lat,lon]

function ReviewMap({ coverage, mode, points, selected, onSelect, onRoad }: {
  coverage:Coverage; mode:0|1; points:Point[]; selected?:Point; onSelect:(point:Point)=>void; onRoad:(id:string,state:number)=>void
}) {
  const target = useRef<HTMLDivElement>(null)
  const view = useRef<L.Map|null>(null)
  const vectors = useRef<L.LayerGroup|null>(null)
  const select = useRef({onSelect,onRoad})
  useEffect(()=>{select.current={onSelect,onRoad}},[onSelect,onRoad])
  useEffect(()=>{
    const map = L.map(target.current!, {maxZoom:20, preferCanvas:true}).fitBounds([[25.011,121.532],[25.022,121.547]])
    view.current=map
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxNativeZoom:19,maxZoom:20,
      attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map)
    vectors.current=L.layerGroup().addTo(map)
    const observer = new ResizeObserver(()=>map.invalidateSize())
    observer.observe(target.current!)
    return ()=>{observer.disconnect();map.remove();view.current=null;vectors.current=null}
  },[])
  useEffect(()=>{
    const layer=vectors.current
    if (!layer) return
    layer.clearLayers()
    for (const [road,before,after,coords] of coverage.lines) {
      const state=mode===0?before:after
      L.polyline(coords.map(latLng),{color:coverageColors[state],weight:3,opacity:.75,
        dashArray:state===0?'4 5':state===1?'9 4':undefined}).on('click',()=>select.current.onRoad(road,state)).addTo(layer)
    }
    for (const point of points) {
      const color=kinds[point.kind][1]
      L.circleMarker(latLng(point.coordinate),{radius:5,color:'#fff',weight:1.5,fillColor:color,fillOpacity:1})
        .on('click',()=>select.current.onSelect(point)).addTo(layer)
    }
  },[coverage,mode,points])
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
      <label>工作表<select aria-label="工作表" value={table} onChange={event=>{setTable(event.target.value);setFocusRow(undefined);setQuery('')}}>
        {Object.entries(books).map(([id,label])=>{
          const group=tables.filter(item=>item.book===id)
          return group.length>0 && <optgroup key={id} label={label}>{group.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</optgroup>
        })}
      </select></label>
      <label>搜尋表內資料<input value={query} onChange={event=>{setQuery(event.target.value);setFocusRow(undefined);setLimit(24)}} placeholder="例如 N0123 或 水杉道" /></label>
    </div>
    {focusRow!==undefined && <button className="button plain" onClick={()=>setFocusRow(undefined)}>顯示整張工作表</button>}
    <p role="status">{status || `${matches.length.toLocaleString()} 列`}</p>
    <div className="street-review-table-scroll" tabIndex={0} role="region" aria-label="工作表內容">
      <table><thead><tr><th scope="col">原列</th>{columns.map(column=><th scope="col" key={column}>{column}</th>)}</tr></thead><tbody>
        {matches.slice(0,limit).map(([number,cells])=><tr key={number}><th scope="row">{number}</th>{columns.map(column=>{
          const cell=cells[column]
          return <td key={column}>{Array.isArray(cell)?<a href={cell[1]} target="_blank" rel="noreferrer">{cell[0]===cell[1]?'查看來源':cell[0]}</a>:cell}</td>
        })}</tr>)}
      </tbody></table>
    </div>
    {matches.length>limit && <button className="button secondary" onClick={()=>setLimit(limit+24)}>顯示更多列</button>}
  </section>
}

export default function StreetReviewDialog({onClose}:{onClose:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const [data,setData]=useState<{index:Index;coverage:Coverage}>()
  const [error,setError]=useState(false)
  const [attempt,setAttempt]=useState(0)
  const [tab,setTab]=useState<'map'|'tables'>('map')
  const [kind,setKind]=useState<Kind>('issue')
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
  const points=useMemo(()=>{
    const term=query.trim().toLocaleLowerCase()
    return data?.index.points.filter(point=>point.kind===kind&&(!term||[point.id,point.name,point.roads,point.reference]
      .some(value=>value?.toLocaleLowerCase().includes(term))))??[]
  },[data,kind,query])
  const stats=data?.coverage.stats[mode]
  const pct=stats ? (100*stats[2]/stats.reduce((a,b)=>a+b,0)).toFixed(1) : ''
  const choose=(point:Point)=>{setSelected(point);setRoad(undefined)}
  return <dialog ref={dialog} className="street-review" aria-labelledby="street-review-title" onCancel={event=>{event.preventDefault();onClose()}}>
    <header className="street-review-head"><div><h1 id="street-review-title">臺大校園街景</h1>
      <p>街景是拍攝當時的參考。點位只代表畫面觀察或單點量測，整段路的通行條件仍需確認。</p></div>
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
          <div className="street-review-map-tools"><label>覆蓋版本 <select value={mode} onChange={event=>{setMode(event.target.value==='0'?0:1);setRoad(undefined)}}><option value="1">補照後</option><option value="0">補照前</option></select></label>
            <strong>約 {pct}% 的樣本道路長度兩端有近照</strong></div>
          <ReviewMap coverage={data.coverage} mode={mode} points={points} selected={selected} onSelect={choose}
            onRoad={(id,state)=>{setRoad({id,state});setSelected(undefined)}} />
          <ul className="street-review-legend" aria-label="覆蓋圖例">{coverageLabels.map((label,i)=><li key={label}>
            <span style={{borderTopColor:coverageColors[i],borderTopStyle:i===2?'solid':'dashed'}} aria-hidden="true"/>{label}</li>)}</ul>
        </section>
        <section className="street-review-panel" aria-label="街景點位查詢">
          <div className="street-review-inputs"><label>點位類型<select value={kind} onChange={event=>{setKind(event.target.value as Kind);setSelected(undefined);setRoad(undefined);setLimit(24)}}>
            {Object.entries(kinds).map(([value,[label]])=><option key={value} value={value}>{label}</option>)}
          </select></label><label>搜尋點位<input placeholder="例如 N0123 或 水杉道" value={query}
            onChange={event=>{setQuery(event.target.value);setSelected(undefined);setRoad(undefined);setLimit(24)}} /></label></div>
          {road&&<div className="street-review-detail"><h2>{data.coverage.roads[road.id]?.[0]||'未命名道路'}</h2>
            <p>路段 {road.id} · {coverageLabels[road.state]}{data.coverage.roads[road.id]?.[1]&&` · ${data.coverage.roads[road.id][1]}`}</p></div>}
          {selected&&<div className="street-review-detail" aria-live="polite"><h2>{selected.name||selected.id}</h2>
            <p>{[kinds[selected.kind][0],selected.position,selected.date,selected.platform].filter(Boolean).join(' · ')}</p>
            {selected.status&&<p><strong>{selected.status}</strong></p>}
            {selected.note&&<p>{selected.note}</p>}
            {selected.check&&<p>{selected.check}</p>}
            <p>{[selected.id,selected.roads,selected.reference].filter(Boolean).join(' · ')}</p>
            <div className="street-review-links">{selected.links.map((url,i)=><a className="button secondary" key={url} href={url} target="_blank" rel="noreferrer">
              {url.includes('mapillary.com')?'開啟 Mapillary':url.includes('google')||url.includes('goo.gl')?'開啟 Google 街景':`查看影像來源 ${i+1}`}<ExternalLink size={15} aria-hidden="true"/></a>)}
            <button className="button secondary" onClick={()=>{setSelectedRow(selected);setTab('tables')}}>對照原表</button></div>
          </div>}
          <p role="status">{points.length.toLocaleString()} 筆點位</p>
          <ul className="street-review-points">{points.slice(0,limit).map(point=><li key={point.id}>
            <button aria-pressed={selected?.id===point.id} onClick={()=>choose(point)}><strong>{point.name||point.id}</strong><span>{point.id}{point.position&&` · ${point.position}`}</span></button>
          </li>)}</ul>
          {points.length>limit&&<button className="button secondary" onClick={()=>setLimit(limit+24)}>顯示更多點位</button>}
        </section>
      </div>}
  </dialog>
}
