import L from 'leaflet';
import { useEffect, useRef } from 'react';
import { MapPin } from 'lucide-react';
import type { GeoFocus, GeoPoint } from '../types';
import { CHIANG_MAI_CENTER, createLeafletMap, createRunPinIcon } from '../lib/map';

interface LocationPickerProps {
  value: GeoPoint | null;
  focus: GeoFocus | null;
  onChange: (point: GeoPoint) => void;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function LocationPicker({ value, focus, onChange }: LocationPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const map = createLeafletMap(element, { center: CHIANG_MAI_CENTER, zoom: 13.25 });
    mapRef.current = map;

    const handleMapClick = (event: L.LeafletMouseEvent) => {
      onChangeRef.current({
        lat: round6(event.latlng.lat),
        lng: round6(event.latlng.lng),
      });
    };
    map.on('click', handleMapClick);
    const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    observer.observe(element);

    return () => {
      observer.disconnect();
      map.off('click', handleMapClick);
      map.stop();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!value) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }

    if (!markerRef.current) {
      const marker = L.marker([value.lat, value.lng], {
        icon: createRunPinIcon('public', true),
        title: 'จุดนัดพบ',
        alt: 'จุดนัดพบที่เลือก',
        keyboard: false,
        draggable: true,
        autoPan: true,
      });
      marker.on('dragend', () => {
        const position = marker.getLatLng();
        onChangeRef.current({ lat: round6(position.lat), lng: round6(position.lng) });
      });
      marker.addTo(map);
      markerRef.current = marker;
    } else {
      const current = markerRef.current.getLatLng();
      if (Math.abs(current.lat - value.lat) > 1e-8 || Math.abs(current.lng - value.lng) > 1e-8) {
        markerRef.current.setLatLng([value.lat, value.lng]);
      }
    }
  }, [value]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus) return;
    map.flyTo([focus.lat, focus.lng], 16, { duration: 0.6 });
  }, [focus]);

  return (
    <div className="location-picker">
      <div
        ref={containerRef}
        className="location-picker__canvas"
        role="application"
        aria-label="แผนที่สำหรับเลือกจุดนัดพบ คลิกบนแผนที่เพื่อปักหมุด หรือลากหมุดเพื่อย้ายตำแหน่ง"
      />
      <div className="location-picker__hint" aria-hidden="true">
        <MapPin size={13} aria-hidden="true" />
        {value ? 'คลิกเพื่อย้ายหมุด' : 'คลิกบนแผนที่เพื่อปักหมุด'}
      </div>
      {value && (
        <div className="location-picker__coords" aria-hidden="true">
          {value.lat.toFixed(5)}, {value.lng.toFixed(5)}
        </div>
      )}
    </div>
  );
}
