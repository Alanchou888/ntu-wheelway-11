import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe,expect,it } from 'vitest'
import { LocationDetails } from '../src/LocationControls'
import type { LocationSnapshot } from '../src/device-location'
const now=Date.parse('2026-10-21T11:00:00Z')
const base:LocationSnapshot={status:'tracking',fix:{coordinate:[121.538,25.017],accuracyM:80,timestamp:now},following:true,message:'',now,focusRequest:1}
describe('location presentation',()=>{
  it('shows device uncertainty and out-of-coverage context without claiming route accessibility',()=>{
    const html=renderToStaticMarkup(createElement(LocationDetails,{state:{...base,fix:{...base.fix!,coordinate:[121.56,25.017]}}}))
    expect(html).toContain('約 80 公尺');expect(html).toContain('定位精度較低');expect(html).toContain('路線規劃範圍外');expect(html).toContain('回到我的位置');expect(html).not.toContain('總圖書館與博雅')
  })
  it('labels old data explicitly and retains the last update time',()=>{
    const html=renderToStaticMarkup(createElement(LocationDetails,{state:{...base,now:now+31_000}}))
    expect(html).toContain('位置待更新');expect(html).toContain('上次位置');expect(html).toContain('定位暫時沒有更新')
  })
})
