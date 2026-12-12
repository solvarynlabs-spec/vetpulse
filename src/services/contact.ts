import type { useRouter } from 'expo-router';
import { useApp, uid } from '@/store';
import type { Animal } from '@/types';

/** Opens (or creates) the secure thread between the current breeder and their veterinarian. */
export function contactVet(router: ReturnType<typeof useRouter>, animal?: Animal) {
  const s = useApp.getState();
  const me = s.users.find((u) => u.id === s.userId);
  if (!me) return;
  const vet = s.users.find((u) => u.role === 'vet' && u.id !== me.id) ?? s.users.find((u) => u.role === 'vet');
  if (!vet) return router.push('/messages');
  let th = s.threads.find((x) => x.members.includes(me.id) && x.members.includes(vet.id));
  if (!th) { th = { id: uid('th'), members: [me.id, vet.id], title: vet.name, animalId: animal?.id }; s.upsertThread(th); }
  router.push({ pathname: '/messages/[id]', params: { id: th.id, animalId: animal?.id ?? '' } });
}

