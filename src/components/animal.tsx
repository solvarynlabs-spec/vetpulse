import React from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@/components/icons';
import { useRouter } from 'expo-router';
import { T, Pill, StatusDot, haptic, type MciName } from '@/components/ui';
import { useTheme, levelColor, shadow } from '@/theme';
import { photoSource } from '@/data/photos';
import { useI18n } from '@/i18n';
import { thresholdsFor, useApp, useLive } from '@/store';
import type { Alert, Animal, Device, Level, Reading, Thresholds } from '@/types';
import { ageMonths } from '@/data/physiology';

export const SPECIES_ICON: Record<Animal['species'], MciName> = { cattle: 'cow', sheep: 'sheep', goat: 'sheep', horse: 'horse-variant', other: 'paw' };

export function levelFromReading(r: Reading | undefined, th: Thresholds): Level {
  if (!r) return 'normal';
  const asym = Math.abs(r.pressure[2] - r.pressure[3]) + Math.abs(r.pressure[0] - r.pressure[1]);
  if (r.temp >= th.tempMax + 0.6 || r.hr > th.hrMax * 1.25 || asym > th.asymmetryMax * 1.5) return 'critical';
  if (r.temp > th.tempMax || r.hr > th.hrMax || asym > th.asymmetryMax || (!r.station && r.temp < th.tempMin - 0.5)) return 'watch';
  return 'normal';
}

export function animalLevel(a: Animal, latest: Reading | undefined, th: Thresholds, alerts: Alert[]): Level {
  const fromReading = levelFromReading(latest, th);
  const recent = alerts.filter((x) => x.animalId === a.id && !x.read && Date.now() - new Date(x.date).getTime() < 6 * 3600e3);
  const fromAlerts: Level = recent.some((x) => x.level === 'critical') ? 'critical' : recent.some((x) => x.level === 'watch') ? 'watch' : 'normal';
  const rank = { normal: 0, watch: 1, critical: 2 };
  return rank[fromReading] >= rank[fromAlerts] ? fromReading : fromAlerts;
}

export function useAnimalStatus(a: Animal) {
  const latest = useLive((s) => s.latest[a.id]);
  const thMap = useApp((s) => s.thresholds);
  const alerts = useApp((s) => s.alerts);
  const device = useApp((s) => s.devices.find((d) => d.id === a.deviceId));
  const th = thresholdsFor(a, thMap);
  return { latest, th, device, level: animalLevel(a, latest, th, alerts) };
}

export function ageLabel(birth: string, t: (k: string, p?: Record<string, string | number>) => string) {
  const m = ageMonths(birth);
  return m < 24 ? t('animal.ageMonths', { n: m }) : t('animal.ageYears', { n: Math.floor(m / 12) });
}

export function DeviceBadge({ device }: { device?: Device }) {
  const p = useTheme();
  const { t } = useI18n();
  if (!device) return <Pill small icon="cloud-offline-outline" text={t('dev.none')} />;
  const c = device.state === 'connected' ? p.info : device.state === 'error' ? p.danger : p.textFaint;
  return <Pill small icon={device.state === 'connected' ? 'wifi' : 'cloud-offline-outline'} color={c} text={t(`dev.state.${device.state}`)} />;
}

/** Horizontal photo card used on the home screen carousel. */
export function AnimalPhotoCard({ animal, width = 220, fluid }: { animal: Animal; width?: number; fluid?: boolean }) {
  const p = useTheme();
  const router = useRouter();
  const { t } = useI18n();
  const { latest, level, device } = useAnimalStatus(animal);
  return (
    <Pressable onPress={() => { haptic.tap(); router.push(`/animal/${animal.id}`); }} style={({ pressed }) => [{ width: fluid ? '100%' : width, borderRadius: 22, overflow: 'hidden', backgroundColor: p.surface, transform: [{ scale: pressed ? 0.97 : 1 }] }, shadow(p, 2)]}>
      <View style={{ height: 150 }}>
        <Image source={photoSource(animal.photo)} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={250} />
        <LinearGradient colors={['transparent', 'rgba(15,23,42,0.75)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 80 }} />
        <View style={{ position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 99, paddingHorizontal: 8, paddingVertical: 3, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <StatusDot color={levelColor(p, level)} pulse={level !== 'normal'} />
            <T v="caption" color="#0F172A">{t(`level.${level}`)}</T>
          </View>
          <View style={{ backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 99, width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={device?.state === 'connected' ? 'wifi' : 'wifi-off'} size={14} color={device?.state === 'connected' ? '#2563EB' : '#94A3B8'} />
          </View>
        </View>
        <View style={{ position: 'absolute', left: 12, bottom: 10, right: 12 }}>
          <T v="h3" color="#fff">{animal.name}</T>
          <T v="caption" color="rgba(255,255,255,0.85)">{animal.tag}</T>
        </View>
      </View>
      <View style={{ flexDirection: 'row', padding: 12, justifyContent: 'space-between' }}>
        <Metric icon="heart" color="#EF4444" value={latest ? `${latest.hr}` : '—'} unit="bpm" />
        <Metric icon="thermometer" color="#F59E0B" value={latest ? latest.temp.toFixed(1) : '—'} unit="°C" />
        <Metric icon="walk" color="#10B981" value={latest && !latest.station ? `${latest.activity}` : '—'} unit="/100" />
      </View>
    </Pressable>
  );
}

function Metric({ icon, color, value, unit }: { icon: keyof typeof Ionicons.glyphMap; color: string; value: string; unit: string }) {
  const p = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Ionicons name={icon} size={14} color={color} />
      <T v="bodyStrong" style={{ fontSize: 14 }}>{value}</T>
      <T v="caption" color={p.textFaint} style={{ fontSize: 10 }}>{unit}</T>
    </View>
  );
}

/** Compact list row. */
export function AnimalRow({ animal, onPress, right }: { animal: Animal; onPress?: () => void; right?: React.ReactNode }) {
  const p = useTheme();
  const router = useRouter();
  const { t } = useI18n();
  const { latest, level, device } = useAnimalStatus(animal);
  return (
    <Pressable
      onPress={() => { haptic.tap(); onPress ? onPress() : router.push(`/animal/${animal.id}`); }}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 18, backgroundColor: p.surface, marginBottom: 10, opacity: animal.archived ? 0.6 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }, shadow(p, 1)]}
    >
      <View>
        <Image source={photoSource(animal.photo)} style={{ width: 62, height: 62, borderRadius: 16 }} contentFit="cover" />
        <View style={{ position: 'absolute', bottom: -3, right: -3, width: 18, height: 18, borderRadius: 9, backgroundColor: levelColor(p, level), borderWidth: 3, borderColor: p.surface }} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T v="title" numberOfLines={1}>{animal.name}</T>
          <MaterialCommunityIcons name={SPECIES_ICON[animal.species]} size={15} color={p.textFaint} />
        </View>
        <T v="caption" numberOfLines={1}>{animal.tag} · {animal.breed} · {ageLabel(animal.birthDate, t)}</T>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 3, flexWrap: 'wrap' }}>
          <Pill small level={level} text={t(`level.${level}`)} />
          <DeviceBadge device={device} />
          {animal.archived && <Pill small icon="archive-outline" text={t('animal.archived')} />}
        </View>
      </View>
      {right ?? (latest ? (
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <T v="bodyStrong" style={{ fontSize: 14 }}>{latest.temp.toFixed(1)}°</T>
          <T v="caption">{latest.hr} {t('unit.bpm')}</T>
        </View>
      ) : null)}
    </Pressable>
  );
}

export function AnimalPicker({ value, onChange, allowNone, withDevice }: { value?: string; onChange: (id?: string) => void; allowNone?: boolean; withDevice?: boolean }) {
  const p = useTheme();
  const { t } = useI18n();
  const animals = useApp((s) => s.animals);
  const list = animals.filter((a) => !a.archived && (!withDevice || a.deviceId));
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'nowrap', gap: 10 }}>
      {allowNone && (
        <Pressable onPress={() => onChange(undefined)} style={{ alignItems: 'center', width: 64 }}>
          <View style={{ width: 54, height: 54, borderRadius: 27, borderWidth: 2, borderColor: !value ? p.primary : p.border, alignItems: 'center', justifyContent: 'center', backgroundColor: p.surface }}>
            <Ionicons name="apps-outline" size={22} color={p.textMuted} />
          </View>
          <T v="caption" numberOfLines={1} style={{ marginTop: 4 }}>{t('common.none')}</T>
        </Pressable>
      )}
      {list.map((a) => (
        <Pressable key={a.id} onPress={() => { haptic.tap(); onChange(a.id); }} style={{ alignItems: 'center', width: 64 }}>
          <View style={{ padding: 2, borderRadius: 30, borderWidth: 2, borderColor: value === a.id ? p.primary : 'transparent' }}>
            <Image source={photoSource(a.photo)} style={{ width: 50, height: 50, borderRadius: 25 }} contentFit="cover" />
          </View>
          <T v="caption" numberOfLines={1} color={value === a.id ? p.primary : p.textMuted} style={{ marginTop: 2 }}>{a.name}</T>
        </Pressable>
      ))}
    </View>
  );
}
