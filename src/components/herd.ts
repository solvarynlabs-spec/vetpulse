import { thresholdsFor, useAnimals, useApp, useLive } from '@/store';
import { animalLevel } from '@/components/animal';
import type { Level } from '@/types';

export function useHerdStats() {
  const animals = useAnimals();
  const latest = useLive((s) => s.latest);
  const thMap = useApp((s) => s.thresholds);
  const alerts = useApp((s) => s.alerts);
  const devices = useApp((s) => s.devices);
  const levels: Record<string, Level> = {};
  for (const a of animals) levels[a.id] = animalLevel(a, latest[a.id], thresholdsFor(a, thMap), alerts);
  const count = (l: Level) => animals.filter((a) => levels[a.id] === l).length;
  return {
    animals,
    levels,
    total: animals.length,
    healthy: count('normal'),
    watch: count('watch'),
    critical: count('critical'),
    devicesConnected: devices.filter((d) => d.state === 'connected').length,
    devicesTotal: devices.length,
    unread: alerts.filter((a) => !a.read).length,
    alerts,
    devices,
    score: animals.length ? Math.round(((count('normal') + count('watch') * 0.5) / animals.length) * 100) : 100,
  };
}
