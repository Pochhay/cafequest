'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Cafe } from '@cafequest/types';
import {
  distanceMeters,
  formatDistance,
  GPS_CHECKIN_RADIUS_METERS,
  type GeoPoint,
} from '@cafequest/domain';
import { ArrowRightIcon, CloseIcon, LocateIcon } from './icons';

const PRIMARY_STYLE = 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json';
const FALLBACK_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const WORKER_URL = '/maplibre-gl-worker.mjs';
const PHNOM_PENH_CENTER: [number, number] = [104.9228, 11.5528];
const FIT_PADDING = { top: 64, right: 48, bottom: 72, left: 48 };

const CUP_PIN_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M17 8h1a4 4 0 1 1 0 8h-1"/>' +
  '<path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/>' +
  '<path d="M6 2v2M10 2v2M14 2v2"/>' +
  '</svg>';

/** Build a GeoJSON polygon approximating a circle of `radiusMeters` around (lng, lat). */
function createGeofencePolygon(lng: number, lat: number, radiusMeters: number, steps = 48) {
  const coords: [number, number][] = [];
  const latRad = (lat * Math.PI) / 180;
  const metersPerDegLat = 111_320;
  const metersPerDegLng = Math.max(1, 111_320 * Math.cos(latRad));

  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    const dx = Math.cos(angle) * radiusMeters;
    const dy = Math.sin(angle) * radiusMeters;
    coords.push([lng + dx / metersPerDegLng, lat + dy / metersPerDegLat]);
  }

  return {
    type: 'Feature' as const,
    properties: {},
    geometry: {
      type: 'Polygon' as const,
      coordinates: [coords],
    },
  };
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface CafeMapProps {
  cafes: Cafe[];
  selectedId?: string | null;
  onSelect?: (cafeId: string | null) => void;
  focusedCafe?: Cafe | null;
  userLocation?: GeoPoint | null;
  onLocate?: (loc: GeoPoint) => void;
  showLocate?: boolean;
  height?: string;
}

export function CafeMap({
  cafes,
  selectedId = null,
  onSelect,
  focusedCafe = null,
  userLocation = null,
  onLocate,
  showLocate = true,
  height = '540px',
}: CafeMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, { marker: maplibregl.Marker; el: HTMLButtonElement }>>(
    new Map()
  );
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const usedFallbackRef = useRef(false);
  const loadedRef = useRef(false);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const [mapError, setMapError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);

  const mappableCafes = useMemo(
    () =>
      (focusedCafe ? [focusedCafe] : cafes).filter(
        (c): c is Cafe & { lat: number; lng: number } => c.lat !== null && c.lng !== null
      ),
    [cafes, focusedCafe]
  );

  const selectedCafe = useMemo(() => {
    if (focusedCafe || !selectedId) return null;
    return mappableCafes.find((c) => c.id === selectedId) ?? null;
  }, [focusedCafe, selectedId, mappableCafes]);

  // Add/update the 100m GPS geofence ring in focusedCafe mode.
  function syncGeofence(map: maplibregl.Map, cafe: Cafe | null) {
    if (!cafe || cafe.lat === null || cafe.lng === null) return;
    const data = createGeofencePolygon(cafe.lng, cafe.lat, GPS_CHECKIN_RADIUS_METERS);
    const existing = map.getSource('geofence') as maplibregl.GeoJSONSource | undefined;
    if (existing) {
      existing.setData(data);
      return;
    }
    map.addSource('geofence', { type: 'geojson', data });
    map.addLayer({
      id: 'geofence-fill',
      type: 'fill',
      source: 'geofence',
      paint: {
        'fill-color': '#00754a',
        'fill-opacity': 0.14,
      },
    });
    map.addLayer({
      id: 'geofence-outline',
      type: 'line',
      source: 'geofence',
      paint: {
        'line-color': '#00754a',
        'line-width': 2,
        'line-dasharray': [3, 2],
      },
    });
  }

  // Initialize MapLibre once.
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    let map: maplibregl.Map;
    try {
      maplibregl.setWorkerUrl(WORKER_URL);

      const initialCenter: [number, number] =
        focusedCafe && focusedCafe.lng !== null && focusedCafe.lat !== null
          ? [focusedCafe.lng, focusedCafe.lat]
          : PHNOM_PENH_CENTER;

      map = new maplibregl.Map({
        container: el,
        style: PRIMARY_STYLE,
        center: initialCenter,
        zoom: focusedCafe ? 15.5 : 13,
        attributionControl: { compact: true },
      });
    } catch {
      setMapError('Interactive map requires WebGL, which is unavailable in this browser.');
      return;
    }

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

    const handleLoad = () => {
      loadedRef.current = true;
      map.resize();
      if (focusedCafe) syncGeofence(map, focusedCafe);
    };

    const handleStyleData = () => {
      if (focusedCafe && map.isStyleLoaded()) syncGeofence(map, focusedCafe);
    };

    const handleError = (evt: { error?: { message?: string } }) => {
      const msg = evt?.error?.message ?? '';
      if (msg.toLowerCase().includes('worker')) return;
      if (!loadedRef.current && !usedFallbackRef.current) {
        usedFallbackRef.current = true;
        map.setStyle(FALLBACK_STYLE);
      }
    };

    map.on('load', handleLoad);
    map.on('styledata', handleStyleData);
    map.on('error', handleError);

    mapRef.current = map;
    const rafId = requestAnimationFrame(() => map.resize());

    // Resize smoothly when parent layout switches between split/map views.
    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(el);

    const markers = markersRef.current;
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      markers.forEach(({ marker }) => marker.remove());
      markers.clear();
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      loadedRef.current = false;
      mapRef.current = null;
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync café markers whenever the filtered list changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const existing = markersRef.current;
    const nextIds = new Set(mappableCafes.map((c) => c.id));

    existing.forEach(({ marker }, id) => {
      if (!nextIds.has(id)) {
        marker.remove();
        existing.delete(id);
      }
    });

    for (const cafe of mappableCafes) {
      if (existing.has(cafe.id)) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'map-pin';
      btn.dataset.cafeId = cafe.id;
      btn.setAttribute('aria-label', `Select ${cafe.name} on map`);
      const inner = document.createElement('span');
      inner.className = 'map-pin__inner';
      inner.innerHTML = CUP_PIN_SVG;
      btn.appendChild(inner);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelectRef.current?.(cafe.id);
      });

      const marker = new maplibregl.Marker({ element: btn, anchor: 'center' })
        .setLngLat([cafe.lng, cafe.lat])
        .addTo(map);
      existing.set(cafe.id, { marker, el: btn });
    }

    // Fit bounds to current cafés list.
    const duration = prefersReducedMotion() ? 0 : 500;
    if (focusedCafe && focusedCafe.lng !== null && focusedCafe.lat !== null) {
      map.easeTo({ center: [focusedCafe.lng, focusedCafe.lat], zoom: 15.5, duration });
      if (map.isStyleLoaded()) syncGeofence(map, focusedCafe);
    } else if (mappableCafes.length >= 2) {
      const bounds = new maplibregl.LngLatBounds();
      for (const c of mappableCafes) bounds.extend([c.lng, c.lat]);
      map.fitBounds(bounds, { padding: FIT_PADDING, maxZoom: 15, duration });
    } else if (mappableCafes.length === 1) {
      const only = mappableCafes[0]!;
      map.easeTo({ center: [only.lng, only.lat], zoom: 15, duration });
    }
  }, [mappableCafes, focusedCafe]);

  // Sync active pin styling and ease camera to selected café.
  useEffect(() => {
    const map = mapRef.current;
    markersRef.current.forEach(({ el }, id) => {
      const active = focusedCafe ? id === focusedCafe.id : id === selectedId;
      el.classList.toggle('map-pin--active', active);
      el.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    if (!map || focusedCafe || !selectedId) return;
    const target = mappableCafes.find((c) => c.id === selectedId);
    if (!target) return;

    map.easeTo({
      center: [target.lng, target.lat],
      zoom: Math.max(map.getZoom(), 14.5),
      duration: prefersReducedMotion() ? 0 : 450,
    });
  }, [selectedId, focusedCafe, mappableCafes]);

  // Sync user location dot marker.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!userLocation) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      return;
    }

    if (!userMarkerRef.current) {
      const dot = document.createElement('div');
      dot.className = 'map-user-dot';
      dot.setAttribute('aria-label', 'Your location');
      userMarkerRef.current = new maplibregl.Marker({ element: dot, anchor: 'center' })
        .setLngLat([userLocation.lng, userLocation.lat])
        .addTo(map);

      if (mappableCafes.length > 0 && !focusedCafe) {
        const bounds = new maplibregl.LngLatBounds();
        bounds.extend([userLocation.lng, userLocation.lat]);
        for (const c of mappableCafes) bounds.extend([c.lng, c.lat]);
        map.fitBounds(bounds, {
          padding: 56,
          maxZoom: 15,
          duration: prefersReducedMotion() ? 0 : 500,
        });
      }
    } else {
      userMarkerRef.current.setLngLat([userLocation.lng, userLocation.lat]);
    }
  }, [userLocation, mappableCafes, focusedCafe]);

  function handleLocate() {
    if (!navigator.geolocation) {
      setLocateError('Location is not supported in this browser.');
      return;
    }
    setLocating(true);
    setLocateError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onLocate?.({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        setLocating(false);
        setLocateError('Location access denied — enable it to sort cafés by distance.');
      },
      { enableHighAccuracy: true, timeout: 10_000 }
    );
  }

  if (mapError) {
    return (
      <div className="map-skeleton" style={{ height }}>
        <p className="muted" style={{ margin: 0, textAlign: 'center', maxWidth: '30ch' }}>
          {mapError}
        </p>
      </div>
    );
  }

  const selectedDistance =
    selectedCafe && userLocation
      ? formatDistance(distanceMeters(userLocation, { lat: selectedCafe.lat, lng: selectedCafe.lng }))
      : null;

  return (
    <div className="map-frame" style={{ height }}>
      <div ref={containerRef} className="map-canvas" />

      {showLocate && (
        <div className="map-top-left">
          <button
            type="button"
            className="map-locate-btn"
            onClick={handleLocate}
            disabled={locating}
          >
            <LocateIcon size={15} />
            {locating ? 'Locating…' : userLocation ? 'Update location' : 'Near me'}
          </button>
          {locateError && <p className="map-locate-error">{locateError}</p>}
        </div>
      )}

      {selectedCafe && (
        <div className="map-preview reveal" role="region" aria-label={`Preview of ${selectedCafe.name}`}>
          <button
            type="button"
            className="map-preview__close"
            aria-label="Close preview"
            onClick={() => onSelect?.(null)}
          >
            <CloseIcon size={15} />
          </button>
          <div className="map-preview__chips">
            {selectedCafe.category && <span className="chip">{selectedCafe.category}</span>}
            {selectedDistance && <span className="chip chip--linen mono">{selectedDistance}</span>}
          </div>
          <h3>{selectedCafe.name}</h3>
          {selectedCafe.address && <p className="muted">{selectedCafe.address}</p>}
          <Link className="btn btn--sm" href={`/cafes/${selectedCafe.id}`}>
            View café
            <ArrowRightIcon size={14} />
          </Link>
        </div>
      )}
    </div>
  );
}
