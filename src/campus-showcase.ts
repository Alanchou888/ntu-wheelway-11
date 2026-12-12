import type { CatalogPlace } from './types'
import { campusStreetSources } from './campus-path-evidence'
import type { StreetSource } from './campus-path-evidence'

const observations: Partial<Record<string, { title: string; note: string; street?: StreetSource }>> = {
  AT3041: { title: '廣場與階梯旁坡道', note: '館旁草坪邊是寬磚面步道；階梯旁的石板坡道有扶手，試走時上坡較費力。', street: campusStreetSources.library },
  AT1044: { title: '東側戶外坡道與一樓通道', note: '東側有灰色鋪面的扶手坡道，入口約 98 公分。一樓扶手間約 89 公分，這兩筆量在不同位置。' },
  AT2038: { title: '南側磚面步道', note: '磚道繞過樹座與草坪。靠建物上平台的階緣與外側直行步道分開。', street: campusStreetSources.teaching },
  AT2042: { title: '靠椰林大道一側', note: '街景可見柏油主線、樹帶與平行人行鋪面。由主線轉往館側時，留意跨越路緣的位置。', street: campusStreetSources.forestry },
  AT4031: { title: '南側植草磚通道', note: '南側設備旁的通道可見連續植草磚孔隙，局部長草。', street: campusStreetSources.lifeScience },
  AT4025: { title: '弧形正門階梯', note: '弧形正門平台前有數級階梯，外側另有沿草坪延伸的步道。', street: campusStreetSources.management },
  AT4018: { title: '館旁道路與平台邊緣', note: '館旁路面連接建物側平台，照片可見路緣、階面與靠路側的停放車輛。', street: campusStreetSources.geography },
  AT2011: { title: '館旁柏油巷道', note: '街景可見柏油通道，一側有停放單車，另一側有突出階緣，轉入館側時留意高差。', street: campusStreetSources.studentCenter },
}

export function campusExample(place: CatalogPlace) {
  return place.campusCode ? observations[place.campusCode] : undefined
}
