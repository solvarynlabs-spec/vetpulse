import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import { visionHtml } from './visionHtml';
import { handleVisionMessage, registerSender, setVisionStatus } from './bridge';

const WebView = RNWebView as any;

/** Hidden host for the TensorFlow.js detector (native). Mount it on screens that analyse images. */
export function VisionHost() {
  const ref = useRef<any>(null);
  const html = useMemo(() => visionHtml('rn'), []);
  useEffect(() => {
    return registerSender((msg) => ref.current?.postMessage(JSON.stringify(msg)));
  }, []);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: 2, height: 2, opacity: 0, left: -10, top: -10 }}>
      <WebView
        ref={ref}
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://vetpulse.local/' }}
        javaScriptEnabled
        onMessage={(e: { nativeEvent: { data: string } }) => { try { handleVisionMessage(JSON.parse(e.nativeEvent.data)); } catch {} }}
        onError={() => setVisionStatus('error')}
      />
    </View>
  );
}
