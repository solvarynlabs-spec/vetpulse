import React, { useState } from 'react';
import { Platform, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import { Button, Header, Row, Screen, T, haptic } from '@/components/ui';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { exportPdfFile, printPdf, useReport } from '@/services/pdf';

const WebView = RNWebView as any;

/** Full-page preview of a generated report before exporting / sharing it as PDF. */
export default function ReportPreview() {
  const p = useTheme();
  const { t } = useI18n();
  const doc = useReport((s) => s.html);
  const name = useReport((s) => s.name);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); haptic.success(); } finally { setBusy(false); } };
  return (
    <Screen scroll={false} edges={['top', 'bottom']}>
      <Header title={t('pdf.preview')} subtitle={name} />
      <View style={{ flex: 1, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: p.border, backgroundColor: '#fff' }}>
        {Platform.OS === 'web'
          ? React.createElement('iframe', { srcDoc: doc, style: { border: 0, width: '100%', height: '100%', background: '#fff' }, title: 'report' })
          : <WebView originWhitelist={['*']} source={{ html: doc }} style={{ flex: 1 }} />}
      </View>
      <Row gap={10} style={{ paddingVertical: 12 }}>
        <Button title={Platform.OS === 'web' ? t('pdf.save') : t('pdf.share')} icon={Platform.OS === 'web' ? 'download' : 'send'} loading={busy} onPress={() => run(() => exportPdfFile(doc, name))} style={{ flex: 1 }} />
        <Button title={t('pdf.print')} icon="document-text" variant="outline" onPress={() => run(() => printPdf(doc))} style={{ flex: 1 }} full={false} />
      </Row>
      <T v="caption" center style={{ marginBottom: 6 }}>{t('pdf.hint')}</T>
    </Screen>
  );
}
