import type { CatalogPlace } from './types'

// Fictional examples for trying the place cards. The planner and public reports never read these values.
const examples: Record<string, { title: string; note: string; width?: number; grade?: number; step?: number }> = {
  AT3041: { title: '入口坡道', note: '假設廣場側入口有坡道和扶手。', width: 110, grade: 5 },
  AT1044: { title: '入口轉彎', note: '假設門前需要轉彎，轉角放置物品時空間會變小。', width: 88 },
  AT2038: { title: '入口階差', note: '假設入口有門檻，另一側有平面入口。', step: 4 },
  AT2042: { title: '坡道與狹窄處', note: '假設坡道兩側有扶手，需依自己的輪椅尺寸評估。', width: 90, grade: 8 },
  AT4031: { title: '地磚接縫', note: '假設入口前有高低不一的地磚接縫。', step: 2.5 },
  AT4025: { title: '車道交會處', note: '假設入口前與車道交會，可先觀察兩側車流。', width: 120 },
  AT4018: { title: '坡度待量測', note: '假設有坡道照片，但目前還沒有沿行進方向的坡度讀值。' },
  AT2011: { title: '尖峰時段通道', note: '假設有人回報下課時通道擁擠，可在不同時段再次確認。' },
}

export function campusExample(place: CatalogPlace) {
  return place.campusCode ? examples[place.campusCode] : undefined
}
