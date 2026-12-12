import React from 'react';
import { create } from 'zustand';
import { Button, Sheet, T, haptic } from '@/components/ui';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';

interface Req { title: string; message: string; confirmLabel?: string; danger?: boolean; resolve: (ok: boolean) => void }
const useConfirmStore = create<{ req: Req | null; set: (r: Req | null) => void }>()((set) => ({ req: null, set: (req) => set({ req }) }));

/** In-app confirmation (works identically on Android, iOS and web — no blocked browser dialogs). */
export function confirmAsk(o: Omit<Req, 'resolve'>): Promise<boolean> {
  haptic.warn();
  return new Promise((resolve) => useConfirmStore.getState().set({ ...o, resolve }));
}

export function ConfirmHost() {
  const p = useTheme();
  const { t } = useI18n();
  const req = useConfirmStore((s) => s.req);
  const set = useConfirmStore((s) => s.set);
  const close = (ok: boolean) => { req?.resolve(ok); set(null); };
  return (
    <Sheet visible={!!req} onClose={() => close(false)} title={req?.title}>
      <T v="body" color={p.textMuted} style={{ marginBottom: 18 }}>{req?.message}</T>
      <Button title={req?.confirmLabel ?? t('common.confirm')} variant={req?.danger ? 'danger' : 'primary'} onPress={() => close(true)} />
      <Button title={t('common.cancel')} variant="ghost" onPress={() => close(false)} style={{ marginTop: 8 }} />
    </Sheet>
  );
}
