import React, { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@/components/icons';
import { Button, Chip, Header, Input, Notice, Row, Screen, T, haptic } from '@/components/ui';
import { PlanCard } from '@/components/PlanGate';
import { useRights } from '@/services/billing';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser, uid } from '@/store';
import { SPECIES_DEFAULT_PHOTO, photoSource } from '@/data/photos';
import type { Animal, Sex, Species } from '@/types';

const SPECIES: Species[] = ['cattle', 'sheep', 'goat', 'horse', 'other'];
const BREEDS: Record<Species, string[]> = {
  cattle: ['Prim\'Holstein', 'Montbéliarde', 'Fleckvieh', 'Brune de l\'Atlas', 'Guelmoise', 'Cheurfa', 'Limousine'],
  sheep: ['Ouled Djellal', 'Rembi', 'Hamra', 'Berbère', 'D\'man', 'Barbarine'],
  goat: ['Arabia', 'Mekatia', 'Kabyle', 'M\'zabite', 'Alpine', 'Saanen'],
  horse: ['Barbe', 'Arabe-Barbe', 'Pur-sang arabe', 'Trotteur'],
  other: [],
};

export default function AnimalEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const p = useTheme();
  const { t } = useI18n();
  const me = useCurrentUser();
  const existing = useApp((s) => s.animals.find((a) => a.id === id));
  const farms = useApp(useShallow((s) => s.farms.filter((f) => me?.role === 'vet' || me?.farmIds.includes(f.id))));
  const upsert = useApp((s) => s.upsertAnimal);
  const animals = useApp((s) => s.animals);
  const [f, setF] = useState({
    name: existing?.name ?? '', tag: existing?.tag ?? 'DZ ', species: existing?.species ?? ('cattle' as Species), breed: existing?.breed ?? '', sex: existing?.sex ?? ('F' as Sex),
    birthDate: existing?.birthDate ?? '', weight: existing ? String(existing.weightKg) : '', farmId: existing?.farmId ?? farms[0]?.id ?? '', group: existing?.group ?? '', photo: existing?.photo ?? '',
  });
  const { full } = useRights();
  const [blocked] = useState(!existing && full('animals')); // decided on opening: saving the last allowed animal must not show it
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = <K extends keyof typeof f>(k: K) => (v: (typeof f)[K]) => setF({ ...f, [k]: v });

  const pick = async (camera: boolean) => {
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7, allowsEditing: true, aspect: [4, 3] };
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setErrs({ ...errs, photo: t('cam.permDenied') });
    }
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (!r.canceled && r.assets[0]) set('photo')(r.assets[0].uri);
  };

  const save = () => {
    const e: Record<string, string> = {};
    if (f.name.trim().length < 2) e.name = t('form.required');
    if (f.tag.trim().length < 5) e.tag = t('animal.err.tag');
    else if (animals.some((a) => a.tag.replace(/\s/g, '') === f.tag.replace(/\s/g, '') && a.id !== existing?.id)) e.tag = t('animal.err.tagDup');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.birthDate) || isNaN(new Date(f.birthDate).getTime()) || new Date(f.birthDate) > new Date()) e.birthDate = t('form.dateFormat');
    const w = parseFloat(f.weight.replace(',', '.'));
    if (!(w > 0 && w < 1500)) e.weight = t('animal.err.weight');
    if (!f.farmId) e.farm = t('animal.err.farm');
    if (!f.breed.trim()) e.breed = t('form.required');
    setErrs(e);
    if (Object.keys(e).length) return haptic.error();
    const a: Animal = {
      ...(existing ?? { id: uid('a'), allergies: [], vaccinations: [], treatments: [], history: [], reproduction: { status: f.sex === 'F' ? 'open' : 'n/a' }, createdAt: new Date().toISOString() }),
      name: f.name.trim(), tag: f.tag.trim().toUpperCase(), species: f.species, breed: f.breed.trim(), sex: f.sex, birthDate: f.birthDate, weightKg: w, farmId: f.farmId, group: f.group.trim() || undefined,
      photo: f.photo || SPECIES_DEFAULT_PHOTO[f.species],
    } as Animal;
    upsert(a);
    useApp.getState().log(`${existing ? 'edit' : 'add'}:${a.name}`);
    haptic.success();
    router.replace(`/animal/${a.id}`);
  };

  if (blocked) return <Screen><Header title={t('animals.add')} /><PlanCard room="animals" /></Screen>;
  return (
    <Screen>
      <Header title={existing ? t('animals.edit') : t('animals.add')} />
      <View style={{ alignItems: 'center', marginVertical: 10 }}>
        <View style={{ width: 128, height: 128, borderRadius: 32, overflow: 'hidden', backgroundColor: p.surface2 }}>
          <Image source={photoSource(f.photo || SPECIES_DEFAULT_PHOTO[f.species])} style={{ width: '100%', height: '100%' }} contentFit="cover" />
        </View>
        <Row gap={8} style={{ marginTop: 12 }}>
          <Button small full={false} variant="secondary" icon="camera-outline" title={t('animal.takePhoto')} onPress={() => pick(true)} />
          <Button small full={false} variant="outline" icon="images-outline" title={t('animal.gallery')} onPress={() => pick(false)} />
        </Row>
        {!!errs.photo && <T v="caption" color={p.danger} style={{ marginTop: 6 }}>{errs.photo}</T>}
      </View>
      <Input label={t('animal.name')} value={f.name} onChangeText={set('name')} error={errs.name} />
      <Input label={t('animal.tag')} value={f.tag} onChangeText={set('tag')} error={errs.tag} autoCapitalize="characters" hint={t('animal.tagHint')} />
      <T v="caption" style={{ marginBottom: 6 }}>{t('animal.species')}</T>
      <Row wrap gap={8} style={{ marginBottom: 14 }}>{SPECIES.map((s) => <Chip key={s} label={t(`species.${s}`)} active={f.species === s} onPress={() => setF({ ...f, species: s, breed: '' })} />)}</Row>
      <Input label={t('animal.breed')} value={f.breed} onChangeText={set('breed')} error={errs.breed} />
      {BREEDS[f.species].length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginTop: -6, marginBottom: 14 }}>
          {BREEDS[f.species].map((b) => <Chip key={b} label={b} active={f.breed === b} onPress={() => set('breed')(b)} />)}
        </ScrollView>
      )}
      <T v="caption" style={{ marginBottom: 6 }}>{t('animal.sex')}</T>
      <Row gap={8} style={{ marginBottom: 14 }}>
        {(['F', 'M'] as Sex[]).map((s) => <Chip key={s} icon={s === 'F' ? 'female' : 'male'} label={t(`sex.${s}`)} active={f.sex === s} onPress={() => set('sex')(s)} />)}
      </Row>
      <Row gap={10}>
        <View style={{ flex: 1 }}><Input label={t('animal.birthYmd')} value={f.birthDate} onChangeText={set('birthDate')} error={errs.birthDate} placeholder="2022-04-15" /></View>
        <View style={{ width: 130 }}><Input label={t('animal.weightKg')} value={f.weight} onChangeText={set('weight')} error={errs.weight} keyboardType="decimal-pad" /></View>
      </Row>
      <T v="caption" style={{ marginBottom: 6 }}>{t('animal.farm')}</T>
      <Row wrap gap={8} style={{ marginBottom: 6 }}>{farms.map((x) => <Chip key={x.id} icon="business-outline" label={x.name} active={f.farmId === x.id} onPress={() => set('farmId')(x.id)} />)}</Row>
      {!!errs.farm && <T v="caption" color={p.danger}>{errs.farm}</T>}
      <View style={{ height: 8 }} />
      <Input label={t('animal.group')} value={f.group} onChangeText={set('group')} placeholder={t('animal.groupPh')} />
      {!existing && <Notice icon="information-circle-outline" text={t('animal.realNotice')} style={{ marginBottom: 14 }} />}
      <Button title={t('common.save')} icon="checkmark" onPress={save} />
      <Pressable onPress={() => router.back()} style={{ alignItems: 'center', padding: 14 }}><T v="bodyStrong" color={p.textMuted}>{t('common.cancel')}</T></Pressable>
    </Screen>
  );
}
