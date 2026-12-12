import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@/components/icons';
import { Button, Chip, Input, Notice, Sheet, T, haptic, Row } from '@/components/ui';
import { OsmMap } from '@/components/map/OsmMap';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { WILAYAS } from '@/data/wilayas';
import { uid } from '@/store';
import type { Farm, Species } from '@/types';

const ALL: Species[] = ['cattle', 'sheep', 'goat', 'horse', 'other'];

export function FarmForm({ initial, ownerId, onSubmit, submitLabel }: { initial?: Farm; ownerId: string; onSubmit: (f: Farm) => void; submitLabel: string }) {
  const p = useTheme();
  const { t, wil } = useI18n();
  const [name, setName] = useState(initial?.name ?? '');
  const [wilaya, setWilaya] = useState(initial?.wilaya ?? 'Sétif');
  const [commune, setCommune] = useState(initial?.commune ?? '');
  const [area, setArea] = useState(initial ? String(initial.areaHa) : '');
  const [types, setTypes] = useState<Species[]>(initial?.types ?? ['cattle']);
  const [buildings, setBuildings] = useState(initial?.buildings.join(', ') ?? '');
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(initial ? { lat: initial.lat, lng: initial.lng } : null);
  const [pick, setPick] = useState(false);
  const [err, setErr] = useState<string>();
  const w = WILAYAS.find((x) => x.name === wilaya);
  const center = pos ?? { lat: w?.lat ?? 36.75, lng: w?.lng ?? 3.06 };
  const mapData = useMemo(() => ({ markers: [{ id: 'farm', lat: center.lat, lng: center.lng, label: name || t('farm.new'), color: '#059669', kind: 'farm' as const }], tracks: [], circles: [], satellite: true, center: [center.lat, center.lng] as [number, number], zoom: pos ? 15 : 10 }), [center.lat, center.lng, name, pos, t]);

  const submit = () => {
    if (name.trim().length < 2) return setErr(t('farm.err.name'));
    const a = parseFloat(area.replace(',', '.'));
    if (!(a > 0)) return setErr(t('farm.err.area'));
    if (!types.length) return setErr(t('farm.err.types'));
    haptic.success();
    onSubmit({
      id: initial?.id ?? uid('f'), name: name.trim(), wilaya, commune: commune.trim(), lat: center.lat, lng: center.lng, areaHa: a, types,
      buildings: buildings.split(',').map((b) => b.trim()).filter(Boolean), ownerId,
    });
  };

  return (
    <View>
      <Input label={t('farm.name')} icon="home-outline" value={name} onChangeText={setName} placeholder="Ferme El Khir" />
      <T v="caption" style={{ marginBottom: 6 }}>{t('farm.wilaya')}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }} contentContainerStyle={{ gap: 8 }}>
        {WILAYAS.map((x) => <Chip key={x.code} label={`${String(x.code).padStart(2, '0')} ${wil(x.name)}`} active={wilaya === x.name} onPress={() => { setWilaya(x.name); if (!initial) setPos(null); }} />)}
      </ScrollView>
      <Row gap={10}>
        <View style={{ flex: 1 }}><Input label={t('farm.commune')} value={commune} onChangeText={setCommune} /></View>
        <View style={{ width: 120 }}><Input label={t('farm.area')} value={area} onChangeText={setArea} keyboardType="decimal-pad" placeholder="25" /></View>
      </Row>
      <T v="caption" style={{ marginBottom: 6 }}>{t('farm.types')}</T>
      <Row gap={8} wrap style={{ marginBottom: 14 }}>
        {ALL.map((s) => <Chip key={s} label={t(`species.${s}`)} active={types.includes(s)} onPress={() => setTypes(types.includes(s) ? types.filter((x) => x !== s) : [...types, s])} />)}
      </Row>
      <Input label={t('farm.buildings')} icon="business-outline" value={buildings} onChangeText={setBuildings} placeholder={t('farm.buildingsPh')} />
      <T v="caption" style={{ marginBottom: 6 }}>{t('farm.location')}</T>
      <Pressable onPress={() => setPick(true)} style={{ height: 150, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: p.border, marginBottom: 6 }}>
        <View pointerEvents="none" style={{ flex: 1 }}><OsmMap data={mapData} /></View>
        <View style={{ position: 'absolute', bottom: 8, left: 8, backgroundColor: 'rgba(15,23,42,0.8)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Ionicons name="locate" size={14} color="#fff" />
          <T v="caption" color="#fff">{pos ? `${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)}` : t('farm.tapToPlace')}</T>
        </View>
      </Pressable>
      <Sheet visible={pick} onClose={() => setPick(false)} title={t('farm.pickTitle')}>
        <View style={{ height: 380, borderRadius: 16, overflow: 'hidden', marginBottom: 12 }}>
          <OsmMap data={mapData} onMapPress={(lat, lng) => { haptic.tap(); setPos({ lat, lng }); }} />
        </View>
        <Button title={t('common.confirm')} onPress={() => setPick(false)} />
      </Sheet>
      {!!err && <Notice tone="danger" text={err} style={{ marginVertical: 10 }} />}
      <Button title={submitLabel} icon="checkmark" onPress={submit} style={{ marginTop: 10 }} />
    </View>
  );
}
