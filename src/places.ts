import type {Campus,CatalogCategory,CatalogPlace,NavigationState,PlaceCatalog} from './types'
import {fieldObservation} from './field-observations'
import {distance} from './routes'

export const categoryLabels:Record<CatalogCategory,string>={building:'建物',toilet:'廁所',elevator:'電梯',water:'飲水',rest:'休息',ramp:'坡道',landmark:'景點',field:'實勘點'}
export const catalogCategories=Object.keys(categoryLabels) as CatalogCategory[]
const canonical=(value:string)=>value.normalize('NFKC').toLocaleLowerCase('en').replaceAll('臺','台').replace(/[\s\p{P}]/gu,'')
function parseCatalog(value:unknown, limit:number):PlaceCatalog{
  if(!value||typeof value!=='object')throw new Error('地點資料格式不完整')
  const data=value as PlaceCatalog
  if(data.version!==1||!Array.isArray(data.places)||!data.places.length||data.places.length>limit||!Array.isArray(data.sources)||!Array.isArray(data.bbox)||data.bbox.length!==4||!data.bbox.every(Number.isFinite))throw new Error('地點資料格式不完整')
  const ids=new Set<string>()
  for(const p of data.places){
    if(!p||typeof p.id!=='string'||!p.id||p.id.length>120||ids.has(p.id)||typeof p.name!=='string'||!p.name.trim()||!catalogCategories.includes(p.category)||!Array.isArray(p.coordinate)||p.coordinate.length!==2||!p.coordinate.every(Number.isFinite)||Math.abs(p.coordinate[0])>180||Math.abs(p.coordinate[1])>90||!Array.isArray(p.aliases)||!p.aliases.every(a=>typeof a==='string')||p.verifiedAt!==null||!Number.isFinite(Date.parse(p.retrievedAt))||!data.sources.some(s=>s.id===p.sourceId)||!/^https:\/\//.test(p.sourceUrl)||p.routePlaceId!==null&&(!['library','boya'].includes(p.routePlaceId)||p.id!==p.routePlaceId))throw new Error('地點資料有無法使用的欄位')
    for(const key of ['address','openingHours','wheelchair','level','indoor','contextId','note'] as const)if(p[key]!==null&&typeof p[key]!=='string')throw new Error('地點說明格式不完整')
    if(p.guideUrl!==undefined&&(typeof p.guideUrl!=='string'||!/^https:\/\/visitorcenter\.ntu\.edu\.tw\/News_Content_n_74842_s_\d+\.html$/.test(p.guideUrl)))throw new Error('景點導覽連結格式不完整')
    for(const key of ['widthM','slopePercent'] as const)if(p[key]!==null&&(!Number.isFinite(p[key])||p[key]!<0))throw new Error('地點量測格式不完整')
    if(!Array.isArray(p.photos)||p.photos.some(photo=>typeof photo.src!=='string'||!/^https:\/\/|^\/(?!\/)/.test(photo.src)||typeof photo.alt!=='string'||typeof photo.caption!=='string'))throw new Error('地點照片格式不完整')
    ids.add(p.id)
  }
  return data
}
export function parsePlaceCatalog(value:unknown):PlaceCatalog{
  const data=parseCatalog(value,500)
  if(!['library','boya'].every(id=>data.places.some(p=>p.id===id&&p.routePlaceId===id)))throw new Error('缺少校園地點')
  return data
}
export const isOfficialCampusPlace = (place: CatalogPlace) => place.sourceId === 'ntu-campus-places'

export function parseCampusPlaces(value: unknown): PlaceCatalog {
  const data = parseCatalog(value, 1000)
  const [west, south, east, north] = data.bbox
  const inBounds = (point: unknown): point is [number, number] => Array.isArray(point) && point.length === 2 &&
    point.every(Number.isFinite) && point[0] >= west && point[0] <= east && point[1] >= south && point[1] <= north
  for (const place of data.places) {
    if (!isOfficialCampusPlace(place) || !/^ntu-(building|campus-label)-[a-z0-9-]+$/.test(place.id)
      || !['building', 'landmark'].includes(place.category) || place.routePlaceId !== null || !inBounds(place.coordinate)
      || (place.campusCode !== undefined && !/^[A-Z0-9-]{1,25}$/.test(place.campusCode))) {
      throw new Error('臺大地點資料格式不完整')
    }
    const footprint = place.campusFootprint
    if (footprint !== undefined && (!footprint || footprint.type !== 'MultiPolygon'
      || !Array.isArray(footprint.coordinates) || !footprint.coordinates.length
      || !footprint.coordinates.every(polygon => Array.isArray(polygon) && polygon.length > 0
        && polygon.every(ring => Array.isArray(ring) && ring.length >= 4 && ring.every(inBounds))))) {
      throw new Error('臺大建物外框格式不完整')
    }
  }
  return data
}

export function mergeCampusPlaces(base: CatalogPlace[], campusPlaces: CatalogPlace[]): CatalogPlace[] {
  const merged = new Map(base.map(place => [place.id, place]))
  const candidates = base.filter(place => ['building', 'landmark'].includes(place.category)).map(place => ({
    place, names: [place.name, ...place.aliases].map(canonical),
  }))
  const used = new Set<string>()
  for (const place of campusPlaces) {
    const names = new Set([place.name, ...place.aliases].map(canonical))
    const endpoint = place.campusCode === 'AT3041' ? 'library' : place.campusCode === 'AT1044' ? 'boya' : undefined
    const prior = endpoint && merged.get(endpoint) || candidates
      .filter(({ place: candidate, names: aliases }) => !used.has(candidate.id) && !candidate.routePlaceId &&
        aliases.some(alias => names.has(alias)))
      .map(({ place: candidate }) => ({ candidate, metres: distance(candidate.coordinate, place.coordinate) }))
      .filter(({ metres }) => metres <= (place.category === 'building' ? 65 : 35))
      .sort((a, b) => a.metres - b.metres)[0]?.candidate
    if (!prior) {
      merged.set(place.id, place)
      continue
    }
    used.add(prior.id)
    const name = prior.routePlaceId ? prior.name : place.name
    const aliases = [...new Set([prior.name, ...prior.aliases, ...place.aliases, place.name])].filter(alias => alias !== name)
    merged.set(prior.id, {
      ...place, id: prior.id, name, aliases, routePlaceId: prior.routePlaceId,
      contextId: prior.contextId, photos: prior.photos, guideUrl: prior.guideUrl,
      category: prior.category === 'building' ? 'building' : place.category,
    })
  }
  return [...merged.values()]
}
export function parseTaipeiPlaces(value:unknown):PlaceCatalog{
  const data=parseCatalog(value,6000)
  if(!data.places.every(p=>p.id.startsWith(`${p.sourceId}-`)&&p.sourceId.startsWith('taipei-')&&p.routePlaceId===null))throw new Error('臺北市地點資料格式不完整')
  return data
}
export function isTaipeiCityPlace(place: CatalogPlace) {
  return ['taipei-attractions','taipei-toilets','taipei-metro','taipei-osm-landmarks'].includes(place.sourceId)
}

export function taipeiDistrict(place: CatalogPlace) {
  return place.aliases.find(alias=>/^(中正|大同|中山|松山|大安|萬華|信義|士林|北投|內湖|南港|文山)區$/.test(alias))
}

export function addTaipeiLandmarks(places: CatalogPlace[], landmarks: CatalogPlace[]) {
  const byName = new Map<string, CatalogPlace[]>()
  const remember = (place: CatalogPlace, names: string[]) => {
    for (const name of new Set(names.map(canonical))) {
      const existing = byName.get(name)
      if (existing) existing.push(place)
      else byName.set(name,[place])
    }
  }
  for (const place of places) {
    if (place.category === 'landmark' || place.category === 'building') remember(place,[place.name,...place.aliases])
  }
  const added: CatalogPlace[] = []
  for (const place of landmarks) {
    const name = canonical(place.name)
    const sameName = byName.get(name) ?? []
    const district = taipeiDistrict(place)
    if (sameName.some(existing => {
      const officialInSameDistrict = existing.sourceId === 'taipei-attractions' && canonical(existing.name) === name &&
        district && taipeiDistrict(existing) === district
      return distance(existing.coordinate,place.coordinate) <= (officialInSameDistrict ? 500 : 180)
    })) continue
    added.push(place)
    remember(place,[place.name])
  }
  return [...places,...added]
}
export function fallbackPlaces(campus:Campus):PlaceCatalog{
  const base={address:null,openingHours:null,wheelchair:null,level:null,indoor:null,widthM:null,slopePercent:null,photos:[],verifiedAt:null,contextId:null}
  const source=(id:string)=>campus.sources.find(s=>s.id===id)!
  return{version:1,bbox:[121.534,25.014,121.543,25.021],sources:campus.sources,places:[...campus.places.map(p=>({...base,id:p.id,name:p.name,aliases:p.id==='library'?['總圖','NTU Library']:['博雅','Boya'],category:'building' as const,coordinate:p.coordinate,routePlaceId:p.id,sourceId:p.sourceId,sourceUrl:source(p.sourceId).url,retrievedAt:source(p.sourceId).retrievedAt,note:'建物中心位置，入口需另外確認。'})),...campus.facilities.map(p=>({...base,id:p.id,name:p.name,aliases:['坡道','斜坡道'],category:'ramp' as const,coordinate:p.coordinate,routePlaceId:null,sourceId:p.sourceId,sourceUrl:source(p.sourceId).url,retrievedAt:source(p.sourceId).retrievedAt,widthM:p.widthM,slopePercent:p.slopePercent,note:'公開斜坡道，尚未實地查核。'}))]}
}
export function placeCategories(place: CatalogPlace): CatalogCategory[] {
  if (place.category === 'building' && place.guideUrl) return ['building', 'landmark']
  const facilityCategory = place.category === 'field' ? fieldObservation(place.id)?.facilityCategory : undefined
  return facilityCategory ? [place.category, facilityCategory] : [place.category]
}

export function findPlaces(places:CatalogPlace[],query='',category?:CatalogCategory):CatalogPlace[]{
  const words=query.trim().split(/\s+/).filter(Boolean).map(canonical).filter(Boolean)
  const reference=places.find(p=>p.id==='library')?.coordinate
  const score=(p:CatalogPlace)=>{const names=[p.name,...p.aliases].map(canonical),whole=canonical(query);return words.length?(names[0]===whole?0:names.includes(whole)?1:words.some(w=>names.some(name=>name.startsWith(w)))?2:3):p.routePlaceId?0:1}
  return places.filter(place => {
    const categories = placeCategories(place)
    if (category && !categories.includes(category)) return false
    const haystack = canonical([place.name, ...place.aliases, ...categories.map(value => categoryLabels[value]), categories.includes('landmark') ? '地標' : '', place.address ?? ''].join(' '))
    return words.every(word => haystack.includes(word))
  }).sort((a,b)=>score(a)-score(b)||(reference?distance(a.coordinate,reference)-distance(b.coordinate,reference):0)||a.id.localeCompare(b.id))
}
const RECENT_KEY='wheelway-recent-places-v1'
export function readRecentPlaces(places:CatalogPlace[]):string[]{
  try{const value=JSON.parse(localStorage.getItem(RECENT_KEY)??'[]');return Array.isArray(value)?[...new Set(value.filter(id=>typeof id==='string'&&places.some(p=>p.id===id)))].slice(0,8):[]}catch{return[]}
}
export function rememberPlace(id:string,previous:string[]):{ids:string[];saved:boolean}{
  const ids=[id,...previous.filter(value=>value!==id)].slice(0,8)
  try{localStorage.setItem(RECENT_KEY,JSON.stringify(ids));return{ids,saved:true}}catch{return{ids,saved:false}}
}
export function clearRecentPlaces(){try{localStorage.removeItem(RECENT_KEY);return true}catch{return false}}
export function placeEndpointPatch(place:CatalogPlace,action:'from'|'to'):Partial<NavigationState>|null{
  if(!place.routePlaceId)return null
  return{screen:'setup',origin:action==='from'?place.routePlaceId:place.routePlaceId==='library'?'boya':'library',routeId:'',segmentId:'',placeId:undefined,category:undefined}
}
