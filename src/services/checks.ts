// Background checks that do not depend on each reading: weather / heatwave, vaccination reminders,
// heat & calving detection, epidemic watch. Each one runs at its own pace and remembers when it last ran.
import { useEffect } from 'react';
import { useApp } from '@/store';
import type { Animal, Farm } from '@/types';
import { k } from './alerts';
import { farmAlert } from './fire';
import { checkHeat, fetchWeather } from './weather';
import { detectCalving, detectEstrus, reproSeries } from './repro';
import { vaccinePlan } from '@/data/vaccines';
import { isOutbreak, loadEpidemic } from './epidemic';

const HOUR = 3.6e6;
const due = (key: string, every: number) => {
  const last = useApp.getState().checks[key];
  return !last || Date.now() - new Date(last).getTime() > every;
};
const mark = (key: string) => useApp.setState({ checks: { ...useApp.getState().checks, [key]: new Date().toISOString() } });

function myFarms(): Farm[] {
  const s = useApp.getState();
  const me = s.users.find((u) => u.id === s.userId);
  if (!me) return [];
  return me.role === 'vet' ? [] : s.farms.filter((f) => me.farmIds.includes(f.id)); // a vet receives the breeder's alerts
}

function animalAlert(a: Animal, farm: Farm, param: 'estrus' | 'calving' | 'vaccine', level: 'watch' | 'critical' | 'normal', message: string, evidence: string, action: string, value = '—') {
  const s = useApp.getState();
  s.addAlert({ id: `${param}-${a.id}-${new Date().toISOString().slice(0, 10)}`, animalId: a.id, farmId: farm.id, date: new Date().toISOString(), level, param, value, message, evidence, action, read: false, source: 'real' });
}

export async function runChecks() {
  const s = useApp.getState();
  const farms = myFarms();
  if (!farms.length) return;

  if (due('weather', 3 * HOUR)) {
    mark('weather');
    for (const f of farms) fetchWeather(f).then((w) => checkHeat(f, w)).catch(() => {});
  }

  if (due('vaccines', 12 * HOUR)) {
    mark('vaccines');
    for (const a of s.animals.filter((x) => !x.archived && farms.some((f) => f.id === x.farmId))) {
      const late = vaccinePlan(a).filter((l) => l.status === 'overdue' || l.status === 'missing' || (l.status === 'soon' && l.days <= 7));
      if (!late.length) continue;
      const farm = farms.find((f) => f.id === a.farmId)!;
      animalAlert(a, farm, 'vaccine', late.some((l) => l.status === 'overdue') ? 'watch' : 'normal',
        k('alert.msg.vaccine', { v: late.map((l) => l.rule.name[s.settings.lang]).join(', ') }), k('alert.ev.vaccine', { n: late.length }), 'alert.act.vaccine');
    }
  }

  if (due('repro', 0.25 * HOUR)) {
    mark('repro');
    for (const a of s.animals.filter((x) => !x.archived && x.deviceId && x.sex === 'F' && farms.some((f) => f.id === x.farmId))) {
      const farm = farms.find((f) => f.id === a.farmId)!;
      reproSeries(a).then((series) => {
        const e = detectEstrus(a, series);
        if (e.state === 'heat' && e.windowStart && e.windowEnd) {
          const fmt = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          animalAlert(a, farm, 'estrus', 'watch', k('alert.msg.estrus', { r: e.ratio.toFixed(1) }), k('alert.ev.estrus', { a: fmt(e.windowStart), b: fmt(e.windowEnd) }), 'alert.act.estrus', `×${e.ratio.toFixed(1)}`);
        }
        const c = detectCalving(a, series);
        if (c.state === 'imminent') animalAlert(a, farm, 'calving', 'critical', k('alert.msg.calving'), k('alert.ev.calving', { d: c.drop.toFixed(1) }), 'alert.act.calving', `−${c.drop.toFixed(1)} °C`);
      }).catch(() => {});
    }
  }

  if (due('epidemic', 6 * HOUR)) {
    mark('epidemic');
    loadEpidemic().then((rows) => {
      for (const f of farms) {
        const w = rows.find((r) => r.wilaya.toLowerCase() === f.wilaya.toLowerCase());
        if (w && isOutbreak(w)) farmAlert(f, 'epidemic', 'watch', k('alert.msg.epidemic', { w: w.wilaya, n: w.farms }), k('alert.ev.epidemic', { c: w.cases }), 'alert.act.epidemic', { value: `${w.farms}` });
      }
    }).catch(() => {});
  }
}

export function usePeriodicChecks(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const first = setTimeout(() => { runChecks().catch(() => {}); }, 4000);
    const id = setInterval(() => { runChecks().catch(() => {}); }, 60000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [enabled]);
}
