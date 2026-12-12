import React, { useState } from 'react';
import { ScrollView } from 'react-native';
import { Chip, Input } from '@/components/ui';
import { useI18n } from '@/i18n';

const show = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
const AGES = [3, 6, 12, 24, 36, 48, 60, 84]; // months

/** Date typed with digits only: 15042022 becomes 15/04/2022. Gives 2022-04-15, or what is typed while incomplete. `ages`: one tap gives the birth date. */
export function DateInput({ label, value, onChange, error, ages }: { label: string; value: string; onChange: (iso: string) => void; error?: string; ages?: boolean }) {
  const { t } = useI18n();
  const [typed, setTyped] = useState<string>();
  const text = /^\d{4}-\d{2}-\d{2}/.test(value) ? show(value) : value ? typed ?? value : '';
  const type = (v: string) => {
    const d = v.replace(/\D/g, '').slice(0, 8);
    const s = [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/');
    setTyped(s);
    onChange(d.length === 8 ? `${d.slice(4)}-${d.slice(2, 4)}-${d.slice(0, 2)}` : s);
  };
  const born = (months: number) => {
    const x = new Date();
    x.setDate(1); x.setMonth(x.getMonth() - months);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-01`;
  };
  return (
    <>
      <Input label={label} value={text} onChangeText={type} error={error} keyboardType="number-pad" inputMode="numeric" placeholder={t('date.ph')} maxLength={10} />
      {ages && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }} style={{ marginTop: -6, marginBottom: 14 }}>
          {AGES.map((m) => <Chip key={m} label={m < 12 ? t('date.months', { n: m }) : m === 12 ? t('date.year') : t('date.years', { n: m / 12 })} active={value === born(m)} onPress={() => onChange(born(m))} />)}
        </ScrollView>
      )}
    </>
  );
}
