import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@/components/icons';
import { Button, Card, EmptyState, Header, Notice, Pill, Row, Screen, Sheet, T, haptic } from '@/components/ui';
import { AnimalPicker } from '@/components/animal';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { attachScale, isOnline, listScales, POLL_MS, type Scale } from '@/services/scales';

export default function Scales() {
  const p = useTheme();
  const router = useRouter();
  const { t, fmt } = useI18n();
  const [list, setList] = useState<Scale[] | null>(null);
  const [err, setErr] = useState(false);
  const [edit, setEdit] = useState<Scale | null>(null);
  const [animal, setAnimal] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState(false);
  const [, tick] = useState(0);

  const load = useCallback(() => listScales().then((x) => { setList(x); setErr(false); }).catch(() => setErr(true)), []);
  useEffect(() => {
    load();
    const id = setInterval(() => { load(); tick((n) => n + 1); }, POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  const save = async () => {
    if (!edit) return;
    setSaving(true); setSaveErr(false);
    try { await attachScale(edit.id, animal ?? null); haptic.success(); setEdit(null); load(); } catch { setSaveErr(true); } finally { setSaving(false); }
  };

  return (
    <Screen>
      <Header title={t('scale.title')} subtitle={t('scale.sub')} />
      {err && (
        <Card style={{ marginBottom: 12 }}>
          <Notice tone="danger" icon="cloud-offline-outline" text={t('scale.err.load')} />
          <Button small title={t('scale.retry')} icon="refresh" onPress={load} style={{ marginTop: 10 }} />
        </Card>
      )}
      {list === null && !err && <Card><T v="small">{t('common.loading')}</T></Card>}
      {list?.length === 0 && <EmptyState icon="scale-outline" title={t('scale.none')} text={t('scale.noneText')} />}

      {list?.map((s) => {
        const online = isOnline(s);
        return (
          <Card key={s.id} pad={14} style={{ marginBottom: 10 }} onPress={() => router.push(`/scales/${s.id}`)} accessibilityLabel={s.name}>
            <Row gap={12}>
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: p.info + '1A', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="water" size={22} color={p.info} />
              </View>
              <View style={{ flex: 1 }}>
                <T v="bodyStrong">{s.name}</T>
                <T v="caption">{s.animalName ? t('scale.forAnimal', { a: s.animalName }) : t('scale.noAnimal')}</T>
              </View>
              {s.simulated && <Pill text={t('scale.simulated')} color="#7C3AED" bg="#7C3AED18" small />}
              <Pill icon={online ? 'radio-button-on' : 'cloud-offline-outline'} text={online ? t('scale.online') : s.lastSeen ? t('scale.offline') : t('scale.never')} level={online ? 'normal' : 'watch'} small />
            </Row>
            <Row style={{ marginTop: 12, justifyContent: 'space-between' }}>
              <View>
                <T v="label" upper>{t('scale.lastWeight')}</T>
                <T v="h3">{s.lastGrams != null ? `${Math.round(s.lastGrams)} g` : '—'}</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T v="label" upper>{t('scale.received')}</T>
                <T v="small">{s.lastSeen ? `${fmt.time(s.lastSeen)} · ${fmt.ago(s.lastSeen)}` : '—'}</T>
              </View>
            </Row>
            {!online && s.lastSeen && <Notice tone="warning" icon="time-outline" text={t('scale.offlineText', { m: Math.round(s.offlineAfterSec / 60) })} style={{ marginTop: 10 }} />}
            <Button small variant="secondary" icon="link" title={s.animalId ? t('scale.change') : t('scale.attach')} onPress={() => { setEdit(s); setAnimal(s.animalId ?? undefined); setSaveErr(false); }} style={{ marginTop: 10 }} />
          </Card>
        );
      })}

      <Notice icon="key-outline" text={t('scale.howAdd')} style={{ marginTop: 6 }} />

      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit ? t('scale.attachTitle', { s: edit.name }) : ''}>
        <AnimalPicker value={animal} onChange={setAnimal} allowNone />
        {saveErr && <Notice tone="danger" text={t('scale.err.attach')} style={{ marginTop: 12 }} />}
        <Button title={t('common.save')} icon="checkmark" loading={saving} onPress={save} style={{ marginTop: 16 }} />
      </Sheet>
    </Screen>
  );
}
