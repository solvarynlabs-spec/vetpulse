import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Button, Card, Chip, EmptyState, Header, IconBtn, Pill, Row, Screen, T } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useApp } from '@/store';
import { photoSource } from '@/data/photos';
import { consultationPdf } from '@/services/consultPdf';
import type { Consultation } from '@/types';

export default function Consultations() {
  const router = useRouter();
  const { t, fmt, isRTL } = useI18n();
  const list = useApp((s) => s.consultations).slice().sort((a, b) => +new Date(b.date) - +new Date(a.date));
  const animals = useApp((s) => s.animals);
  const [status, setStatus] = useState<'all' | Consultation['status']>('all');
  const shown = list.filter((c) => status === 'all' || c.status === status);
  return (
    <Screen>
      <Header title={t('vet.consultations')} right={<IconBtn icon="add" tone="primary" onPress={() => router.push('/vet/consultation-new')} label={t('consult.new')} />} />
      <Row gap={8} style={{ marginBottom: 12 }}>
        {(['all', 'done', 'scheduled'] as const).map((s) => <Chip key={s} label={s === 'all' ? t('common.all') : t(`consult.${s}`)} active={status === s} onPress={() => setStatus(s)} />)}
      </Row>
      {shown.length === 0 && <EmptyState icon="clipboard-outline" title={t('consult.empty')} action={t('consult.new')} onAction={() => router.push('/vet/consultation-new')} />}
      {shown.map((c) => {
        const a = animals.find((x) => x.id === c.animalId);
        return (
          <Card key={c.id} style={{ marginBottom: 10 }} pad={14}>
            <Row gap={12}>
              {a && <Image source={photoSource(a.photo)} style={{ width: 46, height: 46, borderRadius: 12 }} contentFit="cover" />}
              <View style={{ flex: 1 }}>
                <T v="bodyStrong">{c.diagnosis ?? c.reason}</T>
                <T v="caption">{a?.name} · {fmt.date(c.date)}{c.remote ? ` · ${t('consult.remote')}` : ''}</T>
              </View>
              <Pill small level={c.status === 'done' ? 'normal' : 'watch'} text={t(`consult.${c.status}`)} />
            </Row>
            {c.prescriptions.length > 0 && <T v="small" style={{ marginTop: 8 }}>💊 {c.prescriptions.map((x) => `${x.drug} (${x.dose})`).join(' · ')}</T>}
            <Row gap={8} style={{ marginTop: 10 }}>
              <Button small variant="outline" icon="document-text-outline" title="PDF" onPress={() => consultationPdf(c, t, fmt.date, isRTL)} style={{ flex: 1 }} />
              <Button small variant="secondary" icon="paw-outline" title={t('consult.record')} onPress={() => router.push(`/animal/${c.animalId}`)} style={{ flex: 1 }} />
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}
