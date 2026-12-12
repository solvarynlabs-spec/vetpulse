import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@/components/icons';
import { Button, Card, Header, IconBtn, Input, Notice, Pill, Row, Screen, SectionTitle, T, Toggle, haptic } from '@/components/ui';
import { AnimalPicker } from '@/components/animal';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { thresholdsFor, useApp, useCurrentUser, useLive, uid } from '@/store';
import { consultationPdf } from '@/services/consultPdf';
import type { Consultation, Prescription } from '@/types';

const empty: Prescription = { drug: '', dose: '', frequency: '', durationDays: 3 };

export default function NewConsultation() {
  const params = useLocalSearchParams<{ animalId?: string; apptId?: string }>();
  const router = useRouter();
  const p = useTheme();
  const { t, fmt, isRTL } = useI18n();
  const me = useCurrentUser();
  const [animalId, setAnimalId] = useState<string | undefined>(params.animalId || undefined);
  const animal = useApp((s) => s.animals.find((a) => a.id === animalId));
  const appt = useApp((s) => s.appointments.find((a) => a.id === params.apptId));
  const thMap = useApp((s) => s.thresholds);
  const latest = useLive((s) => (animalId ? s.latest[animalId] : undefined));
  const [reason, setReason] = useState(appt?.reason ?? '');
  const [diagnosis, setDiagnosis] = useState('');
  const [notes, setNotes] = useState('');
  const [remote, setRemote] = useState(!appt);
  const [rx, setRx] = useState<Prescription[]>([]);
  const [draft, setDraft] = useState<Prescription>(empty);
  const [err, setErr] = useState<string>();
  const [saved, setSaved] = useState<Consultation | null>(null);

  const allergyHit = animal && draft.drug && animal.allergies.some((al) => al.toLowerCase().split(/[\s(]/)[0] && draft.drug.toLowerCase().includes(al.toLowerCase().split(/[\s(]/)[0]));

  const addRx = () => {
    if (!draft.drug.trim() || !draft.dose.trim() || !draft.frequency.trim()) return setErr(t('form.required'));
    setRx([...rx, { ...draft, drug: draft.drug.trim() }]);
    setDraft(empty); setErr(undefined); haptic.tap();
  };

  const save = () => {
    if (!animal || !me) return setErr(t('appt.err.animal'));
    if (reason.trim().length < 3 || diagnosis.trim().length < 3) return setErr(t('consult.err.required'));
    const c: Consultation = { id: uid('c'), animalId: animal.id, vetId: me.id, date: new Date().toISOString(), reason: reason.trim(), diagnosis: diagnosis.trim(), notes: notes.trim() || undefined, prescriptions: rx, status: 'done', remote };
    const s = useApp.getState();
    s.upsertConsultation(c);
    s.upsertAnimal({
      ...animal,
      treatments: [...rx.map((x) => ({ id: uid('t'), drug: x.drug, dose: `${x.dose} · ${x.frequency}`, reason: diagnosis.trim(), start: c.date, end: new Date(Date.now() + x.durationDays * 864e5).toISOString(), withdrawalDays: x.withdrawalDays, status: 'active' as const })), ...animal.treatments],
    });
    if (appt) s.upsertAppointment({ ...appt, status: 'done' });
    s.log(`consult:${animal.name} — ${diagnosis.trim()}`);
    haptic.success();
    setSaved(c);
  };

  if (saved) {
    return (
      <Screen>
        <Header title={t('consult.saved')} />
        <View style={{ alignItems: 'center', marginVertical: 30, gap: 10 }}>
          <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: p.primarySoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="checkmark-done" size={40} color={p.primary} /></View>
          <T v="h2">{t('consult.savedTitle')}</T>
          <T v="small" center>{t('consult.savedSub', { name: animal?.name ?? '' })}</T>
        </View>
        <Button title={t('consult.pdf')} icon="document-text-outline" onPress={() => consultationPdf(saved, t, fmt.date, isRTL)} />
        <Button title={t('consult.record')} variant="secondary" icon="paw-outline" onPress={() => router.replace(`/animal/${saved.animalId}`)} style={{ marginTop: 10 }} />
        <Button title={t('common.done')} variant="ghost" onPress={() => router.back()} style={{ marginTop: 6 }} />
      </Screen>
    );
  }

  const th = animal ? thresholdsFor(animal, thMap) : null;
  return (
    <Screen>
      <Header title={t('consult.new')} subtitle={appt ? `${t('consult.fromAppt')} · ${fmt.dateTime(appt.date)}` : undefined} />
      <T v="caption" style={{ marginBottom: 6 }}>{t('appt.animal')}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}><AnimalPicker value={animalId} onChange={setAnimalId} /></ScrollView>

      {animal && (
        <Card style={{ marginBottom: 14 }} pad={14}>
          <Row style={{ marginBottom: 8 }}><T v="title" style={{ flex: 1 }}>{t('consult.vitals')}</T></Row>
          {latest && th ? (
            <Row style={{ justifyContent: 'space-between' }}>
              <View><T v="caption">{t('param.temp')}</T><T v="h3" color={latest.temp > th.tempMax ? p.danger : p.text}>{latest.temp.toFixed(1)} °C</T></View>
              <View><T v="caption">{t('param.hr')}</T><T v="h3" color={latest.hr > th.hrMax ? p.danger : p.text}>{latest.hr} {t('unit.bpm')}</T></View>
              <View><T v="caption">{t('param.activity')}</T><T v="h3">{latest.station ? '—' : latest.activity}</T></View>
            </Row>
          ) : <T v="small">{t('consult.noVitals')}</T>}
          {animal.allergies.length > 0 && <Notice tone="danger" icon="warning-outline" text={`${t('animal.allergies')} : ${animal.allergies.join(', ')}`} style={{ marginTop: 10 }} />}
          <Button small variant="outline" icon="pulse-outline" title={t('consult.remoteMonitor')} onPress={() => router.push({ pathname: '/(tabs)/monitoring', params: { id: animal.id } })} style={{ marginTop: 10 }} />
        </Card>
      )}

      <Input label={t('consult.reason')} value={reason} onChangeText={setReason} />
      <Input label={t('consult.diagnosis')} value={diagnosis} onChangeText={setDiagnosis} multiline />
      <Input label={t('consult.notes')} value={notes} onChangeText={setNotes} multiline />
      <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <T v="bodyStrong">{t('consult.remote')}</T>
        <Toggle value={remote} onChange={setRemote} />
      </Row>

      <SectionTitle title={t('consult.prescription')} />
      {rx.map((x, i) => (
        <Card key={i} pad={12} style={{ marginBottom: 8 }}>
          <Row gap={10}>
            <Ionicons name="medical" size={18} color={p.primary} />
            <View style={{ flex: 1 }}>
              <T v="bodyStrong">{x.drug}</T>
              <T v="caption">{x.dose} · {x.frequency} · {x.durationDays} j{x.withdrawalDays ? ` · ${t('animal.withdrawal')} ${x.withdrawalDays} j` : ''}</T>
            </View>
            <IconBtn icon="trash-outline" size={34} onPress={() => setRx(rx.filter((_, j) => j !== i))} label={t('common.delete')} />
          </Row>
        </Card>
      ))}
      <Card>
        <Input label={t('animal.drug')} value={draft.drug} onChangeText={(v) => setDraft({ ...draft, drug: v })} placeholder="Oxytétracycline LA 20 %" />
        {allergyHit && <Notice tone="danger" icon="warning" text={t('consult.allergyWarn')} style={{ marginTop: -6, marginBottom: 12 }} />}
        <Row gap={10}>
          <View style={{ flex: 1 }}><Input label={t('animal.dose')} value={draft.dose} onChangeText={(v) => setDraft({ ...draft, dose: v })} placeholder="20 mg/kg IM" /></View>
          <View style={{ flex: 1 }}><Input label={t('consult.frequency')} value={draft.frequency} onChangeText={(v) => setDraft({ ...draft, frequency: v })} placeholder="1×/48 h" /></View>
        </Row>
        <Row gap={10}>
          <View style={{ flex: 1 }}><Input label={t('consult.durationDays')} value={String(draft.durationDays)} onChangeText={(v) => setDraft({ ...draft, durationDays: parseInt(v, 10) || 0 })} keyboardType="number-pad" /></View>
          <View style={{ flex: 1 }}><Input label={t('animal.withdrawalDays')} value={draft.withdrawalDays ? String(draft.withdrawalDays) : ''} onChangeText={(v) => setDraft({ ...draft, withdrawalDays: parseInt(v, 10) || undefined })} keyboardType="number-pad" /></View>
        </Row>
        <Button small variant="secondary" icon="add" title={t('consult.addRx')} onPress={addRx} />
      </Card>
      {!!err && <Notice tone="danger" text={err} style={{ marginTop: 12 }} />}
      <Pill small text={t('consult.byVet', { name: me?.name ?? '' })} />
      <Button title={t('consult.save')} icon="checkmark-done" onPress={save} style={{ marginTop: 14 }} />
    </Screen>
  );
}
