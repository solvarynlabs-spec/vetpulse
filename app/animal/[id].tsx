import { PDF_FOOTER } from '@/data/team';
import { confirmAsk } from '@/components/Confirm';
import React, { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Alert as RNAlert, Platform, Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@/components/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import { Button, Card, Chip, EmptyState, Field, IconBtn, Input, LevelPill, Notice, Pill, Row, Segmented, SectionTitle, Sheet, T, haptic } from '@/components/ui';
import { DeviceBadge, ageLabel, useAnimalStatus } from '@/components/animal';
import { Footer } from '@/components/Footer';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, uid } from '@/store';
import { photoSource } from '@/data/photos';
import { useRights } from '@/services/billing';
import { exportPdf, html, reportShell } from '@/services/pdf';
import { animalText } from '@/services/send';
import { SendSheet, type SendContent } from '@/components/SendSheet';
import type { Animal } from '@/types';

type Tab = 'profile' | 'health' | 'repro' | 'device';
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s).getTime());

export default function AnimalDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { t, fmt, isRTL, wil } = useI18n();
  const animal = useApp((s) => s.animals.find((a) => a.id === id));
  const farm = useApp((s) => s.farms.find((f) => f.id === animal?.farmId));
  const consultations = useApp(useShallow((s) => s.consultations.filter((c) => c.animalId === id)));
  const users = useApp((s) => s.users);
  const upsert = useApp((s) => s.upsertAnimal);
  const archive = useApp((s) => s.archiveAnimal);
  const [tab, setTab] = useState<Tab>('profile');
  const [sheet, setSheet] = useState<null | 'vacc' | 'treat' | 'event' | 'allergy' | 'repro' | 'qr'>(null);
  if (!animal) return <EmptyState title={t('animal.notFound')} action={t('common.back')} onAction={() => router.back()} />;
  return <Detail {...{ animal, farm, consultations, users, upsert, archive, tab, setTab, sheet, setSheet, router, p, insets, t, fmt, isRTL, wil }} />;
}

function Detail({ animal: a, farm, consultations, users, upsert, archive, tab, setTab, sheet, setSheet, router, p, insets, t, fmt, isRTL, wil }: any) {
  const { full, max } = useRights();
  const { latest, level, device, th } = useAnimalStatus(a);
  const [form, setForm] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string>();
  const [sending, setSending] = useState<SendContent | null>(null);
  const f = (k: string) => (v: string) => setForm({ ...form, [k]: v });
  const open = (s: typeof sheet) => { setForm({}); setErr(undefined); setSheet(s); };

  const save = (patch: Partial<Animal>) => { upsert({ ...a, ...patch }); haptic.success(); setSheet(null); };

  const submitSheet = () => {
    const today = new Date().toISOString().slice(0, 10);
    if (sheet === 'vacc') {
      if (!form.name) return setErr(t('form.required'));
      const date = form.date || today;
      if (!isDate(date) || (form.next && !isDate(form.next))) return setErr(t('form.dateFormat'));
      save({ vaccinations: [{ id: uid('v'), name: form.name, date: new Date(date).toISOString(), nextDue: form.next ? new Date(form.next).toISOString() : undefined, vet: form.vet }, ...a.vaccinations] });
    } else if (sheet === 'treat') {
      if (!form.drug || !form.dose || !form.reason) return setErr(t('form.required'));
      save({ treatments: [{ id: uid('t'), drug: form.drug, dose: form.dose, reason: form.reason, start: new Date().toISOString(), withdrawalDays: form.withdrawal ? parseInt(form.withdrawal, 10) : undefined, status: 'active' }, ...a.treatments] });
    } else if (sheet === 'event') {
      if (!form.title) return setErr(t('form.required'));
      const date = form.date || today;
      if (!isDate(date)) return setErr(t('form.dateFormat'));
      save({ history: [{ id: uid('h'), date: new Date(date).toISOString(), title: form.title, notes: form.notes }, ...a.history] });
    } else if (sheet === 'allergy') {
      if (!form.allergy) return setErr(t('form.required'));
      save({ allergies: [...a.allergies, form.allergy] });
    } else if (sheet === 'repro') {
      for (const k of ['lastHeat', 'inseminationDate', 'expectedBirth']) if (form[k] && !isDate(form[k])) return setErr(t('form.dateFormat'));
      save({ reproduction: { ...a.reproduction, status: (form.status as any) || a.reproduction.status, lastHeat: form.lastHeat ? new Date(form.lastHeat).toISOString() : a.reproduction.lastHeat, inseminationDate: form.inseminationDate ? new Date(form.inseminationDate).toISOString() : a.reproduction.inseminationDate, expectedBirth: form.expectedBirth ? new Date(form.expectedBirth).toISOString() : a.reproduction.expectedBirth, births: form.births ? parseInt(form.births, 10) : a.reproduction.births } });
    }
  };

  const toggleArchive = async () => {
    if (a.archived && full('animals')) {
      if (await confirmAsk({ title: t('lock.full'), message: t('lock.animals', { n: max.animals }), confirmLabel: t('lock.see') })) router.push('/profile/subscription');
      return;
    }
    if (await confirmAsk({ title: t(a.archived ? 'animal.unarchive' : 'animal.archive'), message: t(a.archived ? 'animal.unarchiveQ' : 'animal.archiveQ') })) { archive(a.id, !a.archived); haptic.warn(); }
  };

  const pdf = () => {
    const body = `
      <h2>${t('animal.identity')}</h2>${html.table([t('animal.field'), t('animal.value')], [[t('animal.tag'), a.tag], [t('animal.species'), t(`species.${a.species}`)], [t('animal.breed'), a.breed], [t('animal.sex'), t(`sex.${a.sex}`)], [t('animal.birth'), fmt.date(a.birthDate)], [t('animal.weight'), `${a.weightKg} kg`], [t('animal.farm'), `${farm?.name ?? ''} (${farm?.wilaya ?? ''})`]])}
      <h2>${t('animal.currentState')}</h2>${latest ? html.table([t('param.temp'), t('param.hr'), t('param.activity'), t('animal.date')], [[`${latest.temp.toFixed(1)} °C`, `${latest.hr} ${t('unit.bpm')}`, `${latest.activity}/100`, fmt.dateTime(latest.t)]]) : '<p>—</p>'}
      <h2>${t('animal.vaccinations')}</h2>${html.table([t('animal.vaccine'), t('animal.date'), t('animal.nextDue')], a.vaccinations.map((v: any) => [v.name, fmt.date(v.date), v.nextDue ? fmt.date(v.nextDue) : '—']))}
      <h2>${t('animal.treatments')}</h2>${html.table([t('animal.drug'), t('animal.dose'), t('animal.reason'), t('animal.withdrawal')], a.treatments.map((x: any) => [x.drug, x.dose, x.reason, x.withdrawalDays ? `${x.withdrawalDays} j` : '—']))}
      <h2>${t('animal.allergies')}</h2><p>${html.esc(a.allergies.join(', ') || '—')}</p>
      <h2>${t('animal.history')}</h2>${html.table([t('animal.date'), t('animal.event'), t('animal.notes')], a.history.map((h: any) => [fmt.date(h.date), h.title, h.notes ?? '']))}
      <h2>${t('animal.consultations')}</h2>${html.table([t('animal.date'), t('consult.reason'), t('consult.diagnosis')], consultations.map((c: any) => [fmt.date(c.date), c.reason, c.diagnosis ?? '']))}`;
    exportPdf(reportShell(`${t('animal.record')} — ${a.name}`, body, { rtl: isRTL, footer: PDF_FOOTER, subtitle: a.tag }), `${a.name}.pdf`);
  };

  const send = () => setSending({ title: `${t('animal.record')} — ${a.name}`, text: animalText(a, latest, th, farm, ageLabel(a.birthDate, t), t, fmt, wil), image: a.photo, animalId: a.id, farmId: a.farmId, onPdf: pdf });

  const qrValue = `VETPULSE:${a.id}:${a.tag}`;

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 60 }}>
        <View style={{ height: 320 + insets.top }}>
          <Image source={photoSource(a.photo)} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" transition={300} />
          <LinearGradient colors={['rgba(15,23,42,0.5)', 'transparent', 'rgba(15,23,42,0.9)']} locations={[0, 0.35, 1]} style={{ position: 'absolute', inset: 0 } as any} />
          <Row style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, justifyContent: 'space-between' }}>
            <IconBtn tone="glass" icon="chevron-back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/animals'))} label={t('common.back')} />
            <Row gap={8}>
              <IconBtn tone="glass" icon="qr-code-outline" onPress={() => open('qr')} label="QR" />
              <IconBtn tone="glass" icon="document-text-outline" onPress={pdf} label="PDF" />
              <IconBtn tone="glass" icon="create-outline" onPress={() => router.push({ pathname: '/animal/edit', params: { id: a.id } })} label={t('common.edit')} />
            </Row>
          </Row>
          <View style={{ position: 'absolute', left: 20, right: 20, bottom: 18, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
            <Row gap={8} style={{ marginBottom: 8 }}>
              <LevelPill level={level} />
              {a.archived && <Pill small icon="archive" text={t('animal.archived')} />}
            </Row>
            <T v="display" color="#fff">{a.name}</T>
            <T v="body" color="rgba(255,255,255,0.8)">{a.tag} · {t(`species.${a.species}`)} {a.breed}</T>
          </View>
        </View>

        <View style={{ paddingHorizontal: 18, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
          <SendSheet content={sending} onClose={() => setSending(null)} />
          {/* live strip */}
          <Card style={{ marginTop: -2, marginBottom: 14 }} pad={14} onPress={() => router.push({ pathname: '/(tabs)/monitoring', params: { id: a.id } })}>
            <Row style={{ justifyContent: 'space-between' }}>
              {[
                { i: 'heart' as const, c: '#EF4444', v: latest ? `${latest.hr}` : '—', u: 'bpm' },
                { i: 'thermometer' as const, c: '#F59E0B', v: latest ? latest.temp.toFixed(1) : '—', u: '°C' },
                { i: 'walk' as const, c: '#10B981', v: latest && !latest.station ? `${latest.activity}` : '—', u: '/100' },
                { i: 'scale-outline' as const, c: '#6366F1', v: `${a.weightKg}`, u: 'kg' },
              ].map((x) => (
                <View key={x.i} style={{ alignItems: 'center', flex: 1 }}>
                  <Ionicons name={x.i} size={18} color={x.c} />
                  <T v="h3" style={{ marginTop: 4 }}>{x.v}</T>
                  <T v="caption">{x.u}</T>
                </View>
              ))}
            </Row>
            <Row style={{ marginTop: 10, justifyContent: 'space-between' }}>
              <DeviceBadge device={device} />
              {latest ? <Pill small text={t('common.real')} level="normal" /> : null}
              <T v="caption" color={p.primary}>{t('animal.openMonitoring')} ›</T>
            </Row>
          </Card>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginBottom: 14 }}>
            <Chip icon="send" label={t('send.title')} onPress={send} />
            <Chip icon="sparkles-outline" label={t('animal.aiAnalysis')} onPress={() => router.push({ pathname: '/(tabs)/ai', params: { id: a.id } })} />
            <Chip icon="navigate-outline" label={t('animal.locate')} onPress={() => router.push({ pathname: '/map', params: { focus: a.id } })} />
            <Chip icon="chatbubble-ellipses-outline" label={t('quick.assistant')} onPress={() => router.push({ pathname: '/assistant', params: { id: a.id } })} />
            <Chip icon="camera-outline" label={t('quick.camera')} onPress={() => router.push({ pathname: '/camera', params: { id: a.id } })} />
            <Chip icon="options-outline" label={t('animal.thresholds')} onPress={() => router.push({ pathname: '/thresholds', params: { id: a.id } })} />
          </ScrollView>

          <Segmented<Tab> value={tab} onChange={setTab} options={[{ key: 'profile', label: t('animal.tabProfile') }, { key: 'health', label: t('animal.tabHealth') }, { key: 'repro', label: t('animal.tabRepro') }, { key: 'device', label: t('animal.tabDevice') }]} />

          {tab === 'profile' && (
            <Card style={{ marginTop: 14 }}>
              <Field label={t('animal.tag')} value={a.tag} />
              <Field label={t('animal.species')} value={t(`species.${a.species}`)} />
              <Field label={t('animal.breed')} value={a.breed} />
              <Field label={t('animal.sex')} value={t(`sex.${a.sex}`)} />
              <Field label={t('animal.age')} value={`${ageLabel(a.birthDate, t)} · ${fmt.date(a.birthDate)}`} />
              <Field label={t('animal.weight')} value={`${a.weightKg} kg`} />
              <Field label={t('animal.farm')} value={farm ? `${farm.name} — ${wil(farm.wilaya)}` : '—'} />
              <Field label={t('animal.group')} value={a.group ?? '—'} />
              <Field label={t('animal.location')} value={latest ? `${latest.lat.toFixed(5)}, ${latest.lng.toFixed(5)}` : '—'} />
              <Row gap={10} style={{ marginTop: 16 }}>
                <Button small variant="outline" icon={a.archived ? 'arrow-undo-outline' : 'archive-outline'} title={t(a.archived ? 'animal.unarchive' : 'animal.archive')} onPress={toggleArchive} style={{ flex: 1 }} />
                <Button small variant="secondary" icon="create-outline" title={t('common.edit')} onPress={() => router.push({ pathname: '/animal/edit', params: { id: a.id } })} style={{ flex: 1 }} />
              </Row>
            </Card>
          )}

          {tab === 'health' && (
            <View>
              <SectionTitle title={t('animal.allergies')} action={t('common.add')} onAction={() => open('allergy')} />
              <Card>
                {a.allergies.length === 0 ? <T v="small">{t('animal.noAllergy')}</T> : <Row wrap gap={8}>{a.allergies.map((x: string) => <Pill key={x} icon="warning-outline" level="critical" text={x} />)}</Row>}
              </Card>
              <SectionTitle title={t('animal.vaccinations')} action={t('common.add')} onAction={() => open('vacc')} />
              <Card pad={0}>
                {a.vaccinations.length === 0 && <T v="small" style={{ padding: 16 }}>{t('animal.noVacc')}</T>}
                {a.vaccinations.map((v: any, i: number) => {
                  const due = v.nextDue && new Date(v.nextDue).getTime() - Date.now() < 30 * 864e5;
                  return (
                    <Row key={v.id} gap={12} style={{ padding: 12, borderBottomWidth: i < a.vaccinations.length - 1 ? 1 : 0, borderColor: p.border }}>
                      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: p.infoSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="shield-checkmark" size={18} color={p.info} /></View>
                      <View style={{ flex: 1 }}>
                        <T v="bodyStrong">{v.name}</T>
                        <T v="caption">{fmt.date(v.date)}{v.vet ? ` · ${v.vet}` : ''}</T>
                      </View>
                      {v.nextDue && <Pill small level={due ? 'watch' : 'normal'} text={`${t('animal.next')} ${fmt.dateShort(v.nextDue)}`} />}
                    </Row>
                  );
                })}
              </Card>
              <SectionTitle title={t('animal.treatments')} action={t('common.add')} onAction={() => open('treat')} />
              <Card pad={0}>
                {a.treatments.length === 0 && <T v="small" style={{ padding: 16 }}>{t('animal.noTreat')}</T>}
                {a.treatments.map((x: any, i: number) => (
                  <Row key={x.id} gap={12} style={{ padding: 12, borderBottomWidth: i < a.treatments.length - 1 ? 1 : 0, borderColor: p.border }}>
                    <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: p.dangerSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="medkit" size={18} color={p.danger} /></View>
                    <View style={{ flex: 1 }}>
                      <T v="bodyStrong">{x.drug}</T>
                      <T v="caption">{x.dose} · {x.reason}{x.withdrawalDays ? ` · ${t('animal.withdrawal')} ${x.withdrawalDays} j` : ''}</T>
                    </View>
                    <Pressable onPress={() => upsert({ ...a, treatments: a.treatments.map((y: any) => (y.id === x.id ? { ...y, status: y.status === 'active' ? 'done' : 'active', end: new Date().toISOString() } : y)) })}>
                      <Pill small level={x.status === 'active' ? 'watch' : 'normal'} text={t(`treat.${x.status}`)} />
                    </Pressable>
                  </Row>
                ))}
              </Card>
              <SectionTitle title={t('animal.history')} action={t('common.add')} onAction={() => open('event')} />
              <Card>
                {a.history.length === 0 && consultations.length === 0 && <T v="small">{t('animal.noHistory')}</T>}
                {[...a.history.map((h: any) => ({ ...h, kind: 'event' })), ...consultations.map((c: any) => ({ id: c.id, date: c.date, title: c.diagnosis ?? c.reason, notes: c.prescriptions.map((x: any) => `${x.drug} ${x.dose}`).join(', '), vet: users.find((u: any) => u.id === c.vetId)?.name, kind: 'consult' }))]
                  .sort((x, y) => +new Date(y.date) - +new Date(x.date))
                  .map((h: any) => (
                    <Row key={h.id} gap={12} center={false} style={{ paddingVertical: 8 }}>
                      <View style={{ alignItems: 'center' }}>
                        <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: h.kind === 'consult' ? p.info : p.primary, marginTop: 4 }} />
                        <View style={{ width: 2, flex: 1, backgroundColor: p.border, marginTop: 2 }} />
                      </View>
                      <View style={{ flex: 1, paddingBottom: 6 }}>
                        <T v="caption">{fmt.date(h.date)}{h.vet ? ` · ${h.vet}` : ''}</T>
                        <T v="bodyStrong">{h.title}</T>
                        {!!h.notes && <T v="small">{h.notes}</T>}
                      </View>
                    </Row>
                  ))}
              </Card>
            </View>
          )}

          {tab === 'repro' && (
            <Card style={{ marginTop: 14 }}>
              <Field label={t('repro.status')} value={<Pill text={t(`repro.${a.reproduction.status}`)} level={a.reproduction.status === 'pregnant' ? 'normal' : undefined} />} />
              <Field label={t('repro.lastHeat')} value={a.reproduction.lastHeat ? fmt.date(a.reproduction.lastHeat) : '—'} />
              <Field label={t('repro.insemination')} value={a.reproduction.inseminationDate ? fmt.date(a.reproduction.inseminationDate) : '—'} />
              <Field label={t('repro.expected')} value={a.reproduction.expectedBirth ? fmt.date(a.reproduction.expectedBirth) : '—'} />
              <Field label={t('repro.births')} value={String(a.reproduction.births ?? 0)} />
              <Button small variant="secondary" icon="create-outline" title={t('common.edit')} onPress={() => open('repro')} style={{ marginTop: 14 }} />
            </Card>
          )}

          {tab === 'device' && (
            <Card style={{ marginTop: 14 }}>
              {device ? (
                <>
                  <Row gap={12} style={{ marginBottom: 10 }}>
                    <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: p.infoSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="hardware-chip" size={22} color={p.info} /></View>
                    <View style={{ flex: 1 }}>
                      <T v="title">{device.name}</T>
                      <T v="caption">{`ESP32-C3 · ${device.cloud ?? device.ip ?? ''}`}</T>
                    </View>
                    <DeviceBadge device={device} />
                  </Row>
                  <Field label={t('dev.battery')} value={`${device.battery} %${device.charging ? ' ⚡' : ''}`} />
                  <Field label={t('dev.lastSync')} value={device.lastSync ? fmt.ago(device.lastSync) : '—'} />
                  <Field label={t('dev.rate')} value={`${device.sampleRateHz} Hz`} />
                  <Button small icon="settings-outline" title={t('dev.manage')} onPress={() => router.push(`/devices/${device.id}`)} style={{ marginTop: 14 }} />
                </>
              ) : (
                <EmptyState icon="cloud-offline-outline" title={t('animal.noDevice')} text={t('animal.noDeviceSub')} action={t('dev.pair')} onAction={() => router.push({ pathname: '/devices', params: { pairFor: a.id } })} />
              )}
            </Card>
          )}
          <Footer />
        </View>
      </ScrollView>

      <Sheet visible={!!sheet} onClose={() => setSheet(null)} title={sheet ? t(`sheet.${sheet}`) : ''}>
        {sheet === 'qr' && (
          <View style={{ alignItems: 'center', gap: 12, paddingBottom: 10 }}>
            <View style={{ padding: 16, backgroundColor: '#fff', borderRadius: 18 }}><QRCode value={qrValue} size={200} color="#0F172A" /></View>
            <T v="title">{a.name}</T>
            <T v="caption">{a.tag}</T>
            <Notice text={t('animal.qrHint')} />
          </View>
        )}
        {sheet === 'vacc' && (<>
          <Input label={t('animal.vaccine')} value={form.name ?? ''} onChangeText={f('name')} placeholder="Fièvre aphteuse" />
          <Row gap={10}><View style={{ flex: 1 }}><Input label={t('animal.dateYmd')} value={form.date ?? ''} onChangeText={f('date')} placeholder={new Date().toISOString().slice(0, 10)} /></View><View style={{ flex: 1 }}><Input label={t('animal.nextDueYmd')} value={form.next ?? ''} onChangeText={f('next')} placeholder="2027-05-01" /></View></Row>
          <Input label={t('animal.vet')} value={form.vet ?? ''} onChangeText={f('vet')} />
        </>)}
        {sheet === 'treat' && (<>
          <Input label={t('animal.drug')} value={form.drug ?? ''} onChangeText={f('drug')} placeholder="Oxytétracycline LA" />
          <Input label={t('animal.dose')} value={form.dose ?? ''} onChangeText={f('dose')} placeholder="20 mg/kg IM" />
          <Input label={t('animal.reason')} value={form.reason ?? ''} onChangeText={f('reason')} />
          <Input label={t('animal.withdrawalDays')} value={form.withdrawal ?? ''} onChangeText={f('withdrawal')} keyboardType="number-pad" />
          <Notice tone="warning" text={t('animal.treatWarn')} style={{ marginBottom: 12 }} />
        </>)}
        {sheet === 'event' && (<>
          <Input label={t('animal.event')} value={form.title ?? ''} onChangeText={f('title')} />
          <Input label={t('animal.dateYmd')} value={form.date ?? ''} onChangeText={f('date')} placeholder={new Date().toISOString().slice(0, 10)} />
          <Input label={t('animal.notes')} value={form.notes ?? ''} onChangeText={f('notes')} multiline />
        </>)}
        {sheet === 'allergy' && <Input label={t('animal.allergy')} value={form.allergy ?? ''} onChangeText={f('allergy')} placeholder="Pénicilline" />}
        {sheet === 'repro' && (<>
          <T v="caption" style={{ marginBottom: 6 }}>{t('repro.status')}</T>
          <Row wrap gap={8} style={{ marginBottom: 14 }}>
            {(['open', 'inseminated', 'pregnant', 'lactating', 'dry', 'n/a'] as const).map((s) => <Chip key={s} label={t(`repro.${s}`)} active={(form.status || a.reproduction.status) === s} onPress={() => setForm({ ...form, status: s })} />)}
          </Row>
          <Input label={t('repro.lastHeat') + ' (AAAA-MM-JJ)'} value={form.lastHeat ?? ''} onChangeText={f('lastHeat')} />
          <Input label={t('repro.insemination') + ' (AAAA-MM-JJ)'} value={form.inseminationDate ?? ''} onChangeText={f('inseminationDate')} />
          <Input label={t('repro.expected') + ' (AAAA-MM-JJ)'} value={form.expectedBirth ?? ''} onChangeText={f('expectedBirth')} />
          <Input label={t('repro.births')} value={form.births ?? ''} onChangeText={f('births')} keyboardType="number-pad" />
        </>)}
        {!!err && <Notice tone="danger" text={err} style={{ marginBottom: 12 }} />}
        {sheet && sheet !== 'qr' && <Button title={t('common.save')} icon="checkmark" onPress={submitSheet} />}
      </Sheet>
    </View>
  );
}
