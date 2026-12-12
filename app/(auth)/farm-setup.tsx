import React from 'react';
import { useRouter } from 'expo-router';
import { AuthScene } from '@/components/AuthScene';
import { FarmForm } from '@/components/FarmForm';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser } from '@/store';

export default function FarmSetup() {
  const router = useRouter();
  const { t } = useI18n();
  const user = useCurrentUser();
  const upsertFarm = useApp((s) => s.upsertFarm);
  const upsertUser = useApp((s) => s.upsertUser);
  if (!user) return null;
  return (
    <AuthScene hello={t('vet.hiFarm')} step={t('farm.step')} title={t('scene.farm.a')} glow={t('scene.farm.b')} subtitle={t('farm.setupSub')}>
        <FarmForm
          ownerId={user.id}
          submitLabel={t('farm.finish')}
          onSubmit={(f) => {
            upsertFarm(f);
            upsertUser({ ...user, farmIds: [...user.farmIds, f.id], wilaya: f.wilaya });
            router.replace('/(tabs)');
          }}
        />
    </AuthScene>
  );
}
