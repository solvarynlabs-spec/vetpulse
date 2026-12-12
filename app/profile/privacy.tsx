import { PDF_FOOTER } from '@/data/team';
import React, { useEffect, useState } from 'react';
import { Group, Header, ListItem, Notice, Screen, SectionTitle, Toggle } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useApp } from '@/store';
import { biometricAvailable } from '@/services/auth';
import { useRouter } from 'expo-router';
import { exportPdf, html, reportShell } from '@/services/pdf';

export default function Privacy() {
  const { t, isRTL } = useI18n();
  const router = useRouter();
  const s = useApp((x) => x.settings);
  const setSettings = useApp((x) => x.setSettings);
  const [bio, setBio] = useState(false);
  useEffect(() => { biometricAvailable().then(setBio); }, []);
  const setP = (p: Partial<typeof s.privacy>) => setSettings({ privacy: { ...s.privacy, ...p } });

  const exportData = () => {
    const st = useApp.getState();
    const me = st.users.find((u) => u.id === st.userId);
    const body = `<h2>${t('privacy.myData')}</h2>${html.table([t('animal.field'), t('animal.value')], [[t('auth.fullName'), me?.name ?? ''], [t('auth.email'), me?.email ?? ''], [t('privacy.role'), me ? t(`role.${me.role}`) : ''], [t('tab.animals'), st.animals.length], [t('alerts.title'), st.alerts.length], [t('privacy.consults'), st.consultations.length]])}`;
    exportPdf(reportShell(t('privacy.export'), body, { rtl: isRTL, footer: PDF_FOOTER }), 'mes-donnees.pdf');
    st.log('export:data');
  };

  return (
    <Screen>
      <Header title={t('profile.privacy')} />
      <SectionTitle title={t('privacy.security')} style={{ marginTop: 8 }} />
      <Group>
        <ListItem icon="finger-print" title={t('auth.biometric')} subtitle={bio ? t('privacy.bioSub') : t('privacy.bioUnavailable')} right={<Toggle value={s.biometric && bio} onChange={(v) => setSettings({ biometric: v })} />} />
        <ListItem icon="key-outline" title={t('profile.changePwd')} onPress={() => router.push('/profile/edit')} last />
      </Group>
      <SectionTitle title={t('privacy.sharing')} />
      <Group>
        <ListItem icon="medkit-outline" title={t('privacy.shareVet')} subtitle={t('privacy.shareVetSub')} right={<Toggle value={s.privacy.shareWithVet} onChange={(v) => setP({ shareWithVet: v })} />} />
        <ListItem icon="chatbubble-ellipses-outline" title={t('privacy.assistant')} subtitle={t('privacy.assistantSub')} right={<Toggle value={s.privacy.assistantAccess} onChange={(v) => setP({ assistantAccess: v })} />} />
        <ListItem icon="analytics-outline" title={t('privacy.analytics')} subtitle={t('privacy.analyticsSub')} right={<Toggle value={s.privacy.analytics} onChange={(v) => setP({ analytics: v })} />} last />
      </Group>
      <SectionTitle title={t('privacy.myData')} />
      <Group>
        <ListItem icon="download-outline" title={t('privacy.export')} onPress={exportData} last />
      </Group>
      <Notice text={t('privacy.law')} style={{ marginTop: 14 }} />
    </Screen>
  );
}
