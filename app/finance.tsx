import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@/components/icons';
import { Button, Card, Chip, Header, Input, Notice, Row, Screen, SectionTitle, Segmented, Sheet, T, haptic } from '@/components/ui';
import { BarChart } from '@/components/charts';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { group, money, tx } from '@/i18n/money';
import { uid, useApp, useCurrentUser } from '@/store';
import type { FinanceEntry } from '@/types';

const INCOME: FinanceEntry['category'][] = ['milk', 'sale', 'other'];
const EXPENSE: FinanceEntry['category'][] = ['feed', 'vet', 'drugs', 'labour', 'equipment', 'other'];
const CAT_COLOR: Record<FinanceEntry['category'], string> = { milk: '#0EA5E9', sale: '#10B981', feed: '#F59E0B', vet: '#8B5CF6', drugs: '#EC4899', labour: '#64748B', equipment: '#14B8A6', other: '#94A3B8' };

export default function Finance() {
  const p = useTheme();
  const { t, fmt } = useI18n();
  const me = useCurrentUser();
  const entriesAll = useApp((s) => s.finance);
  const alerts = useApp((s) => s.alerts);
  const animals = useApp((s) => s.animals);
  const avgCost = useApp((s) => s.settings.avgTreatmentCost);
  const setSettings = useApp((s) => s.setSettings);
  const addFinance = useApp((s) => s.addFinance);
  const removeFinance = useApp((s) => s.removeFinance);
  const farms = useApp((s) => s.farms).filter((f) => me?.farmIds.includes(f.id));
  const farmIds = new Set(farms.map((f) => f.id));
  const [range, setRange] = useState<'30' | '90'>('90');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<{ kind: FinanceEntry['kind']; category: FinanceEntry['category']; amount: string; qty: string; note: string }>({ kind: 'expense', category: 'feed', amount: '', qty: '', note: '' });

  const since = Date.now() - Number(range) * 864e5;
  const entries = entriesAll.filter((e) => farmIds.has(e.farmId) && new Date(e.date).getTime() > since).sort((a, b) => +new Date(b.date) - +new Date(a.date));
  const income = entries.filter((e) => e.kind === 'income').reduce((s, e) => s + e.amount, 0);
  const expense = entries.filter((e) => e.kind === 'expense').reduce((s, e) => s + e.amount, 0);
  const milk = entries.filter((e) => e.category === 'milk');
  const litres = milk.reduce((s, e) => s + (e.qty ?? 0), 0);
  const perL = litres ? milk.reduce((s, e) => s + e.amount, 0) / litres : 0;
  const byCat = useMemo(() => EXPENSE.map((c) => ({ label: t(`fin.cat.${c}`), value: Math.round(entries.filter((e) => e.kind === 'expense' && e.category === c).reduce((s, e) => s + e.amount, 0) / 1000), color: CAT_COLOR[c] })).filter((x) => x.value > 0), [entries, t]);

  // early detections: critical health alerts on the farm's animals in the period
  const early = alerts.filter((a) => a.level === 'critical' && ['temp', 'hr', 'gait', 'calving'].includes(a.param) && new Date(a.date).getTime() > since
    && animals.some((x) => x.id === a.animalId && farmIds.has(x.farmId))).length;
  const avoided = early * avgCost;

  const save = () => {
    const amount = Number(form.amount.replace(/\D/g, ''));
    const farmId = farms[0]?.id;
    if (!amount || !farmId) return;
    addFinance({ id: uid('fe'), farmId, date: new Date().toISOString(), kind: form.kind, category: form.category, amount, qty: Number(form.qty) || undefined, unit: form.category === 'milk' ? '@unit.l' : undefined, note: form.note.trim() || undefined });
    haptic.success(); setOpen(false); setForm({ ...form, amount: '', qty: '', note: '' });
  };

  return (
    <Screen>
      <Header title={t('fin.title')} subtitle={farms[0]?.name} />
      <Segmented options={[{ key: '30', label: t('fin.30') }, { key: '90', label: t('fin.90') }]} value={range} onChange={setRange} />

      <Card tone="night" style={{ marginTop: 12 }}>
        <T v="caption" color="rgba(255,255,255,0.7)">{t('fin.margin')}</T>
        <T v="h1" color={income - expense >= 0 ? '#34D399' : '#FCA5A5'} style={{ marginTop: 2 }}>{money(t, income - expense)}</T>
        <Row gap={18} style={{ marginTop: 10 }}>
          <View><T v="caption" color="rgba(255,255,255,0.6)">{t('fin.income')}</T><T v="bodyStrong" color="#fff">{money(t, income)}</T></View>
          <View><T v="caption" color="rgba(255,255,255,0.6)">{t('fin.expense')}</T><T v="bodyStrong" color="#fff">{money(t, expense)}</T></View>
        </Row>
      </Card>

      <Row gap={10} style={{ marginTop: 12 }}>
        <Card style={{ flex: 1 }}>
          <Ionicons name="water-outline" size={20} color="#0EA5E9" />
          <T v="h3" style={{ marginTop: 6 }}>{group(litres)} {t('unit.l')}</T>
          <T v="caption">{t('fin.milk', { p: perL.toFixed(0), u: t('unit.da') })}</T>
        </Card>
        <Card style={{ flex: 1 }}>
          <Ionicons name="shield-checkmark-outline" size={20} color={p.success} />
          <T v="h3" style={{ marginTop: 6 }} color={p.success}>{money(t, avoided)}</T>
          <T v="caption">{t('fin.avoided', { n: early })}</T>
        </Card>
      </Row>
      <Notice icon="calculator-outline" text={t('fin.avoidedHow', { c: money(t, avgCost) })} style={{ marginTop: 10 }} />
      <Row gap={8} style={{ marginTop: 8 }}>
        {[8000, 15000, 30000].map((c) => <Chip key={c} label={money(t, c)} active={avgCost === c} onPress={() => setSettings({ avgTreatmentCost: c })} />)}
      </Row>

      {byCat.length > 0 && (
        <>
          <SectionTitle title={t('fin.byCat')} />
          <Card><BarChart data={byCat} unit={` ${t('unit.k')}`} /></Card>
        </>
      )}

      <SectionTitle title={t('fin.entries')} action={t('common.add')} onAction={() => setOpen(true)} />
      {entries.length === 0 && <Card><T v="small">{t('fin.none')}</T></Card>}
      {entries.map((e) => (
        <Row key={e.id} gap={12} style={{ padding: 12, borderRadius: 16, backgroundColor: p.surface, marginBottom: 8, borderWidth: 1, borderColor: p.border }}>
          <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: CAT_COLOR[e.category] + '22', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={e.kind === 'income' ? 'arrow-down-circle' : 'arrow-up-circle'} size={20} color={CAT_COLOR[e.category]} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="bodyStrong">{t(`fin.cat.${e.category}`)}{e.qty ? ` · ${group(e.qty)} ${tx(t, e.unit)}` : ''}</T>
            <T v="caption" numberOfLines={1}>{fmt.date(e.date)}{e.note ? ` · ${tx(t, e.note)}` : ''}</T>
          </View>
          <T v="bodyStrong" color={e.kind === 'income' ? p.success : p.text}>{e.kind === 'income' ? '+' : '−'}{money(t, e.amount)}</T>
          <Pressable onPress={() => removeFinance(e.id)} hitSlop={8} accessibilityLabel={t('common.delete')}><Ionicons name="close" size={16} color={p.textFaint} /></Pressable>
        </Row>
      ))}
      <Button icon="add" title={t('fin.add')} onPress={() => setOpen(true)} style={{ marginTop: 6 }} />

      <Sheet visible={open} onClose={() => setOpen(false)} title={t('fin.add')}>
        <Segmented options={[{ key: 'expense', label: t('fin.expense') }, { key: 'income', label: t('fin.income') }]} value={form.kind}
          onChange={(k) => setForm({ ...form, kind: k, category: k === 'income' ? 'milk' : 'feed' })} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginVertical: 12 }}>
          {(form.kind === 'income' ? INCOME : EXPENSE).map((c) => <Chip key={c} label={t(`fin.cat.${c}`)} active={form.category === c} onPress={() => setForm({ ...form, category: c })} />)}
        </ScrollView>
        <Input label={t('fin.amount')} icon="cash-outline" keyboardType="number-pad" value={form.amount} onChangeText={(v) => setForm({ ...form, amount: v })} placeholder="45 000" />
        {form.category === 'milk' && <Input label={t('fin.litres')} icon="water-outline" keyboardType="number-pad" value={form.qty} onChangeText={(v) => setForm({ ...form, qty: v })} />}
        <Input label={t('fin.note')} icon="create-outline" value={form.note} onChangeText={(v) => setForm({ ...form, note: v })} />
        <Button title={t('common.add')} icon="checkmark" onPress={save} disabled={!Number(form.amount.replace(/\D/g, ''))} />
      </Sheet>
    </Screen>
  );
}
