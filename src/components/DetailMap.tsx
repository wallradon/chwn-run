import L from 'leaflet';
import { useEffect, useRef } from 'react';
import type { RunPost } from '../types';
import { createLeafletMap, createRunPinIcon } from '../lib/map';

export function DetailMap({ post }: { post: RunPost }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { id, title, visibility, location } = post;

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const map = createLeafletMap(element, {
      center: [location.lat, location.lng],
      zoom: 15.5,
      scrollWheelZoom: false,
      zoomControl: true,
    });
    L.marker([location.lat, location.lng], {
      icon: createRunPinIcon(visibility, true),
      title,
      alt: `จุดนัดพบ ${location.name}`,
      keyboard: false,
      bubblingMouseEvents: false,
    }).addTo(map);

    const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    observer.observe(element);
    return () => {
      observer.disconnect();
      map.stop();
      map.remove();
    };
  }, [id, title, visibility, location.lat, location.lng, location.name]);

  return (
    <div
      ref={containerRef}
      className="map-canvas"
      role="application"
      aria-label={`แผนที่จุดนัดพบ ${location.name}`}
    />
  );
}
