import React from 'react';
import { useRouter } from 'expo-router';
import { Card, EmptyState, Header, Screen } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useRights, type PlanFeat, type PlanRoom } from '@/services/billing';

/** "This is in the Pro plan" or "your plan is full", with the way to the plans. */
export function PlanCard({ feat, room }: { feat?: PlanFeat; room?: PlanRoom }) {
  const { t } = useI18n();
  const router = useRouter();
  const { max } = useRights();
  return (
    <Card style={{ marginVertical: 10 }}>
      <EmptyState icon="lock-closed-outline" title={feat ? t(`plan.f.${feat}`) : t('lock.full')} text={feat ? t('lock.feat') : t(`lock.${room}`, { n: room ? max[room] : 0 })}
        action={t('lock.see')} onAction={() => router.push('/profile/subscription')} />
    </Card>
  );
}

/** A whole page that belongs to a paid plan. */
export function PlanGate({ feat, tab, children }: { feat: PlanFeat; tab?: boolean; children: React.ReactNode }) {
  const { t } = useI18n();
  if (useRights().can(feat)) return <>{children}</>;
  return <Screen><Header title={t(`plan.f.${feat}`)} back={!tab} /><PlanCard feat={feat} /></Screen>;
}
