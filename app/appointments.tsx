import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Chip, EmptyState, Header, IconBtn, Input, Notice, Pill, Row, Screen, Sheet, T, haptic } from '@/components/ui';
import { AnimalPicker } from '@/components/animal';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser, uid } from '@/store';

export default function Appointments() {
  const params = useLocalSearchParams<{ new?: string; animalId?: string }>();
  const router = useRouter();
  const p = useTheme();
  const { t, fmt, locale } = useI18n();
  const me = useCurrentUser();
  const all = useApp((s) => s.appointments);
  const animals = useApp((s) => s.animals);
  const farms = useApp((s) => s.farms);
  const users = useApp((s) => s.users);
  const upsert = useApp((s) => s.upsertAppointment);
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d; });
  const [day, setDay] = useState(() => new Date().toDateString());
  const [open, setOpen] = useState(params.new === '1');
  const [f, setF] = useState({ animalId: params.animalId || '', date: new Date(Date.now() + 864e5).toISOString().slice(0, 10), time: '10:00', reason: '' });
  const [err, setErr] = useState<string>();

  const mine = all.filter((a) => (me?.role === 'vet' ? a.vetId === me.id : me?.farmIds.includes(a.farmId)));
  const days = useMemo(() => {
    const start = new Date(month);
    const offset = (start.getDay() + 6) % 7; // Monday first
    start.setDate(start.getDate() - offset);
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  }, [month]);
  const ofDay = (d: Date) => mine.filter((a) => new Date(a.date).toDateString() === d.toDateString() && a.status !== 'cancelled');
  const selected = mine.filter((a) => new Date(a.date).toDateString() === day).sort((a, b) => +new Date(a.date) - +new Date(b.date));
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'narrow' }));

  const save = () => {
    const a = animals.find((x) => x.id === f.animalId);
    if (!a) return setErr(t('appt.err.animal'));
    if (f.reason.trim().length < 3) return setErr(t('form.required'));
    const dt = new Date(`${f.date}T${f.time}:00`);
    if (isNaN(dt.getTime())) return setErr(t('form.dateFormat'));
    const vet = me?.role === 'vet' ? me : users.find((u) => u.role === 'vet');
    upsert({ id: uid('ap'), animalId: a.id, vetId: vet?.id ?? '', farmId: a.farmId, date: dt.toISOString(), reason: f.reason.trim(), status: 'planned' });
    haptic.success(); setOpen(false); setDay(dt.toDateString()); setMonth(new Date(dt.getFullYear(), dt.getMonth(), 1));
  };

  return (
    <Screen>
      <Header title={t('appt.title')} right={<IconBtn icon="add" tone="primary" onPress={() => { setErr(undefined); setOpen(true); }} label={t('appt.new')} />} />
      <Card>
        <Row style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <IconBtn icon="chevron-back" size={34} onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} label="prev" />
          <T v="title">{month.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</T>
          <IconBtn icon="chevron-forward" size={34} onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} label="next" />
        </Row>
        <Row>{weekdays.map((w, i) => <T key={i} v="caption" center style={{ flex: 1 }}>{w}</T>)}</Row>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
          {days.map((d) => {
            const inMonth = d.getMonth() === month.getMonth();
            const sel = d.toDateString() === day;
            const today = d.toDateString() === new Date().toDateString();
            const n = ofDay(d).length;
            return (
              <Pressable key={d.toISOString()} onPress={() => { haptic.tap(); setDay(d.toDateString()); }} style={{ width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: sel ? p.primary : today ? p.primarySoft : 'transparent' }}>
                  <T v="bodyStrong" style={{ fontSize: 14 }} color={sel ? '#fff' : inMonth ? p.text : p.textFaint}>{d.getDate()}</T>
                </View>
                {n > 0 && <View style={{ position: 'absolute', bottom: 3, flexDirection: 'row', gap: 2 }}>{Array.from({ length: Math.min(n, 3) }).map((_, i) => <View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: p.warning }} />)}</View>}
              </Pressable>
            );
          })}
        </View>
      </Card>
      <T v="h3" style={{ marginTop: 20, marginBottom: 10 }}>{fmt.weekday(day)}</T>
      {selected.length === 0 && <EmptyState icon="calendar-outline" title={t('appt.noneDay')} action={t('appt.new')} onAction={() => { setF({ ...f, date: new Date(day).toLocaleDateString('sv-SE') }); setOpen(true); }} />}
      {selected.map((ap) => {
        const a = animals.find((x) => x.id === ap.animalId);
        const farm = farms.find((x) => x.id === ap.farmId);
        const vet = users.find((u) => u.id === ap.vetId);
        return (
          <Card key={ap.id} style={{ marginBottom: 10 }} pad={14}>
            <Row gap={12}>
              <View style={{ alignItems: 'center', width: 54 }}>
                <T v="h3" color={p.primary}>{fmt.time(ap.date)}</T>
              </View>
              <View style={{ flex: 1 }}>
                <T v="bodyStrong">{ap.reason}</T>
                <T v="caption">{a?.name} · {farm?.name} · {me?.role === 'vet' ? '' : vet?.name}</T>
              </View>
              <Pill small level={ap.status === 'done' ? 'normal' : ap.status === 'cancelled' ? 'critical' : 'watch'} text={t(`appt.${ap.status}`)} />
            </Row>
            {ap.status === 'planned' && (
              <Row gap={8} style={{ marginTop: 12 }}>
                {me?.role === 'vet' && <Button small title={t('appt.startConsult')} icon="medkit-outline" onPress={() => router.push({ pathname: '/vet/consultation-new', params: { animalId: ap.animalId, apptId: ap.id } })} style={{ flex: 1 }} />}
                <Button small variant="outline" title={t('appt.cancel')} onPress={() => upsert({ ...ap, status: 'cancelled' })} style={{ flex: 1 }} />
              </Row>
            )}
          </Card>
        );
      })}

      <Sheet visible={open} onClose={() => setOpen(false)} title={t('appt.new')}>
        <T v="caption" style={{ marginBottom: 6 }}>{t('appt.animal')}</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}><AnimalPicker value={f.animalId} onChange={(x) => setF({ ...f, animalId: x ?? '' })} /></ScrollView>
        <Row gap={10}>
          <View style={{ flex: 1 }}><Input label={t('animal.dateYmd')} value={f.date} onChangeText={(v) => setF({ ...f, date: v })} /></View>
          <View style={{ width: 110 }}><Input label={t('appt.time')} value={f.time} onChangeText={(v) => setF({ ...f, time: v })} placeholder="10:00" /></View>
        </Row>
        <Row wrap gap={8} style={{ marginBottom: 12 }}>{['08:00', '10:00', '14:00', '16:00'].map((x) => <Chip key={x} label={x} active={f.time === x} onPress={() => setF({ ...f, time: x })} />)}</Row>
        <Input label={t('consult.reason')} value={f.reason} onChangeText={(v) => setF({ ...f, reason: v })} />
        {!!err && <Notice tone="danger" text={err} style={{ marginBottom: 12 }} />}
        <Button title={t('common.save')} icon="checkmark" onPress={save} />
      </Sheet>
    </Screen>
  );
}
