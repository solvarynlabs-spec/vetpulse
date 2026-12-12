// What a breeder and their vets share, through the server:
//  • the vet receives the herd, the stations, the alerts and the fires of the breeders who chose them;
//  • the breeder receives what the vet wrote in an animal's file, the consultations and the appointments;
//  • both receive each other's messages.
import { useEffect } from 'react';
import { translate } from '@/i18n';
import { SPECIES_DEFAULT_PHOTO } from '@/data/photos';
import { useApp } from '@/store';
import type { Alert, Animal, Appointment, Consultation, Device, Farm, FireEvent, Message, Role, Thresholds, User } from '@/types';
import { tk } from './alerts';
import { api, flushQueue, getToken, setToken, useSession } from './api';
import { notify } from './notify';
import { CODE_RE } from './station';

const POLL_MS = 8000;
const DAY = 864e5;

export interface Person { id: string; name: string; role?: Role; phone?: string | null; clinic?: string | null; wilaya?: string | null }
interface Shared {
  same?: boolean; v: string; people: Person[]; vetIds: string[];
  animals: (Animal & { thresholds?: Thresholds | null; mine?: boolean })[];
  consultations: Consultation[]; appointments: Appointment[];
  messages: { id: string; from: string; to: string; text?: string | null; image?: string | null; date: string }[];
  farms?: Farm[]; devices?: Pick<Device, 'id' | 'name' | 'mac' | 'model' | 'firmware' | 'solar' | 'animalId'>[]; alerts?: Alert[]; fires?: FireEvent[];
}

const person = (x: Person, role: Role, old?: User): User => ({
  email: '', passwordHash: '', verified: true, farmIds: [], createdAt: new Date().toISOString(), shared: true, ...old,
  id: x.id, name: x.name, role: x.role ?? role, phone: x.phone ?? undefined, clinic: x.clinic ?? undefined, wilaya: x.wilaya ?? undefined,
});

/** The single conversation between me and this person. */
export function openThread(other: Person, role: Role = 'vet', animalId?: string) {
  const s = useApp.getState();
  const me = s.userId!;
  if (!s.users.some((u) => u.id === other.id)) s.upsertUser(person(other, role));
  const found = s.threads.find((x) => x.members.includes(me) && x.members.includes(other.id));
  if (found) return found;
  const th = { id: `dm-${[me, other.id].sort().join('-')}`, members: [me, other.id], title: other.name, animalId };
  s.upsertThread(th);
  return th;
}

const byId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));
/** Received records replace mine, the others stay; `gone` says which records received earlier are no longer shared. */
function merge<T extends { id: string }>(mine: T[], got: T[], gone: (x: T) => boolean = () => false) {
  const ids = new Set(got.map((x) => x.id));
  return [...got, ...mine.filter((x) => !ids.has(x.id) && !gone(x))];
}

let version = '';
let forUser = '';

export async function pullShared() {
  const before = useApp.getState();
  const uid = before.userId;
  if (!uid) return;
  if (forUser !== uid) { forUser = uid; version = ''; }
  const first = !version;
  const r = await api<Shared>(`/shared?v=${version}`, { timeoutMs: 15000 });
  const s = useApp.getState();
  if (r.same || s.userId !== uid) return;
  const me = s.users.find((u) => u.id === uid);
  if (!me) return;
  const vet = me.role === 'vet';
  version = r.v;

  // ---- people
  const oldUsers = byId(s.users);
  const people = r.people.map((x) => {
    const u = person(x, vet ? 'breeder' : 'vet', oldUsers.get(x.id));
    return vet ? { ...u, farmIds: (r.farms ?? []).filter((f) => f.ownerId === x.id).map((f) => f.id) } : u;
  });
  const users = merge(s.users, people, (u) => !!u.shared && u.id !== uid);

  // ---- animals: a change made here and not sent yet, or made while the answer was on its way, wins over the received one
  const oldAnimals = byId(s.animals), atRequest = byId(before.animals);
  const thresholds = { ...s.thresholds };
  const animals: Animal[] = [];
  for (const { thresholds: th, mine: _mine, ...a } of r.animals) {
    const old = oldAnimals.get(a.id);
    if (!vet && !old) continue;
    if (old && (old !== atRequest.get(a.id) || s.syncQueue.some((op) => op.path.startsWith(`/animals/${a.id}`)))) { version = ''; animals.push(old); continue; }
    animals.push({ ...old, ...a, photo: (vet ? a.photo : old?.photo) ?? old?.photo ?? SPECIES_DEFAULT_PHOTO[a.species], deviceId: (vet ? a.deviceId : old?.deviceId) ?? undefined, shared: old ? old.shared : true });
    if (th) thresholds[a.id] = th;
  }
  const here = new Set(r.animals.map((a) => a.id));

  // ---- messages
  const oldMsgs = new Set(s.messages.map((m) => m.id));
  const fresh = r.messages.filter((m) => !oldMsgs.has(m.id));

  useApp.setState({
    users, thresholds, vetIds: r.vetIds,
    animals: vet ? merge(s.animals, animals, (a) => !!a.shared && !here.has(a.id)) : s.animals.map((a) => animals.find((x) => x.id === a.id) ?? a),
    consultations: merge(s.consultations, r.consultations.filter((c) => !s.syncQueue.some((op) => op.path === `/consultations/${c.id}`))),
    appointments: merge(s.appointments, r.appointments.filter((c) => !s.syncQueue.some((op) => op.path === `/appointments/${c.id}`))),
  });

  const t = (key: string, p?: Record<string, string | number>) => translate(s.settings.lang, key, p);
  if (fresh.length) {
    const msgs: Message[] = fresh.flatMap((m) => {
      const other = people.find((x) => x.id === (m.from === uid ? m.to : m.from));
      return other ? [{ id: m.id, threadId: openThread(other).id, from: m.from, text: m.text ?? undefined, image: m.image ?? undefined, date: m.date }] : [];
    });
    useApp.setState({ messages: [...useApp.getState().messages, ...msgs].sort((a, b) => a.date.localeCompare(b.date)) });
    const last = msgs.filter((m) => m.from !== uid && Date.now() - +new Date(m.date) < 10 * 60000).slice(-1)[0];
    if (last && s.settings.notif.push) notify(people.find((x) => x.id === last.from)?.name ?? t('msg.title'), last.text ?? '📷', 'normal', { threadId: last.threadId });
  }

  if (!vet) return;
  const farms = (r.farms ?? []).map((f) => ({ ...f, shared: byId(s.farms).get(f.id) ? byId(s.farms).get(f.id)!.shared : true }));
  const farmIds = new Set(farms.map((f) => f.id));
  const oldDevices = byId(s.devices);
  const devices: Device[] = (r.devices ?? []).map((d) => {
    const old = oldDevices.get(d.id);
    return { state: 'disconnected', battery: 0, sampleRateHz: 250, uploadEverySec: 10, sensors: [], source: 'real', shared: true, cloud: CODE_RE.test(d.id) ? d.id : undefined, ...old, ...d };
  });
  const devIds = new Set(devices.map((d) => d.id));
  const oldAlerts = byId(s.alerts);
  const news = (r.alerts ?? []).filter((a) => !oldAlerts.has(a.id)).map((a) => ({ ...a, photo: a.photo ?? undefined, read: false, shared: true }));
  useApp.setState({
    farms: merge(s.farms, farms, (f) => !!f.shared && !farmIds.has(f.id)),
    devices: merge(useApp.getState().devices, devices, (d) => !!d.shared && !devIds.has(d.id)),
    fires: merge(s.fires, r.fires ?? []),
    alerts: [...news, ...s.alerts.filter((a) => !a.shared || (a.farmId && farmIds.has(a.farmId)))].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 300),
  });
  // the phone rings for what has just happened, not for the history received at the first connection
  for (const al of news.filter((a) => Date.now() - +new Date(a.date) < (first ? 10 : 60) * 60000).slice(0, 3)) {
    const n = s.settings.notif;
    if (!n.push || !(al.level === 'critical' ? n.critical : al.level === 'watch' ? n.watch : n.normal)) continue;
    const farm = farms.find((f) => f.id === al.farmId);
    const who = animals.find((a) => a.id === al.animalId)?.name;
    notify(`${al.level === 'critical' ? '🔴' : al.level === 'watch' ? '🟠' : '🟢'} ${[who, farm?.name].filter(Boolean).join(' · ')} — ${t(`param.${al.param}`)}`, `${tk(t, al.message)} · ${t(al.action)}`, al.level, { alertId: al.id }, al.photo);
  }
}

/** Keeps both sides up to date while the app is open. */
export function useSharing(userId?: string) {
  useEffect(() => {
    if (!userId) return;
    version = '';
    let busy = false, ticks = 0;
    const tick = async () => {
      if (!getToken()) { if (++ticks > 1) useSession.setState({ expired: true }); return; } // the first time, it may still be loading
      if (busy) return;
      busy = true;
      try {
        const { checks } = useApp.getState();
        if (Date.now() - +new Date(checks.session ?? 0) > DAY) {
          setToken((await api<{ token: string }>('/auth/refresh', { method: 'POST' })).token);
          useApp.setState({ checks: { ...useApp.getState().checks, session: new Date().toISOString() } });
        }
        await pullShared();
      } catch { /* no network: next time */ } finally { busy = false; }
    };
    tick();
    const id = setInterval(tick, POLL_MS);
    return () => clearInterval(id);
  }, [userId]);
}

/** The breeder chooses this vet: the whole herd, its recent alerts and its stations are sent first. */
export async function chooseVet(v: Person) {
  const s = useApp.getState();
  const farms = s.farms.filter((f) => f.ownerId === s.userId);
  const mine = new Set(farms.map((f) => f.id));
  for (const f of farms) s.enqueue({ method: 'PUT', path: `/farms/${f.id}`, body: f });
  for (const a of s.animals.filter((x) => mine.has(x.farmId))) {
    s.enqueue({ method: 'PUT', path: `/animals/${a.id}`, body: a });
    for (const al of s.alerts.filter((x) => x.animalId === a.id && Date.now() - +new Date(x.date) < 7 * DAY).slice(0, 20)) s.enqueue({ method: 'POST', path: `/farms/${a.farmId}/alerts`, body: al });
  }
  await flushQueue();
  await api(`/me/vets/${v.id}`, { method: 'PUT' });
  if (!useApp.getState().users.some((u) => u.id === v.id)) s.upsertUser(person(v, 'vet'));
  useApp.setState({ vetIds: [...new Set([...useApp.getState().vetIds, v.id])] });
}

export async function removeVet(id: string) {
  await api(`/me/vets/${id}`, { method: 'DELETE' });
  useApp.setState({ vetIds: useApp.getState().vetIds.filter((x) => x !== id) });
}
