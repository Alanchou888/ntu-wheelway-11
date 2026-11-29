import{mkdtemp,readFile,writeFile,rm}from'node:fs/promises'
import{tmpdir}from'node:os'
import{join}from'node:path'
import{describe,it,expect}from'vitest'
import{buildPlaceCatalog,normalizeAmenities,OSM_MAP_ENDPOINT,refreshPlaces,validatePlaceCatalog}from'../scripts/refresh-places.mjs'
import{addTaipeiLandmarks,findPlaces,parseTaipeiPlaces}from'../src/places'
const campus=JSON.parse(await readFile('public/data/campus.json','utf8'))
describe('place data snapshots',()=>{
  it('finds named OSM landmarks by district and keeps the published point when sources overlap',async()=>{
    const official=parseTaipeiPlaces(JSON.parse(await readFile('public/data/taipei-places.json','utf8')))
    const osm=parseTaipeiPlaces(JSON.parse(await readFile('public/data/taipei-osm-landmarks.json','utf8')))
    const chosen=official.places.find(place=>place.name==='大安森林公園')!
    const merged=addTaipeiLandmarks(official.places,[{...chosen,id:'osm-test-overlap'},...osm.places])
    expect(merged.find(place=>place.id===chosen.id)).toEqual(chosen)
    expect(merged.some(place=>place.id==='osm-test-overlap')).toBe(false)
    expect(merged.filter(place=>place.name==='大安森林公園').map(place=>place.id)).toEqual([chosen.id])
    expect(findPlaces(merged,'北投 公園','landmark').some(place=>place.sourceId==='taipei-osm-landmarks')).toBe(true)
    expect(new Set(osm.places.flatMap(place=>place.aliases.filter(alias=>/^(中正|大同|中山|松山|大安|萬華|信義|士林|北投|內湖|南港|文山)區$/.test(alias)))).size).toBe(12)
  })
  it('maps only explicit public amenity tags and keeps unknowns',()=>{
    const rows=[{type:'node',id:1,lon:121.537,lat:25.018,tags:{amenity:'toilets',wheelchair:'yes'}},{type:'way',id:2,center:{lon:121.538,lat:25.019},tags:{amenity:'drinking_water',opening_hours:'24/7'}},{type:'node',id:3,lon:121.537,lat:25.018,tags:{highway:'elevator',level:'0;1'}},{type:'node',id:4,lon:121.537,lat:25.018,tags:{amenity:'bench'}}]
    const places=normalizeAmenities({elements:rows})
    expect(places).toHaveLength(4);expect(places.map(p=>p.category).sort()).toEqual(['elevator','rest','toilet','water'])
    expect(places.every(p=>p.verifiedAt===null&&p.routePlaceId===null)).toBe(true)
    expect(places.find(p=>p.id==='osm-node-1').wheelchair).toBe('yes')
    expect(places.find(p=>p.id==='osm-node-1').openingHours).toBeNull()
  })
  it('excludes private, out of scope, invalid, duplicated and nonworking amenities',()=>{
    const row={type:'node',id:10,lon:121.537,lat:25.018,tags:{amenity:'bench'}}
    const value={elements:[row,row,{...row,id:11,tags:{amenity:'bench',access:'private'}},{...row,id:12,lon:0},{...row,id:13,tags:{amenity:'bench',disused:'yes'}},{...row,id:14,tags:{amenity:'fountain'}},{...row,type:'other',id:15}]}
    expect(normalizeAmenities(value)).toHaveLength(1)
    expect(()=>normalizeAmenities({elements:[],remark:'runtime timeout'})).toThrow()
  })
  it('preserves source dates and building centers as unverified locations',()=>{
    const snapshot=buildPlaceCatalog(campus)
    expect(snapshot.places.length).toBeGreaterThan(50)
    expect(snapshot.places.find(p=>p.id==='library').coordinate).toEqual(campus.places[0].coordinate)
    expect(snapshot.places.every(p=>p.verifiedAt===null&&p.retrievedAt===snapshot.sources.find(s=>s.id===p.sourceId).retrievedAt)).toBe(true)
    const broken=structuredClone(snapshot);broken.places[0].verifiedAt='2026-10-21';expect(()=>validatePlaceCatalog(broken)).toThrow()
  })
  it('includes the official campus attractions with stable IDs and unverified access',async()=>{
    const published=validatePlaceCatalog(JSON.parse(await readFile('public/data/places.json','utf8')))
    const rebuilt=buildPlaceCatalog(campus)
    const attractions=rebuilt.places.filter(place=>place.guideUrl)
    expect(attractions).toHaveLength(19)
    expect(published.places.filter(place=>place.guideUrl)).toEqual(attractions)
    expect(attractions.find(place=>place.id==='context-relation/2586500')).toMatchObject({name:'臺大校史館',aliases:expect.arrayContaining(['舊總圖書館'])})
    expect(attractions.every(place=>place.wheelchair===null&&place.verifiedAt===null)).toBe(true)
  })
  it('keeps an existing snapshot byte for byte when no amenity download ever succeeded',async()=>{
    const dir=await mkdtemp(join(tmpdir(),'wheelway-places-')),path=join(dir,'places.json')
    try{
      const original={...buildPlaceCatalog(campus),amenitiesStatus:'unavailable'};const serialized=JSON.stringify(original)+'\n';await writeFile(path,serialized)
      const result=await refreshPlaces({outputPath:path,fetchImpl:async()=>{throw Error('offline')}})
      expect(result.cached).toBe(true);expect(await readFile(path,'utf8')).toBe(serialized)
    }finally{await rm(dir,{recursive:true,force:true})}
  })
  it('retains a previously fetched amenity with its acquisition date on refresh failure',async()=>{
    const dir=await mkdtemp(join(tmpdir(),'wheelway-places-')),path=join(dir,'places.json')
    try{
      const source={id:'osm-amenities',label:'OSM amenities',url:'https://overpass-api.de/api/interpreter',retrievedAt:'2026-10-19T00:00:00Z',status:'ok'}
      const amenities=normalizeAmenities({elements:[{type:'node',id:20,lon:121.537,lat:25.018,tags:{amenity:'toilets'}}]})
      await writeFile(path,JSON.stringify(buildPlaceCatalog(campus,amenities,source)))
      const result=await refreshPlaces({outputPath:path,now:new Date('2026-10-21'),fetchImpl:async()=>{throw Error('offline')}})
      expect(result.snapshot.sources.find(s=>s.id==='osm-amenities')).toMatchObject({status:'cached',retrievedAt:source.retrievedAt})
      expect(result.snapshot.places.find(p=>p.id==='osm-node-20').retrievedAt).toBe(source.retrievedAt)
    }finally{await rm(dir,{recursive:true,force:true})}
  })
  it('falls back to the documented mirror and accepts a successful empty category result',async()=>{
    const dir=await mkdtemp(join(tmpdir(),'wheelway-places-')),path=join(dir,'places.json');let calls=0
    try{
      const result=await refreshPlaces({outputPath:path,fetchImpl:async()=>{calls++;if(calls===1)return{ok:false,status:502};return{ok:true,json:async()=>({elements:[]})}}})
      expect(calls).toBe(2);expect(result.snapshot.amenitiesStatus).toBe('ok');expect(result.snapshot.sources.find(s=>s.id==='osm-amenities').url).toBe('https://overpass.private.coffee/api/interpreter')
    }finally{await rm(dir,{recursive:true,force:true})}
  })
  it('uses a bounded OSM map snapshot if neither Overpass endpoint is available', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'wheelway-map-'))
    try {
      const { snapshot } = await refreshPlaces({
        outputPath: join(dir, 'places.json'),
        fetchImpl: async url => url === OSM_MAP_ENDPOINT ? {
          ok: true, json: async () => ({ elements: [
            { type: 'node', id: 1, lon: 121.537, lat: 25.018 },
            { type: 'node', id: 2, lon: 121.538, lat: 25.018 },
            { type: 'way', id: 3, nodes: [1, 2], tags: { highway: 'elevator', 'level:ref': '1F' } },
          ] }),
        } : { ok: false, status: 429 },
      })
      expect(snapshot.amenitiesStatus).toBe('ok')
      expect(snapshot.places.find(place => place.id === 'osm-way-3')).toMatchObject({
        category: 'elevator', coordinate: [121.5375, 25.018], level: '1F',
        verifiedAt: null, wheelchair: null,
      })
    } finally { await rm(dir, { recursive: true, force: true }) }
  })
})
