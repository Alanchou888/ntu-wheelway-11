import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const data = (file: string) => JSON.parse(readFileSync(`public/data/street-review/${file}.json`,'utf8'))

it('preserves all workbook sheets and connects map records to their source rows', () => {
  const { tables, points } = data('index') as {
    tables:{ id:string; rows:number }[]
    points:{ id:string; kind:string; table:string; row:number; links:string[] }[]
  }
  expect(tables).toHaveLength(45)
  const rows = new Map(tables.map(table=>{
    const entries = data(table.id) as [number,object][]
    expect(entries).toHaveLength(table.rows)
    return [table.id,new Set(entries.map(([row])=>row))]
  }))
  expect(new Set(points.map(point=>point.id)).size).toBe(points.length)
  expect(points.every(point=>rows.get(point.table)?.has(point.row))).toBe(true)
  expect(points.filter(point=>point.kind==='pending')).toHaveLength(111)
  expect(points.filter(point=>point.kind==='near')).toHaveLength(2426)
  expect(points.filter(point=>point.kind==='issue')).toHaveLength(173)
  expect(points.find(point=>point.id==='N0123')?.links[0]).toMatch(/^https:\/\/www\.google\.com\/maps\//)
})

it('retains coverage states for both surveys and the workbook road IDs',()=>{
  const coverage = data('coverage') as {lines:[string,number,number,[number,number][]][]; roads:Record<string,unknown>; stats:number[][]}
  expect(coverage.lines).toHaveLength(1805)
  expect(Object.keys(coverage.roads)).toHaveLength(641)
  expect(coverage.lines.every(([road,before,after,geometry])=>road in coverage.roads &&
    [0,1,2].includes(before) && [0,1,2].includes(after) && geometry.length>=2 &&
    geometry.every(([lon,lat])=>lon>121.52&&lon<121.56&&lat>24.99&&lat<25.04))).toBe(true)
  expect(coverage.stats[1][2]/coverage.stats[1].reduce((a,b)=>a+b,0)).toBeCloseTo(.832,3)
})
