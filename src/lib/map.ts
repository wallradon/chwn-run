import L from 'leaflet';
import 'leaflet.markercluster';
import type { Visibility } from '../types';

/** Country-wide default view for the map and the location picker. */
export const DEFAULT_MAP_CENTER: [number, number] = [15.87, 100.9925];
export const DEFAULT_MAP_ZOOM = 6;

// Standard OpenStreetMap tiles work without an API key. The interface applies
// a grayscale filter to keep the community's black-and-white visual language.
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

const FOOTPRINTS_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z"/>
    <path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z"/>
    <path d="M16 17h4"/>
    <path d="M4 13h4"/>
  </svg>`;

const LOCK_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect width="16" height="11" x="4" y="10.5" rx="2.5"/>
    <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>
    <path d="M12 15v2"/>
  </svg>`;

export function createRunPinIcon(visibility: Visibility, active: boolean): L.DivIcon {
  const variant = visibility === 'private' ? 'private' : 'public';
  const icon = visibility === 'private' ? LOCK_SVG : FOOTPRINTS_SVG;
  return L.divIcon({
    className: 'run-pin-shell',
    html: `<div class="run-pin run-pin--${variant}${active ? ' is-active' : ''}"><span class="run-pin__body">${icon}</span></div>`,
    iconSize: [48, 56],
    iconAnchor: [24, 52],
    tooltipAnchor: [0, -24],
  });
}

/** Group overlapping or very close pins into a single readable count bubble. */
export function createRunClusterGroup(): L.MarkerClusterGroup {
  return L.markerClusterGroup({
    showCoverageOnHover: false,
    zoomToBoundsOnClick: true,
    spiderfyOnMaxZoom: true,
    maxClusterRadius: 46,
    spiderfyDistanceMultiplier: 1.35,
    animate: true,
    chunkedLoading: false,
    iconCreateFunction: (cluster) =>
      L.divIcon({
        className: 'run-cluster-shell',
        html: `<div class="run-cluster"><span>${cluster.getChildCount()}</span></div>`,
        iconSize: L.point(46, 46),
      }),
  });
}

interface MapInitOptions {
  center?: [number, number];
  zoom?: number;
  scrollWheelZoom?: boolean;
  zoomControl?: boolean;
}

/** Create a Leaflet map with OpenStreetMap tiles, rendered in grayscale. */
export function createLeafletMap(element: HTMLElement, options: MapInitOptions = {}): L.Map {
  const { center = DEFAULT_MAP_CENTER, zoom = DEFAULT_MAP_ZOOM, scrollWheelZoom = true, zoomControl = true } = options;
  const map = L.map(element, {
    zoomControl: false,
    attributionControl: false,
    minZoom: 5,
    maxZoom: 18,
    scrollWheelZoom,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    wheelPxPerZoomLevel: 100,
    // Several views swap maps during SPA navigation. Disabling CSS zoom
    // transitions avoids Leaflet finishing a zoom callback on a removed map
    // pane (the "_leaflet_pos" crash) while still allowing pan/fly interactions.
    zoomAnimation: false,
    fadeAnimation: false,
    markerZoomAnimation: false,
  });
  map.setView(center, zoom);

  if (zoomControl) L.control.zoom({ position: 'topright' }).addTo(map);
  L.control.attribution({ position: 'bottomright', prefix: false }).addTo(map);
  L.tileLayer(TILE_URL, {
    attribution: TILE_ATTRIBUTION,
    maxZoom: 19,
  }).addTo(map);

  return map;
}
