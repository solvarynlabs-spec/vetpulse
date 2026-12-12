import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { visionHtml } from './visionHtml';
import { handleVisionMessage, registerSender } from './bridge';

/** Hidden host for the TensorFlow.js detector (web build). */
export function VisionHost() {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const html = useMemo(() => visionHtml('web'), []);
  useEffect(() => {
    const unregister = registerSender((msg) => frame.current?.contentWindow?.postMessage(JSON.stringify(msg), '*'));
    const fn = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      try {
        const m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (m?.__vpv) handleVisionMessage(m);
      } catch {}
    };
    window.addEventListener('message', fn);
    return () => { window.removeEventListener('message', fn); unregister(); };
  }, []);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: 2, height: 2, opacity: 0, left: -10, top: -10 }}>
      {React.createElement('iframe', { ref: frame, srcDoc: html, style: { border: 0, width: 2, height: 2 }, title: 'vision' })}
    </View>
  );
}
