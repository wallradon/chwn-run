import L from 'leaflet';
import { useCallback, useEffect, useRef } from 'react';
import type { GeoPoint, RunPost } from '../types';
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  createLeafletMap,
  createRunClusterGroup,
  createRunPinIcon,
} from '../lib/map';

interface HomeMapProps {
  posts: RunPost[];
  activeId: string | null;
  fitToken: number;
  userLocation: GeoPoint | null;
  onActivate: (id: string) => void;
  onDismiss: () => void;
}

const USER_LOCATION_ZOOM = 13;

export function HomeMap({
  posts,
  activeId,
  fitToken,
  userLocation,
  onActivate,
  onDismiss,
}: HomeMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.MarkerClusterGroup | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const userMarkerRef = useRef<L.Marker | null>(null);
  const lastUserLocationRef = useRef('');
  const userLocationRef = useRef<GeoPoint | null>(userLocation);
  userLocationRef.current = userLocation;
  const initialFitDoneRef = useRef(false);
  const lastFitTokenRef = useRef(fitToken);
  const onActivateRef = useRef(onActivate);
  const onDismissRef = useRef(onDismiss);
  onActivateRef.current = onActivate;
  onDismissRef.current = onDismiss;

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const map = createLeafletMap(element, { center: DEFAULT_MAP_CENTER, zoom: DEFAULT_MAP_ZOOM });
    mapRef.current = map;
    const layer = createRunClusterGroup();
    layer.addTo(map);
    layerRef.current = layer;

    const handleMapClick = () => onDismissRef.current();
    map.on('click', handleMapClick);
    const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    observer.observe(element);

    return () => {
      observer.disconnect();
      map.off('click', handleMapClick);
      layer.clearLayers();
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      lastUserLocationRef.current = '';
      map.stop();
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      markersRef.current.clear();
      // StrictMode remounts effects in development. Re-arm the initial fit so
      // the second map instance still frames all activities.
      initialFitDoneRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    markersRef.current.clear();
    for (const post of posts) {
      const active = post.id === activeId;
      const marker = L.marker([post.location.lat, post.location.lng], {
        icon: createRunPinIcon(post.visibility, active),
        title: `${post.title} — ${post.location.name}`,
        alt: `กิจกรรม ${post.title}`,
        keyboard: true,
        riseOnHover: true,
        bubblingMouseEvents: false,
        zIndexOffset: active ? 1000 : 0,
      });
      const tooltip = document.createElement('span');
      tooltip.textContent = post.title;
      marker.bindTooltip(tooltip, {
        direction: 'top',
        offset: [0, -24],
        opacity: 1,
        className: 'run-tooltip',
      });
      marker.on('click', (event) => {
        L.DomEvent.stopPropagation(event);
        onActivateRef.current(post.id);
      });
      marker.addTo(layer);
      markersRef.current.set(post.id, marker);
    }
  }, [posts, activeId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!userLocation) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      return;
    }
    if (!userMarkerRef.current) {
      const icon = L.divIcon({
        className: 'user-location-shell',
        html: '<span class="user-location-pulse" aria-hidden="true"></span>',
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      userMarkerRef.current = L.marker([userLocation.lat, userLocation.lng], {
        icon,
        interactive: false,
        keyboard: false,
        zIndexOffset: 3000,
      }).addTo(map);
    } else {
      userMarkerRef.current.setLatLng([userLocation.lat, userLocation.lng]);
    }
  }, [userLocation]);

  const fitAll = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    if (posts.length === 0) {
      map.setView(DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM);
      return;
    }
    const points = posts.map((post) => L.latLng(post.location.lat, post.location.lng));
    if (points.length === 1) {
      map.flyTo(points[0], 15, { duration: 0.5 });
      return;
    }
    map.fitBounds(L.latLngBounds(points), {
      paddingTopLeft: L.point(68, 76),
      paddingBottomRight: L.point(68, 110),
      animate: true,
      duration: 0.55,
    });
  }, [posts]);

  useEffect(() => {
    if (initialFitDoneRef.current) return;
    if (userLocation) {
      initialFitDoneRef.current = true;
      mapRef.current?.setView([userLocation.lat, userLocation.lng], USER_LOCATION_ZOOM);
      return;
    }
    if (posts.length === 0) return;
    initialFitDoneRef.current = true;
    const frame = requestAnimationFrame(() => {
      mapRef.current?.invalidateSize({ animate: false });
      // Geolocation can resolve in the same frame as the initial posts load.
      // Once a user location exists, it owns the initial view.
      if (!userLocationRef.current) fitAll();
    });
    return () => cancelAnimationFrame(frame);
  }, [posts, fitAll, userLocation]);

  useEffect(() => {
    if (!userLocation) return;
    const key = `${userLocation.lat},${userLocation.lng}`;
    if (lastUserLocationRef.current === key) return;
    lastUserLocationRef.current = key;
    const map = mapRef.current;
    if (!map) return;
    initialFitDoneRef.current = true;
    map.setView([userLocation.lat, userLocation.lng], USER_LOCATION_ZOOM);
  }, [userLocation]);

  useEffect(() => {
    if (lastFitTokenRef.current === fitToken) return;
    lastFitTokenRef.current = fitToken;
    fitAll();
  }, [fitToken, fitAll]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer || !activeId) return;
    const marker = markersRef.current.get(activeId);
    if (!marker) return;
    let disposed = false;
    // If several runs share a spot, let the cluster plugin zoom in or
    // spiderfy them before we centre and open the selected pin's tooltip.
    layer.zoomToShowLayer(marker, () => {
      if (disposed) return;
      map.panTo(marker.getLatLng(), { animate: true, duration: 0.4 });
      marker.openTooltip();
    });
    return () => {
      disposed = true;
    };
  }, [activeId, posts]);

  return (
    <div
      ref={containerRef}
      className="map-canvas"
      role="application"
      aria-label="แผนที่กิจกรรมวิ่ง เลือกหมุดเพื่อดูตัวอย่างกิจกรรม"
    />
  );
}
