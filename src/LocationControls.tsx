import { useEffect, useRef, useState } from 'react'
import { LocateFixed, LoaderCircle, MapPin, Pause, Play, Square, X } from 'lucide-react'
import { accuracyLabel, isLiveLocation, locationRoutingArea, locationStatus } from './device-location'
import type { DeviceLocationSession, LocationSnapshot } from './device-location'
import { pilotRoutingBounds } from './routing-network'
import './device-location.css'

export function LocationDetails({state}:{state:LocationSnapshot}) {
  const live=isLiveLocation(state)
  const routingArea = live && state.fix ? locationRoutingArea(state.fix, pilotRoutingBounds) : undefined
  return <>
    <div className="location-state"><span className={live?'location-dot':'location-dot inactive'}/><strong>{locationStatus(state)}</strong></div>
    {state.fix&&<dl className="location-facts"><div><dt>定位精度</dt><dd>{accuracyLabel(state.fix.accuracyM)}</dd></div><div><dt>最近更新</dt><dd>{new Date(state.fix.timestamp).toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}{!live?'（上次位置）':''}</dd></div></dl>}
    {state.fix&&state.fix.accuracyM>50&&<p className="location-caution">定位精度較低，請比對附近地標，無法據此判斷位於道路的哪一側。</p>}
    {routingArea==='outside'&&<p className="location-caution">目前位置在路線規劃範圍外，仍可使用定位與回到我的位置。</p>}
    {routingArea==='boundary'&&<p className="location-caution">你可能在路線規劃範圍的邊緣。</p>}
    {state.fix&&state.status==='tracking'&&!live&&<p className="location-caution">定位暫時沒有更新。地圖顯示的是上次的位置。</p>}
    {state.message&&<p className={state.status==='error'?'location-caution':'location-message'} role="status">{state.message}</p>}
  </>
}

export default function LocationControls({state,session,onActivity}:{state:LocationSnapshot;session:DeviceLocationSession;onActivity:()=>void}) {
  const [open,setOpen]=useState(false)
  const ref=useRef<HTMLDialogElement>(null)
  const autoClose=useRef(false)
  const live=isLiveLocation(state)
  const running=state.status==='requesting'||state.status==='tracking'
  useEffect(()=>{
    if(!open)return
    const trigger=document.activeElement as HTMLElement|null
    ref.current?.showModal()
    return()=>{ref.current?.close();trigger?.focus({preventScroll:true})}
  },[open])
  useEffect(()=>{if(autoClose.current&&state.status==='tracking'){autoClose.current=false;setOpen(false)}},[state.status])
  const start=()=>{autoClose.current=true;onActivity();session.start()}
  const follow=()=>{onActivity();session.setFollowing(true);setOpen(false)}
  return <>
    <span className="sr-only" role="status">{state.status==='off'?state.message:locationStatus(state)}</span>
    <button className={`map-tool location-tool ${live?'active':''}`} aria-label="定位我" aria-haspopup="dialog" title="定位我" onClick={()=>setOpen(true)}>{state.status==='requesting'?<LoaderCircle className="spinner" size={20}/>:<LocateFixed size={21}/>}</button>
    {state.status!=='off'&&<button className={`location-status-chip ${live?'':'inactive'}`} onClick={()=>setOpen(true)} aria-label={`位置設定：${locationStatus(state)}`}><MapPin size={16}/><span>{locationStatus(state)}{state.fix&&<small>精度{accuracyLabel(state.fix.accuracyM)}</small>}</span></button>}
    {open&&<dialog ref={ref} className="location-dialog" aria-labelledby="location-title" onCancel={e=>{e.preventDefault();setOpen(false)}} onClick={e=>{if(e.target===e.currentTarget)setOpen(false)}}>
      <div className="dialog-header"><h2 id="location-title">我的位置</h2><button className="icon-button" onClick={()=>setOpen(false)} aria-label="關閉位置設定"><X size={22}/></button></div>
      <p className="location-intro">允許定位後，地圖會顯示你的位置和大約的誤差範圍。</p>
      <LocationDetails state={state}/>
      <div className="location-dialog-actions">
        {live?<><button className="button primary" onClick={follow}><LocateFixed size={18}/>回到我的位置</button><button className="button secondary" aria-pressed={state.following} onClick={()=>{if(!state.following)onActivity();session.setFollowing(!state.following)}}>{state.following?<Pause size={17}/>:<Play size={17}/>} {state.following?'暫停地圖跟隨':'跟隨我的位置'}</button></>:state.status==='requesting'?<button className="button secondary" onClick={()=>{autoClose.current=false;session.stop()}}>取消定位</button>:<button className="button primary" onClick={start}><LocateFixed size={18}/>{state.status==='paused'?'繼續定位':state.status==='error'||state.fix?'重新定位':'同意並開啟定位'}</button>}
        {(running||state.fix||state.status==='paused')&&<button className="button plain" onClick={()=>{autoClose.current=false;session.stop()}}><Square size={16}/>停止定位並清除位置</button>}
      </div>
      <p className="location-privacy">定位只用於本頁。分享連結會帶上你選的起終點，回報會公開你選的位置。</p>
    </dialog>}
  </>
}
