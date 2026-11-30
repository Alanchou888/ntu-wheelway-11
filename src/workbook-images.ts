import { BlobReader, BlobWriter, TextWriter, ZipReader } from '@zip.js/zip.js'

const limit = 16 * 1024 * 1024
const relationNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

function partPath(part: string, target: string) {
  const location = new URL(target, `https://workbook.local/${part}`)
  return location.origin === 'https://workbook.local' ? decodeURIComponent(location.pathname.slice(1)) : ''
}

export async function workbookImages(file: File, title: string, row: number) {
  if (file.size > 512 * 1024 * 1024) throw new Error('請選擇 512 MB 以內的原始 Excel 檔。')
  const zip = new ZipReader(new BlobReader(file), { useWebWorkers: false })
  try {
    const entries = new Map((await zip.getEntries()).map(entry => [entry.filename, entry]))
    async function xml(part: string) {
      const entry = entries.get(part)
      if (!entry || entry.directory || entry.uncompressedSize > limit) return undefined
      const source = await entry.getData(new TextWriter())
      const doc = new DOMParser().parseFromString(source, 'application/xml')
      return doc.getElementsByTagName('parsererror').length ? undefined : doc
    }
    async function relations(part: string) {
      const slash = part.lastIndexOf('/')
      const doc = await xml(`${part.slice(0,slash)}/_rels/${part.slice(slash+1)}.rels`)
      return new Map(Array.from(doc?.getElementsByTagNameNS('*','Relationship') ?? []).flatMap(element => {
        const id=element.getAttribute('Id'), target=element.getAttribute('Target')
        return id && target && element.getAttribute('TargetMode')!=='External' ? [[id,partPath(part,target)]] : []
      }))
    }
    const workbookPart = 'xl/workbook.xml'
    const workbook = await xml(workbookPart)
    const sheet = Array.from(workbook?.getElementsByTagNameNS('*','sheet') ?? []).find(item=>item.getAttribute('name')===title)
    const sheetId=sheet?.getAttributeNS(relationNs,'id')
    const sheetPart=sheetId && (await relations(workbookPart)).get(sheetId)
    if (!sheetPart) throw new Error(`檔案裡找不到「${title}」，請選對應的工作簿。`)
    const drawingRelations=await relations(sheetPart)
    const images: Blob[]=[]
    for (const part of drawingRelations.values()) {
      if (!part.startsWith('xl/drawings/') || !part.endsWith('.xml')) continue
      const drawing=await xml(part)
      const rel=await relations(part)
      for (const anchor of Array.from(drawing?.documentElement.children ?? [])) {
        const from=Array.from(anchor.children).find(element=>element.localName==='from')
        if (from?.getElementsByTagNameNS('*','row')[0]?.textContent!==String(row-1)) continue
        for (const blip of Array.from(anchor.getElementsByTagNameNS('*','blip'))) {
          const id=blip.getAttributeNS(relationNs,'embed')
          const source=id && rel.get(id)
          if (!source || !/^xl\/media\/.+\.(jpe?g|png|webp)$/i.test(source)) continue
          const entry=entries.get(source)
          if (!entry || entry.directory || entry.uncompressedSize > limit) continue
          const mime=/\.png$/i.test(source)?'image/png':/\.webp$/i.test(source)?'image/webp':'image/jpeg'
          images.push(await entry.getData(new BlobWriter(mime)))
          if (images.length>=8) return images
        }
      }
    }
    return images
  } finally { await zip.close() }
}
