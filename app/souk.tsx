import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Ionicons } from '@/components/icons';
import { Button, Card, Chip, Header, Input, Notice, Row, Screen, SectionTitle, Sheet, T, haptic } from '@/components/ui';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { group, money, tx } from '@/i18n/money';
import { uid, useApp, useCurrentUser } from '@/store';
import { WILAYAS } from '@/data/wilayas';
import { api } from '@/services/api';
import type { SoukPrice, Species } from '@/types';

const CATS: Record<Species, SoukPrice['category'][]> = {
  sheep: ['ram', 'ewe', 'lamb'], cattle: ['cow', 'heifer', 'calf', 'bull'], goat: ['goat', 'kid'], horse: ['horse'], other: [],
};
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export default function Souk() {
  const p = useTheme();
  const { t, wil } = useI18n();
  const me = useCurrentUser();
  const local = useApp((s) => s.souk);
  const farms = useApp((s) => s.farms);
  const addSouk = useApp((s) => s.addSouk);
  const myWilaya = farms.find((f) => me?.farmIds.includes(f.id))?.wilaya ?? me?.wilaya ?? 'Sétif';
  const [species, setSpecies] = useState<Species>('sheep');
  const [wilaya, setWilaya] = useState<string>('all');
  const [server, setServer] = useState<SoukPrice[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<{ category: SoukPrice['category']; price: string; wilaya: string }>({ category: 'ram', price: '', wilaya: myWilaya });

  useEffect(() => { api<SoukPrice[]>('/souk/prices?days=30').then(setServer).catch(() => {}); }, []);

  const all = useMemo(() => {
    const since = Date.now() - 30 * 864e5;
    const merged = [...local, ...server.filter((s) => !local.some((l) => l.id === s.id))];
    return merged.filter((x) => new Date(x.date).getTime() > since);
  }, [local, server]);
  const wilayas = [...new Set(all.map((x) => x.wilaya))].sort();
  const rows = CATS[species].map((c) => {
    const xs = all.filter((x) => x.species === species && x.category === c && (wilaya === 'all' || x.wilaya === wilaya)).map((x) => x.price);
    return { c, n: xs.length, med: xs.length ? median(xs) : 0, min: xs.length ? Math.min(...xs) : 0, max: xs.length ? Math.max(...xs) : 0 };
  });
  const save = () => {
    const price = Number(form.price.replace(/\D/g, ''));
    if (!price) return;
    addSouk({ id: uid('sp'), wilaya: form.wilaya, species, category: form.category, price, date: new Date().toISOString(), by: me?.id });
    haptic.success(); setOpen(false); setForm({ ...form, price: '' });
  };

  return (
    <Screen>
      <Header title={t('souk.title')} subtitle={t('souk.sub')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {(['sheep', 'cattle', 'goat', 'horse'] as Species[]).map((s) => <Chip key={s} label={t(`species.${s}`)} active={species === s} onPress={() => { setSpecies(s); setForm({ ...form, category: CATS[s][0] }); }} />)}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginTop: 8 }}>
        <Chip icon="location-outline" label={t('souk.allWilayas')} active={wilaya === 'all'} onPress={() => setWilaya('all')} />
        {wilayas.map((w) => <Chip key={w} label={wil(w)} active={wilaya === w} onPress={() => setWilaya(w)} />)}
      </ScrollView>

      <SectionTitle title={t('souk.prices30')} />
      {rows.map((r) => (
        <Card key={r.c} style={{ marginBottom: 10 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <T v="bodyStrong">{t(`souk.cat.${r.c}`)}</T>
              <T v="caption">{r.n ? t('souk.range', { a: money(t, r.min), b: money(t, r.max), n: r.n }) : t('souk.noData')}</T>
            </View>
            {r.n > 0 && <T v="h3" color={p.primary}>{money(t, r.med)}</T>}
          </Row>
          {r.n > 0 && (
            <View style={{ height: 6, borderRadius: 3, backgroundColor: p.border, marginTop: 10, overflow: 'hidden' }}>
              <View style={{ marginLeft: `${((r.med - r.min) / Math.max(1, r.max - r.min)) * 90}%`, width: '10%', height: 6, borderRadius: 3, backgroundColor: p.primary }} />
            </View>
          )}
        </Card>
      ))}
      <Button icon="add-circle-outline" title={t('souk.add')} onPress={() => setOpen(true)} style={{ marginTop: 4 }} />
      <Card style={{ marginTop: 12 }}>
        <Row gap={10} center={false}>
          <Ionicons name="bulb-outline" size={20} color={p.warning} />
          <T v="small" style={{ flex: 1 }}>{t('souk.tip')}</T>
        </Row>
      </Card>

      <Sheet visible={open} onClose={() => setOpen(false)} title={t('souk.add')}>
        <T v="label" upper style={{ marginBottom: 6 }}>{t(`species.${species}`)}</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginBottom: 12 }}>
          {CATS[species].map((c) => <Chip key={c} label={t(`souk.cat.${c}`)} active={form.category === c} onPress={() => setForm({ ...form, category: c })} />)}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginBottom: 12 }}>
          {[myWilaya, ...WILAYAS.map((w) => w.name).filter((n) => n !== myWilaya)].slice(0, 20).map((w) => <Chip key={w} label={wil(w)} active={form.wilaya === w} onPress={() => setForm({ ...form, wilaya: w })} />)}
        </ScrollView>
        <Input label={t('souk.price')} icon="cash-outline" keyboardType="number-pad" value={form.price} onChangeText={(v) => setForm({ ...form, price: v })} placeholder="95 000" />
        <Button title={t('common.add')} icon="checkmark" onPress={save} disabled={!Number(form.price.replace(/\D/g, ''))} />
      </Sheet>
    </Screen>
  );
}
