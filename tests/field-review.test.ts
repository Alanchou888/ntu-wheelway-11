import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { nearbyPhoto, routePhotoPoints, streetMapPoints, type StreetReviewIndex } from '../src/street-evidence'

const { points }: StreetReviewIndex = JSON.parse(readFileSync('public/data/street-review/index.json','utf8'))
const survey = JSON.parse(readFileSync('docs/field-review/points.json','utf8'))
const archive = JSON.parse(readFileSync('docs/field-review/index.html','utf8').split('const data = ')[1].split(';\n')[0].replace(/;\r?\n[\s\S]*/, ''))

it('joins all survey targets to existing pending locations without upgrading them', () => {
  expect(survey).toHaveLength(111)
  expect(new Set(survey.map((s:any)=>s.id)).size).toBe(111)
  for (const s of survey) {
    const point = points.find(p=>p.id===s.id)!
    expect(point).toMatchObject({coordinate:s.coordinate,kind:'pending'})
    expect(!!nearbyPhoto(point)).toBe(s.status==='nearby')
  }
})

it('ships only the reviewed nearby crops with their original pixels', () => {
  expect(archive.frames).toHaveLength(460)
  expect(archive.reviews).toHaveLength(2)
  for (const r of archive.reviews) {
    const p=points.find(p=>p.id===r.node)!
    expect(nearbyPhoto(p)?.frame).toBe(r.frame)
    expect(readFileSync('public/field/'+r.frame+'.jpg').toString('base64')).toBe(archive.frames.find((f:any)=>f.key===r.frame).thumbnail)
  }
})

it.each(['N1531','N2418'])('shows %s once on nearby routes and omits it elsewhere', id=>{
  const p=points.find(p=>p.id===id)!
  const [x,y]=p.coordinate
  const line:[number,number][]=[[x-.0002,y],[x+.0002,y]]
  expect(routePhotoPoints(points,line)).toEqual([p])
  expect(streetMapPoints(points,line).filter(q=>q.id===id)).toEqual([p])
  expect(routePhotoPoints(points,[[x,y+.001],[x+.0002,y+.001]])).toEqual([])
})
