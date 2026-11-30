import type { FeatureCollection, MultiPolygon } from 'geojson'
import type { PlanRequest } from './planning-params'

export type Coordinate = [number, number]
export type CatalogCategory = 'building' | 'toilet' | 'elevator' | 'water' | 'rest' | 'ramp' | 'landmark' | 'field'
export interface CatalogPlace {
  id: string; name: string; aliases: string[]; category: CatalogCategory; coordinate: Coordinate
  sourceId: string; sourceUrl: string; retrievedAt: string; verifiedAt: null
  address: string | null; openingHours: string | null; wheelchair: string | null; level: string | null; indoor: string | null
  widthM: number | null; slopePercent: number | null; photos: Photo[]; note: string
  routePlaceId: PlaceId | null; contextId: string | null
  guideUrl?: string
  campusCode?: string
  campusFootprint?: MultiPolygon
}
export interface PlaceCatalog { version: 1; bbox: number[]; sources: PublicSource[]; places: CatalogPlace[]; amenitiesStatus?: 'unavailable' | 'ok' | 'cached' }
export type PlaceId = 'library' | 'boya'
export type Verification = 'demo' | 'unverified' | 'verified' | 'blocked'
export type Mode = 'demo' | 'survey'
export type Preference = 'gentle' | 'short'
export type MapTheme = 'routes' | 'conditions' | 'slope' | 'facilities'
export type Wheelchair = 'manual' | 'electric'
export type Screen = 'setup' | 'compare' | 'detail' | 'confirm' | 'editor' | 'saved' | 'help' | 'plan'
export interface Photo { src: string; alt: string; caption: string; sourceUrl?: string }
export interface Place { id: PlaceId; name: string; coordinate: Coordinate; uid: string; sourceId: string; kind: 'building' }
export interface PublicSource { id: string; label: string; url: string; retrievedAt: string; status: 'ok' | 'cached'; note?: string }
export interface Facility { id: string; name: string; coordinate: Coordinate; widthM: number | null; slopePercent: number | null; sourceId: string; status: 'unverified' }
export interface PathAsset { id: string; name: string; coordinates: Coordinate[]; sourceId: string; wayIds: string[]; note?: string; photos?: Photo[] }
export interface Campus { version: number; retrievedAt: string; sources: PublicSource[]; places: Place[]; facilities: Facility[]; paths: PathAsset[]; context?: FeatureCollection }
export interface Entrance { id: string; placeId: PlaceId; name: string; coordinate: Coordinate; status: Verification; verifiedAt: string | null; source: string; photos: Photo[] }
export interface Segment {
  id: string; name: string; coordinates: Coordinate[]; status: Verification
  maxSlopePercent: number | null; minWidthM: number | null; stepHeightCm: number | null
  hasStairs: boolean | null; surface: string | null; rampLengthM: number | null
  closed: boolean | null; obstacles: string[]; photos: Photo[]; source: string
  sourceUrl?: string; retrievedAt: string | null; verifiedAt: string | null; approximate?: boolean
  fieldPointIds?: string[]; nextLandmark?: string
}
export interface Route {
  id: string; name: string; description: string; kind: 'demo' | 'survey'; walked?: true
  originEntrance: Entrance; destinationEntrance: Entrance; segments: Segment[]
}
export interface SurveyData { version: number; routes: Route[] }
export interface RouteMetrics { distanceM: number; maxSlopePercent: number | null; minWidthM: number | null; maxStepCm: number | null; surfaces: string[] }
export interface RouteLimits { maxSlope: number | null; minWidth: number | null; maxStep: number | null; recheckDays: number | null }
export interface NavigationState { screen: Screen; mode: Mode; origin: PlaceId; wheelchair: Wheelchair; preference: Preference; routeId: string; segmentId: string; limits?: RouteLimits; placeId?: string; category?: CatalogCategory; avoidReports?: boolean; mapTheme?: MapTheme; plan?: PlanRequest; planChoice?: string }
