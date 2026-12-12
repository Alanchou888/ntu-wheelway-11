import type { TravelRole } from './slope-reference'

export function widthHint(cm: number, role: TravelRole) {
  if (cm <= 100) {
    return {
      manual: '較窄，留意手圈兩側',
      electric: '較窄，部分車款可能過不去',
      companion: '較窄，陪同者宜前後同行',
    }[role]
  }
  return {
    manual: '預留手圈與會車空間',
    electric: '比對車身外寬與轉向空間',
    companion: '留意能否並行與協助轉向',
  }[role]
}

export function materialHint(material: string, role: TravelRole) {
  if (/顆粒鋪面/.test(material)) {
    return {
      manual: '留意前輪與接縫',
      electric: '留意抓地與局部顛簸',
      companion: '遇接縫可放慢推行',
    }[role]
  }
  if (/碎石|未鋪面|土面|土路|沙地|草地|卵石|石塊/.test(material)) {
    return {
      manual: '留意前輪卡入鬆軟鋪面',
      electric: '留意輪胎抓地與陷輪',
      companion: '留意前輪卡住及推行阻力',
    }[role]
  }
  if (/地磚|植草磚|混凝土板|木板/.test(material)) {
    return {
      manual: '留意小前輪過接縫',
      electric: '留意車輪跨越接縫',
      companion: '協助推行時留意接縫',
    }[role]
  }
}

export function conditionHint(condition: string, role: TravelRole) {
  if (/無法通行/.test(condition)) return
  if (/顛簸|顛坡|粗糙|不平|未鋪面|接縫/.test(condition)) {
    return {
      manual: '推行時留意前輪與顛簸',
      electric: '放慢速度，留意車身偏晃',
      companion: '放慢推行，留意乘坐者穩定',
    }[role]
  }
}
