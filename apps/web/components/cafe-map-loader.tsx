'use client';

import dynamic from 'next/dynamic';
import type { CafeMapProps } from './cafe-map';

const DynamicCafeMap = dynamic(() => import('./cafe-map').then((m) => m.CafeMap), {
  ssr: false,
  loading: () => <div className="map-skeleton">Loading map…</div>,
});

export function CafeMapLoader(props: CafeMapProps) {
  return <DynamicCafeMap {...props} />;
}
