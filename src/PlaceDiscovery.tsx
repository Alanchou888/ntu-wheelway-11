import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,ArrowUpDown,ArrowUpRight,Armchair,Building2,Camera,ChevronDown,ChevronRight,Clock,Copy,Droplets,MapPin,MessageSquare,Search,Toilet,X} from 'lucide-react'
import type {LucideIcon} from 'lucide-react'
import type {CatalogCategory,CatalogPlace,Entrance,Mode,PlaceCatalog} from './types'
import {categoryLabels,findPlaces,isOfficialCampusPlace,isTaipeiCityPlace,placeCategories,taipeiDistrict} from './places'
import {distance,formatDate,formatDistance} from './routes'
import {fieldKinds,fieldObservation,formatFieldAngle} from './field-observations'
import {canPlanToPlace} from './planning-params'
import {inRoutingBounds,pilotRoutingBounds} from './routing-network'
import type {FieldObservation} from './field-observations'
import {BoyaFloorPlan,boyaFloorPointIds} from './BoyaFloorPlan'
import PhotoGallery from './PhotoGallery'
import {FieldSlopeReading,GradeReading,SlopeGuide} from './SlopeReference'
import {campusExample} from './campus-showcase'
import './place-discovery.css'

const categoryIcons:Record<CatalogCategory,LucideIcon>={building:Building2,toilet:Toilet,elevator:ArrowUpDown,water:Droplets,rest:Armchair,ramp:ArrowUpRight,landmark:MapPin,field:Camera}
const facilityCategories:CatalogCategory[]=['building','field','ramp','toilet','water','elevator','rest','landmark']
const accessShortcuts:CatalogCategory[]=['ramp','toilet','elevator']
const buildingFieldIds:Record<string,string[]> = {
  library: ['field-library-ramp'],
  boya: ['field-boya-ramp','field-boya-indoor-ramp','field-boya-restroom','field-boya-west-ramp'],
}
export function PlaceIcon({category,size=19}:{category:CatalogCategory;size?:number}){const Icon=categoryIcons[category];return <Icon size={size} aria-hidden="true"/>}

export function FieldSymbol({kind}:{kind:FieldObservation['kind']}) {
  return <span className={`field-symbol field-kind-${kind}`} aria-hidden="true">{fieldKinds[kind].symbol}</span>
}

export function FieldSummary({point}:{point:FieldObservation}) {
  return <small>{[
    fieldKinds[point.kind].label, point.level, point.width && `約 ${point.width.cm} 公分`, point.attention,
  ].filter(Boolean).join(' · ')}</small>
}

interface SearchProps{
  places:CatalogPlace[];query:string;category?:CatalogCategory;selected?:CatalogPlace;recent:string[]
  onQuery:(value:string)=>void;onChoose:(place:CatalogPlace)=>void;onCategory:(category:CatalogCategory)=>void
  onClear:()=>void;onBrowse:()=>void;onClearRecent:()=>void
}
export function PlaceSearch({places,query,category,selected,recent,onQuery,onChoose,onCategory,onClear,onBrowse,onClearRecent}:SearchProps){
  const [open,setOpen]=useState(false)
  const [active,setActive]=useState(-1)
  const root=useRef<HTMLDivElement>(null)
  const more=useRef<HTMLDetailsElement>(null)
  const availableCategories=new Set(places.flatMap(placeCategories))
  const quickCategories=accessShortcuts.filter(value=>availableCategories.has(value))
  const extraCategories=facilityCategories.filter(value=>!quickCategories.includes(value))
  const matched=findPlaces(places,query)
  const recentPlaces=recent.flatMap(id=>places.find(p=>p.id===id)??[])
  const options=query.trim()?matched.slice(0,7):[...recentPlaces,...matched.filter(p=>!recent.includes(p.id))].slice(0,6)
  const choose=(place:CatalogPlace)=>{setOpen(false);setActive(-1);onChoose(place)}
  return <div className="discovery-tools">
    <div className="place-search" ref={root} onBlur={event=>{if(!root.current?.contains(event.relatedTarget))setOpen(false)}}>
      <form className="place-search-field" role="search" onSubmit={event=>{
        event.preventDefault()
        const option=active>=0?options[active]:query.trim()?options[0]:undefined
        if(option)choose(option)
        else{setOpen(false);onBrowse()}
      }}>
        <button className="place-search-submit" type="submit" aria-label="搜尋或查看地點清單"><Search size={21} aria-hidden="true"/></button>
        <input id="place-search-input" aria-label="搜尋校園地點" role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={open?'place-suggestions':undefined} aria-activedescendant={open&&active>=0&&options[active]?`place-suggestion-${active}`:undefined} placeholder="搜尋地點與設施" autoComplete="off" value={query} onFocus={()=>{if(more.current)more.current.open=false;setOpen(true);setActive(-1)}} onChange={event=>{onQuery(event.target.value);setOpen(true);setActive(-1)}} onKeyDown={event=>{
          if(event.key==='Escape'){event.preventDefault();setOpen(false);setActive(-1)}
          if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();setOpen(true);setActive(index=>options.length?event.key==='ArrowDown'?Math.min(index+1,options.length-1):index<0?options.length-1:Math.max(0,index-1):-1)}
        }}/>
        {(query||selected||category)&&<button className="place-search-clear" type="button" aria-label="清除搜尋並返回路線" onClick={()=>{onClear();setOpen(false);setActive(-1)}}><X size={20}/></button>}
      </form>
      {open&&<div className="place-suggestions">
        <div className="suggestions-heading"><span>{query.trim()?'搜尋建議':recentPlaces.length?'最近查看與校園地點':'校園地點'}</span>{!query.trim()&&recentPlaces.length>0&&<button onClick={onClearRecent}>清除最近查看</button>}</div>
        <ul id="place-suggestions" role="listbox" aria-label="地點搜尋建議">{options.map((place,index)=>{
          const field = fieldObservation(place.id)
          return <li key={place.id} role="presentation"><button type="button" role="option" id={`place-suggestion-${index}`} aria-selected={active===index} tabIndex={-1} onMouseDown={event=>event.preventDefault()} onClick={()=>choose(place)}>
            {field ? <FieldSymbol kind={field.kind} /> : <span className={`place-category-icon ${place.category}`}>{recent.includes(place.id)&&!query.trim()?<Clock size={18} aria-hidden="true"/>:<PlaceIcon category={place.category}/>}</span>}
            <span><strong>{place.name}</strong><small>{field ? `實勘 · ${fieldKinds[field.kind].label}` :
              [categoryLabels[place.category], isOfficialCampusPlace(place) ? '臺大校方圖資' : '公開圖資', place.campusCode].filter(Boolean).join(' · ')}</small></span>
            <ArrowUpRight size={17} aria-hidden="true"/>
          </button></li>
        })}</ul>
        {!options.length&&<p className="suggestions-empty">找不到「{query.slice(0,50)}」。試試景點全名，或搜尋「北投 公園」。</p>}
        <button className="suggestions-all" onClick={()=>{setOpen(false);onBrowse()}}>查看{query.trim()?'全部搜尋結果':'地點清單'}<ArrowRight size={16}/></button>
        <p className="suggestions-scope">搜尋臺北市景點、無障礙設施和臺大實勘點</p>
      </div>}
    </div>
    <div className="place-category-strip" role="group" aria-label="地點分類">
      {quickCategories.map(value=><button key={value} className={category===value?'selected':''} aria-pressed={category===value} onClick={()=>{setOpen(false);if(more.current)more.current.open=false;onCategory(value)}}><PlaceIcon category={value} size={17}/><span>{categoryLabels[value]}</span></button>)}
      <details className="facility-more" ref={more} onToggle={event=>{if(event.currentTarget.open)setOpen(false)}} onKeyDown={event=>{
        if(event.key==='Escape'&&more.current?.open){event.preventDefault();event.stopPropagation();more.current.open=false;more.current.querySelector('summary')?.focus()}
      }}>
        <summary aria-label="更多設施" className={category&&extraCategories.includes(category)?'selected':undefined}>更多<ChevronDown size={16} aria-hidden="true"/></summary>
        <div className="facility-options" role="group" aria-label="更多設施分類">
          {extraCategories.map(value=><button key={value} className={category===value?'selected':''} aria-pressed={category===value} onClick={()=>{if(more.current)more.current.open=false;onCategory(value)}}>
            <PlaceIcon category={value} size={17}/><span>{value==='building'?'校園建物':categoryLabels[value]}{!availableCategories.has(value)&&<small>資料暫缺</small>}</span>
          </button>)}
        </div>
      </details>
    </div>
  </div>
}

export function CatalogStatus({loading,error,onRetry}:{loading:boolean;error:boolean;onRetry:()=>void}){
  return loading?<p className="catalog-status" role="status">載入地點中</p>:error?<div className="catalog-status warning" role="status"><p>部分地點暫時無法載入。</p><button onClick={onRetry}>重新載入地點</button></div>:null
}
export function PlaceList({catalog,results,category,title,onChoose,onBack,loading,error,onRetry,fieldList,showAllPlaces,backLabel='返回路線'}:{
  catalog:PlaceCatalog;results:CatalogPlace[];category?:CatalogCategory;title:string;onChoose:(p:CatalogPlace)=>void;onBack:()=>void
  loading:boolean;error:boolean;onRetry:()=>void;fieldList?:boolean;showAllPlaces?:()=>void;backLabel?:string
}){
  const [limit,setLimit]=useState(45)
  const reference=catalog.places.find(p=>p.id==='library')
  return <section className="place-results">
    <button className="back-link" onClick={onBack}><ArrowLeft size={17}/>{backLabel}</button>
    <div className="place-list-title"><h1 id="place-heading" tabIndex={-1}>{title}</h1>{results.length>0&&<span>{results.length} {fieldList?'個實勘點':category==='building'?'棟建物':'個地點'}</span>}</div>
    <CatalogStatus loading={loading} error={error} onRetry={onRetry}/>
    {results.length ? <>
      <ul className="place-result-list">{results.slice(0,limit).map(place=>{
        const field=fieldObservation(place.id)
        const district=taipeiDistrict(place)
        return <li key={place.id}><button id={`result-${place.id}`} onClick={()=>onChoose(place)}>
          {field ? <FieldSymbol kind={field.kind} /> : <span className={`place-category-icon ${place.category}`}><PlaceIcon category={place.category} size={22}/></span>}
          <span className="place-result-text"><strong>{place.name}</strong>
            {field ? <FieldSummary point={field} /> : <>
              <small>{categoryLabels[place.category]} · {district??(isOfficialCampusPlace(place)?'臺大校方圖資':'公開圖資')}{place.campusCode&&` · ${place.campusCode}`}{place.level ? ` · 樓層標記 ${place.level}` : ''}{['yes','designated'].includes(place.wheelchair ?? '') ? ' · 圖資標為輪椅可用' : ''}</small>
              {reference&&!isTaipeiCityPlace(place)&&<small>距總圖中心直線 {formatDistance(distance(reference.coordinate,place.coordinate))}</small>}
            </>}
          </span><ChevronRight size={16} aria-hidden="true"/>
        </button></li>
      })}</ul>
      {results.length>limit&&<button className="button secondary wide" onClick={()=>setLimit(n=>n+45)}>顯示更多地點</button>}
    </> : !loading && <div className="place-empty"><Search size={30} aria-hidden="true"/><p>{category?`目前沒有${categoryLabels[category]}點位資料。`:'找不到符合的地點。可試試其他關鍵字。'}</p></div>}
    {showAllPlaces&&<button className="button secondary wide field-show-all" onClick={showAllPlaces}>{category==='building'?'查看全部校園建物':'查看全部實勘點'}</button>}
  </section>
}

export function PlaceCard({place,catalog,entrances,mode,onClose,onEndpoint,onPlanEndpoint,onChoose,onStreetReview,onNearbyReport,showExample,shareUrl,backLabel='返回地圖資訊'}:{place:CatalogPlace;catalog:PlaceCatalog;entrances:Entrance[];mode:Mode;onClose:()=>void;onEndpoint:(action:'from'|'to')=>void;onPlanEndpoint?:(action:'from'|'to')=>void;onChoose:(place:CatalogPlace)=>void;onStreetReview?:()=>void;onNearbyReport?:()=>void;showExample?:boolean;shareUrl:string;backLabel?:string}){
  const [copy,setCopy]=useState('')
  const [fallback,setFallback]=useState(false)
  const heading=useRef<HTMLHeadingElement>(null)
  useEffect(()=>{heading.current?.focus({preventScroll:true})},[])
  const field=fieldObservation(place.id)
  const inPilot = inRoutingBounds(place.coordinate,pilotRoutingBounds)
  const planHere = inPilot && canPlanToPlace(place) ? onPlanEndpoint : undefined
  const cityPlace = isTaipeiCityPlace(place)
  const example = campusExample(place)
  const googleMapsQuery = cityPlace && place.category !== 'landmark'
    ? `${place.coordinate[1]},${place.coordinate[0]}`
    : ['building', 'landmark'].includes(place.category)
    ? `${place.name}, ${place.address ?? (cityPlace ? '臺北市' : '國立臺灣大學 臺北市大安區')}`
    : null
  const source=catalog.sources.find(s=>s.id===place.sourceId)
  const buildingFields=(buildingFieldIds[place.id]??[]).flatMap(id=>{
    const point=fieldObservation(id)
    const destination=catalog.places.find(candidate=>candidate.id===id)
    return point && destination ? [{point,destination}] : []
  })
  const nearby=field?[]:catalog.places.flatMap(candidate=>{
    if(candidate.id===place.id || ['building','landmark'].includes(candidate.category)
      || buildingFields.some(({point})=>point.id===candidate.id)) return []
    const offsetM=distance(candidate.coordinate,place.coordinate)
    return offsetM<=250?[{candidate,offsetM}]:[]
  }).sort((a,b)=>a.offsetM-b.offsetM).slice(0,3)
  const wheelchair=place.wheelchair?({yes:'來源標記為可使用',no:'來源標記為無法使用',limited:'來源標記為部分可使用',designated:'來源標記為輪椅專用'}[place.wheelchair]??place.wheelchair):'來源尚未提供'
  const share=async()=>{try{await navigator.clipboard.writeText(shareUrl);setCopy('已複製地點連結');setFallback(false)}catch{setCopy('請複製下方地點連結');setFallback(true)}}
  const shareStatus=<>{copy&&<p className="place-copy-status" role="status">{copy}</p>}{fallback&&<input className="copy-fallback" aria-label="地點連結" readOnly value={shareUrl} onFocus={event=>event.target.select()}/>}</>
  const placeActions=(onStreetReview||onNearbyReport)&&<div className="place-evidence-actions">
    {onStreetReview&&<button type="button" className="button secondary" onClick={onStreetReview} aria-haspopup="dialog"><Camera size={16} aria-hidden="true"/>查看附近街景</button>}
    {onNearbyReport&&<button type="button" className="button secondary" onClick={onNearbyReport} aria-haspopup="dialog"><MessageSquare size={16} aria-hidden="true"/>{place.category === 'building' ? '補入口資訊' : '回報附近路況'}</button>}
  </div>
  if(field) return <article className="place-card field-card">
    <div className="place-card-top">
      <button className="back-link" onClick={onClose}><ArrowLeft size={17}/>{backLabel}</button>
      <button className="field-share" onClick={share}><Copy size={16}/>分享</button>
    </div>
    <p className="field-card-type"><FieldSymbol kind={field.kind} />{['實勘', fieldKinds[field.kind].label, place.level && `${place.level}（圖上約略位置）`].filter(Boolean).join(' · ')}</p>
    <h1 id="place-heading" ref={heading} tabIndex={-1}>{place.name}</h1>
    {shareStatus}
    <p className="field-observation-note">{place.note}</p>
    {field.width && <dl className="field-readings"><div>
      <dt>{field.width.label}</dt><dd><strong>約 {field.width.cm} 公分</strong><span>{field.width.context}</span></dd>
      <dd>依組員觀察，手動輪椅可以過，但電動輪椅會太窄。</dd>
    </div></dl>}
    <FieldSlopeReading point={field} />
    <section className="place-photo-section"><h2>現場照片</h2><PhotoGallery photos={place.photos}/></section>
    {field.video&&<section className="place-photo-section field-video">
      <h2>現場短片</h2>
      <video controls playsInline preload="none" poster={place.photos[0]?.src} aria-label={`${place.name}現場短片`}><source src={field.video.src} type="video/mp4"/></video>
      <p>{field.video.caption}</p>
    </section>}
    <p className="field-card-date">實勘日期 {formatDate(place.retrievedAt)}</p>
    {boyaFloorPointIds.has(field.id) && <BoyaFloorPlan />}
    {placeActions}
    {field.facilityCategory==='ramp'&&field.angles?.some(reading=>reading.degrees!==null)&&<SlopeGuide />}
    <details className="field-source">
      <summary>量測、位置與來源</summary>
      {field.angles && <>
        <dl className="field-angles">{field.angles.map(({instrument,degrees,source})=><div key={source}>
          <dt>{instrument ?? '單點傾角'} <strong>{formatFieldAngle(degrees)}</strong></dt><dd>{source}</dd>
        </div>)}</dl>
      </>}
      <p>{field.location}</p>
      <p>{source?.label??'第 11 組實勘紀錄'} · {field.files}</p>
    </details>
  </article>
  return <article className="place-card">
    <div className="place-card-top"><button className="back-link" onClick={onClose}><ArrowLeft size={17}/>{backLabel}</button><button className="icon-button" onClick={onClose} aria-label="關閉地點卡片"><X size={20}/></button></div>
    <div className={`place-card-symbol ${place.category}`}><PlaceIcon category={place.category} size={30}/><span>{categoryLabels[place.category]}</span></div>
    <h1 id="place-heading" ref={heading} tabIndex={-1}>{place.name}</h1>
    <p className="place-card-subtitle">{[categoryLabels[place.category], isOfficialCampusPlace(place)?'臺大校方圖資':null, place.campusCode].filter(Boolean).join(' · ')}</p>
    <div className={`place-card-actions ${planHere || place.routePlaceId?'':'share-only'}`}>
      {planHere ? <><button className="button primary" onClick={()=>planHere('to')}><ArrowRight size={17} aria-hidden="true"/>設為終點</button>
        <button className="button secondary" onClick={()=>planHere('from')}><MapPin size={17} aria-hidden="true"/>設為起點</button></>
        : place.routePlaceId && <><button className="button primary" onClick={()=>onEndpoint('to')}><ArrowRight size={17} aria-hidden="true"/>前往這裡</button>
          <button className="button secondary" onClick={()=>onEndpoint('from')}><MapPin size={17} aria-hidden="true"/>從這裡出發</button></>}
      <button className="place-share" onClick={share}><Copy size={17} aria-hidden="true"/>分享</button>
    </div>
    {shareStatus}
    {cityPlace && !inPilot && <p className="place-card-subtitle">此地點在公館至大安森林公園的路線試算區之外。</p>}
    {example && <details className="campus-showcase" open={showExample || undefined}>
      <summary>展示資料 · {example.title}</summary>
      <p><strong>模擬情境</strong>，數字只供操作展示，請依現場資料判斷通行。</p>
      <p>{example.note}</p>
      {(example.width !== undefined || example.grade !== undefined || example.step !== undefined) && <dl className="place-facts">
        {example.width !== undefined && <div><dt>模擬淨寬</dt><dd>{example.width} 公分</dd></div>}
        {example.grade !== undefined && <div><dt>模擬坡度</dt><dd><GradeReading grade={example.grade} /></dd></div>}
        {example.step !== undefined && <div><dt>模擬階差</dt><dd>{example.step} 公分</dd></div>}
      </dl>}
    </details>}
    {buildingFields.length>0&&<section className="place-nearby place-building-access">
      <h2>入口與館內通行</h2>
      {buildingFields.map(({point,destination})=><button key={point.id} type="button" onClick={()=>onChoose(destination)}>
        <FieldSymbol kind={point.kind} /><span><strong>{point.name}</strong><FieldSummary point={point} /></span><ChevronRight size={16} aria-hidden="true"/>
      </button>)}
    </section>}
    {placeActions}
    {googleMapsQuery && <a className="place-external-map" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(googleMapsQuery)}`} target="_blank" rel="noreferrer">
      <MapPin size={17} aria-hidden="true" />在 Google 地圖查看<ArrowUpRight size={15} aria-hidden="true" />
    </a>}
    {place.guideUrl && <div><a className="place-external-map" href={place.guideUrl} target="_blank" rel="noreferrer">
      臺大官方景點介紹<ArrowUpRight size={15} aria-hidden="true" />
    </a></div>}
    {place.routePlaceId&&<p className="place-route-scope connected">地圖上的館名標示建物中心，路線起終點另有標記。</p>}
    <dl className="place-facts">
      {place.note&&!place.routePlaceId&&<div><dt>位置</dt><dd>{place.note}</dd></div>}
      {place.address&&<div><dt>地址</dt><dd>{place.address}</dd></div>}
      <div><dt>開放時間</dt><dd>{place.openingHours??'暫無資料'}</dd></div>
      <div><dt>輪椅資訊</dt><dd>{place.sourceId==='taipei-toilets'||place.sourceId==='taipei-metro'?'來源列有無障礙設施，尚未實地查核。':wheelchair}</dd></div>
      {place.level&&<div><dt>{place.sourceId === 'osm-amenities' ? '樓層標記' : '樓層'}</dt><dd>{place.level}</dd></div>}
      {place.widthM!==null&&<div><dt>圖資路寬</dt><dd>{place.widthM} 公尺</dd></div>}
      {place.slopePercent!==null&&<div><dt>圖資坡度</dt><dd><GradeReading grade={place.slopePercent} /></dd></div>}
    </dl>
    {place.slopePercent!==null&&<SlopeGuide />}
    {place.routePlaceId&&<section className="place-entrances"><h2>{mode==='demo'?'先前記錄的位置':'路線入口'}</h2>{entrances.length?<ul>{entrances.map(entrance=><li key={entrance.id}><MapPin size={17}/><div><strong>{entrance.name}</strong><p>{entrance.source}</p>{entrance.verifiedAt&&<small>查核日期 {formatDate(entrance.verifiedAt)}</small>}</div></li>)}</ul>:<p>目前沒有符合條件的路線位置。</p>}</section>}
    {place.photos.length>0&&<section className="place-photo-section"><h2>地點照片</h2><PhotoGallery photos={place.photos}/></section>}
    {nearby.length>0&&<section className="place-nearby"><h2>附近設施<span>直線 250 m 內</span></h2>{nearby.map(({candidate,offsetM})=><button key={candidate.id} onClick={()=>onChoose(candidate)}><PlaceIcon category={candidate.category} size={18}/><span>{candidate.name}<small>直線 {formatDistance(offsetM)}</small></span><ChevronRight size={16}/></button>)}</section>}
    <details className="field-source">
      <summary>資料說明</summary>
      <p>{source?.label??'地點圖資'} · 取得於 {formatDate(place.retrievedAt)}</p>
      <a href={place.sourceUrl} target="_blank" rel="noreferrer">查看原始來源<ArrowUpRight size={14} aria-hidden="true"/></a>
    </details>
  </article>
}
