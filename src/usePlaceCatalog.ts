import {useEffect,useMemo,useState} from 'react'
import {fetchSnapshot} from './data-client'
import {fallbackPlaces,parsePlaceCatalog,parseTaipeiPlaces} from './places'
import {withFieldObservations} from './field-observations'
import type {Campus,PlaceCatalog} from './types'

export function usePlaceCatalog(campus:Campus|null){
  const [data,setData]=useState<PlaceCatalog|null>(null)
  const [city,setCity]=useState<PlaceCatalog|null>(null)
  const [error,setError]=useState(false)
  const [loading,setLoading]=useState(true)
  const [attempt,setAttempt]=useState(0)
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError(false)
    const requests = [
      fetchSnapshot('/data/places.json',parsePlaceCatalog,controller.signal).then(value=>{if(!controller.signal.aborted)setData(value)}),
      fetchSnapshot('/data/taipei-places.json',parseTaipeiPlaces,controller.signal).then(value=>{if(!controller.signal.aborted)setCity(value)}),
    ]
    void Promise.allSettled(requests).then(results=>{
      if(controller.signal.aborted)return
      setError(results.some(result=>result.status==='rejected'))
      setLoading(false)
    })
    return()=>controller.abort()
  },[attempt])
  const catalog=useMemo(()=>{
    const base=data??(campus?fallbackPlaces(campus):null)
    if(!base)return null
    return withFieldObservations(city ? {...base, bbox:city.bbox, sources:[...base.sources,...city.sources], places:[...base.places,...city.places]} : base)
  },[data,campus,city])
  return{catalog,error,loading,retry:()=>setAttempt(n=>n+1)}
}
