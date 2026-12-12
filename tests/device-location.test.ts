import { beforeEach, describe, expect, it, vi } from 'vitest'
import { accuracyLabel, DeviceLocationSession, isLiveLocation, LOCATION_FRESH_MS, locationRoutingArea, parseDeviceFix } from '../src/device-location'
import { pilotRoutingBounds } from '../src/routing-network'

let now:number
let success:PositionCallback[]
let failure:PositionErrorCallback[]
let provider:Pick<Geolocation,'watchPosition'|'clearWatch'>
const fix=(patch:Partial<GeolocationCoordinates>={},timestamp=now)=>({timestamp,coords:{longitude:121.538,latitude:25.017,accuracy:8,altitude:null,altitudeAccuracy:null,heading:null,speed:null,...patch}} as GeolocationPosition)
beforeEach(()=>{
  now=Date.parse('2026-10-21T11:00:00Z');success=[];failure=[]
  provider={watchPosition:vi.fn((onSuccess,onError)=>{success.push(onSuccess);failure.push(onError!);return success.length-1}),clearWatch:vi.fn()}
})

describe('device positioning requires an explicit action',()=>{
  it('does not request location when created or subscribed',()=>{
    const session=new DeviceLocationSession(provider,true,()=>now)
    const unsubscribe=session.subscribe(()=>{})
    expect(session.snapshot().status).toBe('off');expect(provider.watchPosition).not.toHaveBeenCalled();unsubscribe()
  })
  it('requests fresh high-accuracy readings only after start',()=>{
    const session=new DeviceLocationSession(provider,true,()=>now);session.start()
    expect(session.snapshot().status).toBe('requesting')
    expect(provider.watchPosition).toHaveBeenCalledWith(expect.any(Function),expect.any(Function),{enableHighAccuracy:true,maximumAge:0,timeout:12000})
    success[0](fix());expect(session.snapshot().fix?.coordinate).toEqual([121.538,25.017]);expect(isLiveLocation(session.snapshot())).toBe(true)
  })
  it('rejects unsupported or insecure contexts without starting a watch',()=>{
    for(const [api,secure]of [[undefined,true],[provider,false]] as const){const session=new DeviceLocationSession(api,secure,()=>now);session.start();expect(session.snapshot().status).toBe('error')}
    expect(provider.watchPosition).not.toHaveBeenCalled()
  })
  it('clears watch ID zero and all position data on stop',()=>{
    const session=new DeviceLocationSession(provider,true,()=>now);session.start();success[0](fix());session.stop()
    expect(provider.clearWatch).toHaveBeenCalledWith(0);expect(session.snapshot()).toMatchObject({status:'off',fix:null,following:false})
    success[0](fix({longitude:122}));expect(session.snapshot().fix).toBeNull()
  })
  it('cancels an earlier watch and ignores its late callback after restart',()=>{
    const session=new DeviceLocationSession(provider,true,()=>now);session.start();session.start();success[0](fix({longitude:122}));expect(session.snapshot().fix).toBeNull();success[1](fix());expect(session.snapshot().status).toBe('tracking');expect(provider.clearWatch).toHaveBeenCalledWith(0)
  })
  it('pauses on leaving the foreground and requires explicit resume',()=>{
    const session=new DeviceLocationSession(provider,true,()=>now);session.start();success[0](fix());session.pause();success[0](fix({longitude:122}))
    expect(session.snapshot()).toMatchObject({status:'paused',following:false,fix:{coordinate:[121.538,25.017]}});expect(isLiveLocation(session.snapshot())).toBe(false)
    expect(provider.watchPosition).toHaveBeenCalledTimes(1);session.start();success[1](fix());expect(isLiveLocation(session.snapshot())).toBe(true)
  })
  it('releases a session without retaining its coordinates',()=>{
    const session=new DeviceLocationSession(provider,true,()=>now);session.start();success[0](fix());session.release();expect(session.snapshot().fix).toBeNull();success[0](fix());expect(session.snapshot().status).toBe('off')
  })
})

describe('position quality and recovery',()=>{
  it('recovers a trip watch after temporary signal loss and stops on permission denial',()=>{
    const session=new DeviceLocationSession(provider,true,()=>now)
    session.startTrip();success[0](fix())
    failure[0]({code:2} as GeolocationPositionError)
    expect(isLiveLocation(session.snapshot())).toBe(false)
    expect(provider.clearWatch).not.toHaveBeenCalled()
    now+=1000;success[0](fix({longitude:121.539}))
    expect(isLiveLocation(session.snapshot())).toBe(true)
    expect(session.snapshot().fix?.coordinate[0]).toBe(121.539)
    failure[0]({code:1} as GeolocationPositionError)
    expect(provider.clearWatch).toHaveBeenCalledWith(0)
    expect(session.snapshot().fix).toBeNull()
  })
  it.each([2,3])('retries an initial positioning error %i with approximate accuracy',code=>{
    const session=new DeviceLocationSession(provider,true,()=>now);session.start();failure[0]({code} as GeolocationPositionError)
    expect(session.snapshot().status).toBe('requesting')
    expect(provider.clearWatch).toHaveBeenCalledWith(0)
    expect(provider.watchPosition).toHaveBeenLastCalledWith(expect.any(Function),expect.any(Function),{enableHighAccuracy:false,maximumAge:0,timeout:20_000})
    success[0](fix({longitude:122}))
    expect(session.snapshot().fix).toBeNull()
    success[1](fix({accuracy:340}))
    expect(session.snapshot()).toMatchObject({status:'tracking',following:true,fix:{accuracyM:340}})
  })
  it('only tries approximate positioning once and keeps permission denial terminal',()=>{
    const session=new DeviceLocationSession(provider,true,()=>now);session.start()
    failure[0]({code:3} as GeolocationPositionError);failure[1]({code:3} as GeolocationPositionError)
    expect(session.snapshot().status).toBe('error');expect(provider.watchPosition).toHaveBeenCalledTimes(2)
    session.start();failure[2]({code:1} as GeolocationPositionError)
    expect(session.snapshot().status).toBe('error');expect(provider.watchPosition).toHaveBeenCalledTimes(3)
  })
  it('clears prior location when permission is revoked',()=>{
    const session=new DeviceLocationSession(provider,true,()=>now);session.start();success[0](fix());failure[0]({code:1} as GeolocationPositionError);expect(session.snapshot().fix).toBeNull()
  })
  it('retains an explicitly stale last position after temporary signal failure',()=>{
    const session=new DeviceLocationSession(provider,true,()=>now);session.start();success[0](fix());failure[0]({code:2} as GeolocationPositionError);expect(session.snapshot().fix).not.toBeNull();expect(isLiveLocation(session.snapshot())).toBe(false)
  })
  it('ignores stale data while waiting for a new fix',()=>{
    const session=new DeviceLocationSession(provider,true,()=>now);session.startTrip()
    success[0](fix({},now-45_000))
    expect(session.snapshot()).toMatchObject({status:'requesting',fix:null})
    expect(provider.clearWatch).not.toHaveBeenCalled()
    success[0](fix())
    session.startTrip()
    expect(provider.watchPosition).toHaveBeenCalledTimes(1)
    expect(isLiveLocation(session.snapshot())).toBe(true)
  })
  it('falls back when only stale positions arrive and repeated clicks keep the attempt active', () => {
    const session = new DeviceLocationSession(provider, true, () => now)
    session.startTrip()
    success[0](fix({}, now - 45_000))
    now += 10_000
    session.startTrip()
    success[0](fix({}, now - 45_000))
    expect(provider.watchPosition).toHaveBeenCalledTimes(1)
    now += 2_000
    session.tick()
    expect(provider.clearWatch).toHaveBeenCalledWith(0)
    expect(provider.watchPosition).toHaveBeenLastCalledWith(expect.any(Function), expect.any(Function),
      { enableHighAccuracy: false, maximumAge: 0, timeout: 20_000 })
    success[0](fix())
    expect(session.snapshot().fix).toBeNull()
    success[1](fix())
    expect(isLiveLocation(session.snapshot())).toBe(true)
  })

  it('ends the wait without following when approximate positioning also returns stale data', () => {
    const session = new DeviceLocationSession(provider, true, () => now)
    session.startTrip()
    success[0](fix({}, now - 45_000))
    now += 12_000
    session.tick()
    success[1](fix({}, now - 45_000))
    now += 20_000
    session.tick()
    expect(session.snapshot()).toMatchObject({ status: 'error', fix: null, following: false })
    expect(provider.clearWatch).toHaveBeenCalledWith(1)
    session.startTrip()
    success[2](fix())
    expect(isLiveLocation(session.snapshot())).toBe(true)
  })

  it('marks old readings as stale and refuses to follow them',()=>{
    const session=new DeviceLocationSession(provider,true,()=>now);session.start();success[0](fix());session.setFollowing(false);now+=LOCATION_FRESH_MS+1;session.tick();session.setFollowing(true);expect(isLiveLocation(session.snapshot())).toBe(false);expect(session.snapshot().following).toBe(false)
  })
  it('keeps position updates when map following is disabled',()=>{
    const session=new DeviceLocationSession(provider,true,()=>now);session.start();success[0](fix());session.setFollowing(false);now+=1000;success[0](fix({longitude:121.539}));expect(session.snapshot().fix?.coordinate[0]).toBe(121.539);expect(session.snapshot().following).toBe(false);session.setFollowing(true);expect(session.snapshot().following).toBe(true)
  })
  it('ignores out-of-order readings',()=>{
    const session=new DeviceLocationSession(provider,true,()=>now);session.start();success[0](fix());now+=1000;success[0](fix({longitude:122},now-2000));expect(session.snapshot().fix?.coordinate[0]).toBe(121.538)
  })
  it('allows an explicit recenter request while already following',()=>{
    const session=new DeviceLocationSession(provider,true,()=>now);session.start();success[0](fix());const previous=session.snapshot().focusRequest;session.setFollowing(true);expect(session.snapshot().focusRequest).toBe(previous+1);expect(session.snapshot().following).toBe(true)
  })
  it('handles synchronous browser exceptions and synchronous denial',()=>{
    const throwing={...provider,watchPosition:()=>{throw new Error('blocked')}}
    const session=new DeviceLocationSession(throwing,true,()=>now);session.start();expect(session.snapshot().status).toBe('error')
    const immediate={...provider,watchPosition:(_s:PositionCallback,e?:PositionErrorCallback|null)=>{e?.({code:1} as GeolocationPositionError);return 42}}
    const denied=new DeviceLocationSession(immediate,true,()=>now);denied.start();expect(provider.clearWatch).toHaveBeenCalledWith(42);expect(denied.snapshot().status).toBe('error')
  })
  it('rejects invalid coordinates, uncertainty and timestamps',()=>{
    for(const value of [fix({latitude:91}),fix({longitude:181}),fix({accuracy:-1}),fix({longitude:NaN}),fix({},now-LOCATION_FRESH_MS-1),fix({},now+6000)])expect(()=>parseDeviceFix(value,now)).toThrow()
    expect(parseDeviceFix(fix({accuracy:0}),now).accuracyM).toBe(0)
  })
  it('distinguishes campus positions, outside planning bounds, and overlapping GPS uncertainty',()=>{
    const area = (longitude:number, latitude:number, accuracy=13) =>
      locationRoutingArea(parseDeviceFix(fix({longitude,latitude,accuracy}),now),pilotRoutingBounds)
    expect(area(121.5410552,25.0174983)).toBe('inside')
    expect(area(121.5366969,25.01889)).toBe('inside')
    expect(area(121.545662,25.019381)).toBe('inside')
    expect(area(121.56,25.02)).toBe('outside')
    expect(area(121.55009,25.02)).toBe('boundary')
    expect(area(121.55009,25.02,5)).toBe('outside')
    expect(area(121.55,25.02)).toBe('inside')
    expect(accuracyLabel(1500)).toBe('約 1.5 公里')
  })
})
