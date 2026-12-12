import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';

const WebView = RNWebView as any;
import { mapHtml, type MapData } from './mapHtml';

export type { MapData, MapMarker, MapTrack, MapCircle } from './mapHtml';

export interface OsmMapProps { data: MapData; onMarkerPress?: (id: string) => void; onMapPress?: (lat: number, lng: number) => void; onOffline?: () => void; style?: object }

export function OsmMap({ data, onMarkerPress, onMapPress, onOffline, style }: OsmMapProps) {
  const ref = useRef<any>(null);
  // build the page once; later changes are pushed with injectJavaScript so the map keeps its zoom
  const html = useMemo(() => mapHtml(data, 'rn'), []); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = useRef(false);
  useEffect(() => {
    if (ready.current) ref.current?.injectJavaScript(`window.vpUpdate && window.vpUpdate(${JSON.stringify(data)}); true;`);
  }, [data]);
  return (
    <View style={[{ flex: 1, overflow: 'hidden' }, style]}>
      <WebView
        ref={ref}
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://vetpulse.local/' }}
        javaScriptEnabled
        onMessage={(e: { nativeEvent: { data: string } }) => {
          try {
            const m = JSON.parse(e.nativeEvent.data);
            if (m.type === 'ready') { ready.current = true; ref.current?.injectJavaScript(`window.vpUpdate(${JSON.stringify(data)}); true;`); }
            if (m.type === 'marker') onMarkerPress?.(m.id);
            if (m.type === 'mapPress') onMapPress?.(m.lat, m.lng);
            if (m.type === 'offline') onOffline?.();
          } catch {}
        }}
        style={{ flex: 1, backgroundColor: 'transparent' }}
      />
    </View>
  );
}
