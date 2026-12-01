type PhotoRow = [number, { A?: string; B?: string; G?: string }]

let authors: Promise<Map<string, string>> | undefined

export async function streetPreview(request: Request, assets: { fetch(request: Request): Promise<Response> }) {
  const url = new URL(request.url)
  const key = /^\/api\/street-preview\/(\d{8,24})$/.exec(url.pathname)?.[1]
  if (!key) return new Response(null, { status: 404 })
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } })

  try {
    authors ??= assets.fetch(new Request(new URL('/data/street-review/photos-6.json', url))).then(async response => {
      if (!response.ok) throw new Error('Street photo register unavailable')
      const rows = await response.json() as PhotoRow[]
      const entries = new Map<string, string>()
      for (const [, row] of rows) {
        if (row.B === 'Mapillary' && /^M-\d+$/.test(row.A ?? '') && row.A && row.G?.trim()) {
          entries.set(row.A.slice(2), row.G.trim())
        }
      }
      return entries
    }).catch(error => {
      authors = undefined
      throw error
    })
    const author = (await authors).get(key)
    if (!author) return new Response(null, { status: 404 })

    const provider = new URL('https://www.mapillary.com/app/')
    provider.searchParams.set('pKey', key)
    const response = await fetch(provider, {
      headers: { Accept: 'text/html', 'User-Agent': 'NTU-Wheelway/2.5 (public street-photo preview)' },
      signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) return new Response(null, { status: 502 })
    const html = await response.text()
    const preview = /<meta\s+property=["']og:image["']\s+content=["']([^"']+)["']/i.exec(html)?.[1]
    if (!preview) return new Response(null, { status: 404 })
    const image = new URL(preview.replaceAll('&amp;', '&'))
    // Exclude the generic sharing logo and accept only the provider's photo CDN.
    if (image.protocol !== 'https:' || !/^scontent[.\w-]+\.fbcdn\.net$/.test(image.hostname) || !image.pathname.startsWith('/m1/')) {
      return new Response(null, { status: 404 })
    }
    return Response.json({ imageUrl: image.href, author }, { headers: { 'Cache-Control': 'public, max-age=300' } })
  } catch {
    return new Response(null, { status: 502 })
  }
}
