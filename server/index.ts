import { communityApi } from './community'
import { streetPreview } from './street-preview'
import type { CommunityEnv } from './community'
import { buildDemoRoutes } from '../src/routes'
import { buildWalkedRoutes } from '../src/walked-routes'
import { indexReportableRoads } from '../src/community-roads'
import type { RoutingNetwork } from '../src/routing-network'
import campus from '../public/data/campus.json'
import survey from '../public/data/surveyed-routes.json'
import roadSnapshot from '../public/data/routing-network.json'
import type { Campus, SurveyData } from '../src/types'

const segments = [...buildWalkedRoutes(), ...buildDemoRoutes(campus as unknown as Campus), ...(survey as SurveyData).routes].flatMap(route => route.segments)
const ids = new Set(segments.map(segment => segment.id))
const lines = new Map(segments.map(segment => [segment.id, segment.coordinates]))
const reportRoads = indexReportableRoads(roadSnapshot as unknown as RoutingNetwork)
interface Env extends CommunityEnv { ASSETS: { fetch(request: Request): Promise<Response> } }
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname
    if (path.startsWith('/api/street-preview/')) return streetPreview(request, env.ASSETS)
    if (path.startsWith('/api/community/')) return communityApi(request,env,ids,lines,reportRoads)
    if (/^\/(?:team|templates)(?:\/|$)/.test(path)) return new Response('Not found', { status: 404 })
    return env.ASSETS.fetch(request)
  },
}
