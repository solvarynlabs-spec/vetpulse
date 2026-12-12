import React, { useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@/components/icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, IconBtn, Input, Notice, Row, Sheet, T, haptic } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useApp } from '@/store';

export default function Scan() {
  const router = useRouter();
  const { t } = useI18n();
  const [perm, requestPerm] = useCameraPermissions();
  const [err, setErr] = useState<string>();
  const [manual, setManual] = useState(false);
  const [tag, setTag] = useState('');
  const lock = useRef(false);

  const resolve = (raw: string) => {
    const animals = useApp.getState().animals;
    const norm = (s: string) => s.replace(/\s/g, '').toUpperCase();
    let a = undefined as (typeof animals)[number] | undefined;
    if (raw.startsWith('VETPULSE:')) {
      const [, id, tg] = raw.split(':');
      a = animals.find((x) => x.id === id) ?? animals.find((x) => norm(x.tag) === norm(tg ?? ''));
    } else a = animals.find((x) => norm(x.tag) === norm(raw));
    if (a) { haptic.success(); router.replace(`/animal/${a.id}`); return true; }
    haptic.error(); setErr(t('scan.unknown', { code: raw.slice(0, 40) })); return false;
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {perm?.granted ? (
        <CameraView
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          barcodeScannerSettings={{ barcodeTypes: ['qr', 'code128', 'ean13'] }}
          onBarcodeScanned={(r) => { if (lock.current) return; lock.current = true; if (!resolve(r.data)) setTimeout(() => { lock.current = false; }, 2000); }}
        />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, gap: 14 }}>
          <Ionicons name="qr-code-outline" size={56} color="#fff" />
          <T v="h3" color="#fff" center>{t('cam.permTitle')}</T>
          <Button title={t('cam.allow')} onPress={requestPerm} full={false} />
        </View>
      )}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 250, height: 250, borderRadius: 28, borderWidth: 3, borderColor: '#10B981' }} />
        <T v="bodyStrong" color="#fff" style={{ marginTop: 18 }}>{t('scan.hint')}</T>
      </View>
      <SafeAreaView edges={['top']} style={{ position: 'absolute', top: 0, left: 16 }}>
        <IconBtn tone="glass" icon="close" onPress={() => router.back()} label={t('common.close')} />
      </SafeAreaView>
      <SafeAreaView edges={['bottom']} style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: 20 }}>
        {!!err && <Notice tone="danger" text={err} style={{ marginBottom: 12 }} />}
        <Button title={t('scan.manual')} icon="keypad-outline" variant="night" onPress={() => setManual(true)} />
      </SafeAreaView>
      <Sheet visible={manual} onClose={() => setManual(false)} title={t('scan.manual')}>
        <Input label={t('animal.tag')} value={tag} onChangeText={setTag} autoCapitalize="characters" placeholder="DZ 19 0001 4521" />
        <Row><Button title={t('common.search')} icon="search" onPress={() => { if (resolve(tag)) setManual(false); }} /></Row>
      </Sheet>
    </View>
  );
}
