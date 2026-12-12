import type { useRouter } from 'expo-router';
import { useApp } from '@/store';
import type { Animal } from '@/types';
import { openThread } from './share';

/** Opens the conversation with the breeder's vet, or the list of vets when none has been chosen yet. */
export function contactVet(router: ReturnType<typeof useRouter>, animal?: Animal) {
  const s = useApp.getState();
  const vet = s.users.find((u) => s.vetIds.includes(u.id));
  if (!vet) return router.push('/vets');
  router.push({ pathname: '/messages/[id]', params: { id: openThread(vet, 'vet', animal?.id).id, animalId: animal?.id ?? '' } });
}
