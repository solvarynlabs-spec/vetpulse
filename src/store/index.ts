import { Platform } from 'react-native';
import { getLocales } from 'expo-localization';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  ActivityLog, Alert, Animal, Appointment, ChatMsg, Consultation, CvResult, Device, Farm, FinanceEntry, FireEvent, Geofence, Lang, Message, Reading, Role, SoukPrice, Thread, Thresholds, User, WeatherCache,
} from '@/types';
import { ageMonths, defaultThresholds } from '@/data/physiology';

export const uid = (p = 'id') => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export interface Settings {
  lang: Lang;
  theme: 'system' | 'light' | 'dark';
  apiUrl: string;
  biometric: boolean;
  notif: { critical: boolean; watch: boolean; normal: boolean; push: boolean; sound: boolean; quietHours: boolean };
  privacy: { assistantAccess: boolean; analytics: boolean };
  plan: 'free' | 'pro' | 'coop' | 'enterprise';
  /** the server applies the limits of the plan (payment is open, and this account is a breeder) */
  limited?: boolean;
  /** SMS alerts for phones without Internet (sent by the server through an SMS gateway) */
  sms: { enabled: boolean; phone: string; criticalOnly: boolean };
  /** neighbours warned by SMS in case of fire */
  neighbours: string[];
  /** VetAssistant reads its answers aloud */
  voice: boolean;
  /** used to estimate the losses avoided thanks to early alerts (DA) */
  avgTreatmentCost: number;
}

export interface SyncOp { id: string; method: 'POST' | 'PUT' | 'DELETE'; path: string; body?: unknown; date: string; by?: string }

interface AppState {
  hydrated: boolean;
  onboarded: boolean;
  userId?: string;
  pendingVerify?: { email: string; code: string; sentAt: string; server?: boolean; emailSent?: boolean };
  settings: Settings;
  users: User[];
  farms: Farm[];
  animals: Animal[];
  devices: Device[];
  alerts: Alert[];
  appointments: Appointment[];
  consultations: Consultation[];
  threads: Thread[];
  messages: Message[];
  geofences: Geofence[];
  thresholds: Record<string, Thresholds>;
  cvResults: CvResult[];
  chat: ChatMsg[];
  activity: ActivityLog[];
  syncQueue: SyncOp[];
  fires: FireEvent[];
  finance: FinanceEntry[];
  souk: SoukPrice[];
  weather: Record<string, WeatherCache>;
  checks: Record<string, string>;
  /** vets chosen by the breeder: they receive the herd, the alerts and the measurements */
  vetIds: string[];

  set: (p: Partial<AppState>) => void;
  setSettings: (p: Partial<Settings>) => void;
  log: (text: string) => void;
  enqueue: (op: Omit<SyncOp, 'id' | 'date'>) => void;

  upsertUser: (u: User) => void;
  upsertFarm: (f: Farm) => void;
  removeFarm: (id: string) => void;
  upsertAnimal: (a: Animal) => void;
  archiveAnimal: (id: string, archived: boolean) => void;
  upsertDevice: (d: Device) => void;
  patchDevice: (id: string, p: Partial<Device>) => void;
  pairDevice: (deviceId: string, animalId?: string) => void;
  addAlert: (a: Alert) => boolean;
  markAlert: (id: string, read: boolean) => void;
  markAllAlerts: () => void;
  upsertAppointment: (a: Appointment) => void;
  upsertConsultation: (c: Consultation) => void;
  sendMessage: (m: Message) => void;
  upsertThread: (t: Thread) => void;
  upsertGeofence: (g: Geofence) => void;
  removeGeofence: (id: string) => void;
  setThresholds: (animalId: string, th: Thresholds) => void;
  addCv: (r: CvResult) => void;
  addChat: (m: ChatMsg) => void;
  clearChat: () => void;
  addFire: (f: FireEvent) => void;
  resolveFire: (id: string) => void;
  addFinance: (e: FinanceEntry) => void;
  removeFinance: (id: string) => void;
  addSouk: (p: SoukPrice) => void;
}

/** First launch: Arabic or English when the phone uses it, otherwise French. */
function deviceLang(): Lang {
  const code = getLocales()[0]?.languageCode;
  return code === 'ar' || code === 'en' ? code : 'fr';
}

const defaultSettings: Settings = {
  lang: deviceLang(),
  theme: 'light',
  // hosted web app: the API is on the same address as the page
  // installed app: the hosted server; https page: the address it came from; local development: the API of this PC
  apiUrl: Platform.OS !== 'web' ? 'https://vetpulse-34w8.onrender.com' : typeof window !== 'undefined' && window.location?.protocol === 'https:' ? window.location.origin : 'http://localhost:8000',
  biometric: false,
  notif: { critical: true, watch: true, normal: false, push: true, sound: true, quietHours: false },
  privacy: { assistantAccess: true, analytics: false },
  plan: 'free',
  sms: { enabled: false, phone: '', criticalOnly: true },
  neighbours: [],
  voice: false,
  avgTreatmentCost: 15000,
};

/** A new install starts empty: everything comes from the user's account, farms and real collars. */
const emptyState = () => ({
  users: [] as User[],
  farms: [] as Farm[],
  animals: [] as Animal[],
  devices: [] as Device[],
  alerts: [] as Alert[],
  appointments: [] as Appointment[],
  consultations: [] as Consultation[],
  threads: [] as Thread[],
  messages: [] as Message[],
  geofences: [] as Geofence[],
  thresholds: {} as Record<string, Thresholds>,
  cvResults: [] as CvResult[],
  chat: [] as ChatMsg[],
  activity: [] as ActivityLog[],
  syncQueue: [] as SyncOp[],
  fires: [] as FireEvent[],
  finance: [] as FinanceEntry[],
  souk: [] as SoukPrice[],
  weather: {} as Record<string, WeatherCache>,
  checks: {} as Record<string, string>,
  vetIds: [] as string[],
});

const upsert = <T extends { id: string }>(arr: T[], item: T) => {
  const i = arr.findIndex((x) => x.id === item.id);
  if (i < 0) return [item, ...arr];
  const c = arr.slice();
  c[i] = item;
  return c;
};

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      onboarded: false,
      settings: defaultSettings,
      ...emptyState(),

      set: (p) => set(p),
      setSettings: (p) => set({ settings: { ...get().settings, ...p } }),
      log: (text) => set({ activity: [{ id: uid('log'), date: new Date().toISOString(), text }, ...get().activity].slice(0, 200) }),
      enqueue: (op) => {
        set({ syncQueue: [...get().syncQueue, { ...op, id: uid('op'), date: new Date().toISOString(), by: get().userId }] });
      },

      upsertUser: (u) => set({ users: upsert(get().users, u) }),
      upsertFarm: (f) => { set({ farms: upsert(get().farms, f) }); get().enqueue({ method: 'PUT', path: `/farms/${f.id}`, body: f }); },
      removeFarm: (id) => set({ farms: get().farms.filter((f) => f.id !== id) }),
      upsertAnimal: (a) => { set({ animals: upsert(get().animals, a) }); get().enqueue({ method: 'PUT', path: `/animals/${a.id}`, body: a }); },
      archiveAnimal: (id, archived) => {
        set({ animals: get().animals.map((a) => (a.id === id ? { ...a, archived } : a)) });
        get().enqueue({ method: 'PUT', path: `/animals/${id}/archive`, body: { archived } });
      },
      upsertDevice: (d) => { set({ devices: upsert(get().devices, d) }); get().enqueue({ method: 'PUT', path: `/devices/${d.id}`, body: d }); },
      patchDevice: (id, p) => set({ devices: get().devices.map((d) => (d.id === id ? { ...d, ...p } : d)) }),
      pairDevice: (deviceId, animalId) => {
        const animals = get().animals.map((a) => {
          if (a.deviceId === deviceId && a.id !== animalId) return { ...a, deviceId: undefined };
          if (a.id === animalId) return { ...a, deviceId };
          return a;
        });
        const devices = get().devices.map((d) => {
          if (d.id === deviceId) return { ...d, animalId };
          if (animalId && d.animalId === animalId) return { ...d, animalId: undefined };
          return d;
        });
        set({ animals, devices });
        get().enqueue({ method: 'PUT', path: `/devices/${deviceId}/pair`, body: { animalId } });
      },
      addAlert: (a) => {
        // de-duplicate: same animal + parameter within 30 minutes
        const recent = get().alerts.find((x) => x.animalId === a.animalId && x.param === a.param && Date.now() - new Date(x.date).getTime() < 30 * 60000);
        if (recent && (recent.level === a.level || (recent.level === 'critical' && a.level === 'watch'))) return false;
        set({ alerts: [a, ...get().alerts].slice(0, 300) });
        const farm = get().farms.find((f) => f.id === (a.farmId ?? get().animals.find((x) => x.id === a.animalId)?.farmId));
        if (farm && farm.ownerId === get().userId) get().enqueue({ method: 'POST', path: `/farms/${farm.id}/alerts`, body: a }); // for the vets chosen by the breeder
        return true;
      },
      markAlert: (id, read) => set({ alerts: get().alerts.map((a) => (a.id === id ? { ...a, read } : a)) }),
      markAllAlerts: () => set({ alerts: get().alerts.map((a) => ({ ...a, read: true })) }),
      upsertAppointment: (a) => { set({ appointments: upsert(get().appointments, a) }); get().enqueue({ method: 'PUT', path: `/appointments/${a.id}`, body: a }); },
      upsertConsultation: (c) => { set({ consultations: upsert(get().consultations, c) }); get().enqueue({ method: 'PUT', path: `/consultations/${c.id}`, body: c }); },
      sendMessage: (m) => { set({ messages: [...get().messages, m] }); const to = get().threads.find((x) => x.id === m.threadId)?.members.find((x) => x !== m.from); if (to) get().enqueue({ method: 'POST', path: '/messages', body: { id: m.id, to, text: m.text, image: m.image } }); },
      upsertThread: (t) => set({ threads: upsert(get().threads, t) }),
      upsertGeofence: (g) => set({ geofences: upsert(get().geofences, g) }),
      removeGeofence: (id) => set({ geofences: get().geofences.filter((g) => g.id !== id) }),
      setThresholds: (animalId, th) => { set({ thresholds: { ...get().thresholds, [animalId]: th } }); get().enqueue({ method: 'PUT', path: `/animals/${animalId}/thresholds`, body: th }); },
      addCv: (r) => set({ cvResults: [r, ...get().cvResults].slice(0, 100) }),
      addChat: (m) => set({ chat: [...get().chat, m].slice(-300) }),
      clearChat: () => set({ chat: [] }),
      addFire: (f) => { set({ fires: [f, ...get().fires.filter((x) => x.id !== f.id)].slice(0, 50) }); get().enqueue({ method: 'POST', path: '/fires', body: f }); },
      resolveFire: (id) => set({ fires: get().fires.map((f) => (f.id === id ? { ...f, active: false } : f)) }),
      addFinance: (e) => { set({ finance: [e, ...get().finance] }); get().enqueue({ method: 'PUT', path: `/finance/${e.id}`, body: e }); },
      removeFinance: (id) => set({ finance: get().finance.filter((e) => e.id !== id) }),
      addSouk: (p) => { set({ souk: [p, ...get().souk] }); get().enqueue({ method: 'POST', path: '/souk/prices', body: p }); },
    }),
    {
      name: 'vetpulse-store-v1',
      version: 8,
      storage: createJSONStorage(() => AsyncStorage),
      migrate: (persisted, version) => {
        const st = persisted as AppState;
        if (version < 8 && st) {
          // demo mode removed: drop every demo / simulated record and keep only the user's real data
          type Rec = { demo?: boolean; source?: string; id?: string; animalId?: string; farmId?: string };
          const real = <T,>(xs: T[] | undefined) => (xs ?? []).filter((x) => !(x as Rec).demo && (x as Rec).source !== 'sim');
          const raw = st as unknown as Record<string, unknown>;
          st.users = real(st.users);
          st.farms = real(st.farms);
          st.animals = real(st.animals).map((a) => { const { scenario: _s, ...rest } = a as typeof a & { scenario?: string }; return rest as typeof a; });
          st.devices = real(st.devices);
          const animalIds = new Set(st.animals.map((a) => a.id));
          const farmIds = new Set(st.farms.map((f) => f.id));
          st.alerts = real(st.alerts).filter((a) => animalIds.has(a.animalId) || (a.farmId != null && farmIds.has(a.farmId)));
          st.appointments = real(st.appointments).filter((a) => animalIds.has(a.animalId));
          st.consultations = real(st.consultations).filter((c) => animalIds.has(c.animalId));
          st.geofences = real(st.geofences).filter((g) => farmIds.has(g.farmId));
          st.threads = real(st.threads).filter((t) => t.members.every((m) => st.users.some((u) => u.id === m)));
          st.messages = real(st.messages).filter((m) => st.threads.some((t) => t.id === m.threadId));
          st.fires = real(st.fires).filter((f) => farmIds.has(f.farmId));
          st.finance = real(st.finance).filter((e) => farmIds.has(e.farmId));
          st.souk = real(st.souk);
          st.cvResults = (st.cvResults ?? []).filter((r) => !r.animalId || animalIds.has(r.animalId));
          st.chat = [];
          st.weather = {};
          st.checks = {};
          st.fires = st.fires ?? [];
          if (st.userId && !st.users.some((u) => u.id === st.userId)) st.userId = undefined; // was a demo account
          const { dataMode: _m, mqttUrl: _q, ...settings } = (st.settings ?? {}) as Settings & { dataMode?: string; mqttUrl?: string };
          st.settings = { ...defaultSettings, ...settings };
          delete raw.pendingVerify;
        }
        return st;
      },
      partialize: (s) => {
        const { hydrated, ...rest } = s;
        return rest as unknown as AppState;
      },
      onRehydrateStorage: () => (state) => {
        if (state) state.set({ hydrated: true });
        else useApp.setState({ hydrated: true });
      },
    },
  ),
);

// ---------- selectors ----------
export const useCurrentUser = () => useApp((s) => s.users.find((u) => u.id === s.userId));


export function useAnimals(includeArchived = false) {
  const animals = useApp((s) => s.animals);
  return animals.filter((a) => includeArchived || !a.archived);
}

export function thresholdsFor(a: Animal, map: Record<string, Thresholds>) {
  return map[a.id] ?? defaultThresholds(a.species, ageMonths(a.birthDate));
}

// ---------- live (non-persisted) telemetry ----------
interface LiveState {
  latest: Record<string, Reading>;
  buffer: Record<string, Reading[]>;
  push: (animalId: string, r: Reading) => void;
  clear: () => void;
}
export const useLive = create<LiveState>()((set, get) => ({
  latest: {},
  buffer: {},
  push: (animalId, r) => {
    const buf = get().buffer[animalId] ?? [];
    set({ latest: { ...get().latest, [animalId]: r }, buffer: { ...get().buffer, [animalId]: [...buf, r].slice(-180) } });
  },
  clear: () => set({ latest: {}, buffer: {} }),
}));

export function setRole(role: Role) {
  const s = useApp.getState();
  const u = s.users.find((x) => x.id === s.userId);
  if (u) s.upsertUser({ ...u, role });
}
