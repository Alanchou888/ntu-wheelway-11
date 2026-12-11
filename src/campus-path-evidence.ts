import { fieldObservation } from './field-observations'
import { distanceToLineM } from './road-conditions'
import type { PlannedLeg } from './routing-plan'
import type { Coordinate } from './types'

export interface StreetSource {
  date: string
  url: string
}

export const campusStreetSources = {
  library: { date: '2020-08-28', url: 'https://www.mapillary.com/app/?pKey=4548130715200270&focus=photo' },
  teaching: { date: '2022-04-06', url: 'https://www.mapillary.com/app/?pKey=534983611530698&focus=photo' },
  forestry: { date: '2020-08-14', url: 'https://www.mapillary.com/app/?pKey=1442835062763623&focus=photo' },
  geography: { date: '2020-07-19', url: 'https://www.mapillary.com/app/?pKey=3642438705862616&focus=photo' },
  lifeScience: { date: '2016-10', url: 'https://www.google.com/maps/@?api=1&map_action=pano&pano=U6nL_B8qkx-o8YRgxTlsqQ&heading=64.4' },
  management: { date: '2016-10', url: 'https://www.google.com/maps/@?api=1&map_action=pano&pano=6QTNXBRc2caab967objVBw&heading=90' },
  studentCenter: { date: '2017-01', url: 'https://www.google.com/maps/@?api=1&map_action=pano&pano=LAd601PI3vRixGtFpPhIzQ' },
  moonLake: { date: '2016-10', url: 'https://www.google.com/maps/@?api=1&map_action=pano&pano=A8Qxej9Xh2K--BiMlYM5LA&heading=89.87' },
  socialScience: { date: '2016-10', url: 'https://www.google.com/maps/@?api=1&map_action=pano&pano=s4rTO0PRySVWNuX_CqMhmQ&heading=254.87' },
} satisfies Record<string, StreetSource>

interface PathObservation {
  wayId: number
  coordinate: Coordinate
  distanceM: number
  name: string
  material: string
  condition?: string
  fieldId?: string
  street?: StreetSource
  widthBandCm?: [number, number]
}

// Keep local conditions on the documented alignment and near the photographed spot.
const observations: PathObservation[] = [
  {
    wayId: 1490458557, coordinate: [121.540092, 25.018461], distanceM: 9,
    name: '水杉道南側灰磚步道', material: '地磚', condition: '局部磚塊錯位，經過會顛簸',
    fieldId: 'field-bricks',
  },
  {
    wayId: 1052244441, coordinate: [121.5371386, 25.0199685], distanceM: 7,
    name: '醉月湖西側草坪小徑', material: '顆粒鋪面', condition: '顆粒鋪面有橫向接縫，局部可能顛簸',
    street: campusStreetSources.moonLake, widthBandCm: [80, 140],
  },
  {
    wayId: 446345187, coordinate: [121.5422621, 25.0209906], distanceM: 28,
    name: '社科院北側自行車站旁', material: '地磚', condition: '車架緊鄰磚道，停放情形影響可用寬度',
    street: campusStreetSources.socialScience, widthBandCm: [150, 250],
  },
  {
    wayId: 978899876, coordinate: [121.5376064, 25.0156079], distanceM: 12,
    name: '共同教學館南側步道', material: '地磚', condition: '靠樹座一側有停車與格柵', widthBandCm: [180, 300],
    street: {
      date: '2016-10', url: 'https://www.google.com/maps/@?api=1&map_action=pano&pano=3yzyY0ZLdmaom7BFUrZOIA&heading=0',
    },
  },
  {
    wayId: 1493587181, coordinate: [121.536331, 25.018492], distanceM: 5,
    name: '博雅西南側有遮蔽的走廊', material: '地磚',
    fieldId: 'field-covered-walkway',
  },
  {
    wayId: 978888064, coordinate: [121.5379, 25.0184], distanceM: 6,
    name: '蒲葵道紅線旁', material: '柏油', condition: '柏油局部有傾斜，輪椅可能偏向一側',
    fieldId: 'field-redline-incline',
  },
]

export function campusPathObservation(leg: PlannedLeg) {
  if (leg.way.separateLevel || leg.way.crossing) return
  return observations.find(point => point.wayId === leg.way.osmId &&
    distanceToLineM(point.coordinate, leg.coordinates) <= point.distanceM)
}

export function nearbyOutdoorMeasurement(ids: string[]) {
  const ramps = ids.flatMap(id => fieldObservation(id) ?? []).filter(point => point.kind === 'ramp' && !point.level)
  return {
    slope: ramps.find(point => point.angles?.some(reading => reading.degrees !== null)),
    width: ramps.find(point => point.width),
  }
}

// Rounded ranges from overlapping named polygons in the campus road layer.
// These are the mapped road envelope, including space outside a usable wheelchair lane.
const roadwayRanges = [
  { polygon: 1, ids: [29235719, 299837902, 299837906], bandM: [6, 7] },
  { polygon: 2, ids: [350219797, 1480795622], bandM: [15, 16] },
  { polygon: 4, ids: [329242533], bandM: [9, 10] },
  { polygon: 7, ids: [158624109, 543938357, 1524813175], bandM: [10, 11] },
  { polygon: 16, ids: [158624107], bandM: [5, 6] },
  { polygon: 134, ids: [978888064], bandM: [11, 12] },
  { polygon: 135, ids: [28357584], bandM: [11, 12] },
  { polygon: 140, ids: [158624112, 1320960190], bandM: [10, 11] },
]

export const campusRoadLayerUrl = 'https://services3.arcgis.com/pKves1c0n6gyoHMM/ArcGIS/rest/services/Key_Shape_Files/FeatureServer/1'

export function campusRoadwayWidth(leg: PlannedLeg) {
  if (leg.way.separateLevel || leg.way.crossing || !leg.way.name) return
  const road = roadwayRanges.find(item => item.ids.includes(leg.way.osmId))
  if (!road) return
  const [from, to] = road.bandM
  return {
    label: leg.way.name,
    value: `約 ${from}–${to} 公尺`,
    url: `${campusRoadLayerUrl}/query?where=id%3D%27${road.polygon}%27&outFields=id%2Croad%2Cwidth&returnGeometry=false&f=pjson`,
  }
}
