import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { mapHtml, type MapData } from './mapHtml';

export type { MapData, MapMarker, MapTrack, MapCircle } from './mapHtml';

export interface OsmMapProps { data: MapData; onMarkerPress?: (id: string) => void; onMapPress?: (lat: number, lng: number) => void; onOffline?: () => void; style?: object }

export function OsmMap({ data, onMarkerPress, onMapPress, onOffline, style }: OsmMapProps) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const html = useMemo(() => mapHtml(data, 'web'), []); // eslint-disable-line react-hooks/exhaustive-deps
  const handlers = useRef({ onMarkerPress, onMapPress, onOffline });
  handlers.current = { onMarkerPress, onMapPress, onOffline };

  useEffect(() => {
    const fn = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      try {
        const m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (!m?.__vp) return;
        if (m.type === 'marker') handlers.current.onMarkerPress?.(m.id);
        if (m.type === 'mapPress') handlers.current.onMapPress?.(m.lat, m.lng);
        if (m.type === 'offline') handlers.current.onOffline?.();
      } catch {}
    };
    window.addEventListener('message', fn);
    return () => window.removeEventListener('message', fn);
  }, []);

  useEffect(() => {
    frame.current?.contentWindow?.postMessage(JSON.stringify({ __vpUpdate: 1, data }), '*');
  }, [data]);

  return (
    <View style={[{ flex: 1, overflow: 'hidden' }, style]}>
      {React.createElement('iframe', { ref: frame, srcDoc: html, style: { border: 0, width: '100%', height: '100%' }, title: 'map' })}
    </View>
  );
}
