import { useEffect, useRef, useState } from 'react'
import PhotoGallery from './PhotoGallery'

export default function WorkbookImages({ sheet, row, book }: { sheet: string; row: number; book: string }) {
  const [images,setImages]=useState<Blob[]>([])
  const [status,setStatus]=useState('')
  const [urls,setUrls]=useState<string[]>([])
  const request=useRef(0)
  useEffect(()=>{
    const next=images.map(photo=>URL.createObjectURL(photo))
    setUrls(next)
    return ()=>next.forEach(url=>URL.revokeObjectURL(url))
  },[images])
  useEffect(()=>()=>{request.current++},[])
  async function show(file: File) {
    const current=++request.current
    setImages([])
    setStatus('讀取原表圖片…')
    try {
      const {workbookImages}=await import('./workbook-images')
      const found=await workbookImages(file,sheet,row)
      if (request.current!==current) return
      setImages(found)
      setStatus(found.length ? `第 ${row} 列有 ${found.length} 張內嵌圖片` : `第 ${row} 列沒有可讀取的內嵌圖片。`)
    } catch(error) {
      if (request.current===current) setStatus(error instanceof Error ? error.message : '無法讀取原表圖片。')
    }
  }
  return <details className="street-review-image">
    <summary>看這一列的 Excel 原始圖片</summary>
    <p>選擇「{book}」原始 .xlsx。圖片會在你的裝置上顯示，檔案不會上傳。</p>
    <input type="file" aria-label="選擇 Excel 原始工作簿" accept=".xlsx" onChange={event=>{
      const input=event.currentTarget
      const file=input.files?.[0]
      if(file) void show(file)
      input.value=''
    }} />
    {status && <p role="status">{status}</p>}
    {urls.length>0 && <PhotoGallery photos={urls.map((src,index)=>({src, alt:`${sheet}第 ${row} 列圖片 ${index+1}`, caption:`Excel 內嵌圖片 ${index+1}`}))} />}
  </details>
}
