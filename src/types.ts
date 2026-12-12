// Domain model shared by the app, the API client and the backend schema.
export type Species = 'cattle' | 'sheep' | 'goat' | 'horse' | 'other';
export type Sex = 'F' | 'M';
export type Level = 'normal' | 'watch' | 'critical';
export type Role = 'breeder' | 'vet';
/** every reading comes from a real device (there is no demo / simulated data any more) */
export type DataSource = 'real';
export type Lang = 'fr' | 'en' | 'ar';

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: Role;
  passwordHash: string;
  verified: boolean;
  farmIds: string[];
  clinic?: string;
  wilaya?: string;
  createdAt: string;
  /** received from the server (breeder or vet linked to this account), not created on this phone */
  shared?: boolean;
}

export interface Farm {
  id: string;
  name: string;
  wilaya: string;
  commune?: string;
  lat: number;
  lng: number;
  areaHa: number;
  types: Species[];
  buildings: string[];
  ownerId: string;
  /** gathering point used by the fire evacuation plan */
  assembly?: { lat: number; lng: number };
  shared?: boolean;
}

export interface Vaccination { id: string; name: string; date: string; nextDue?: string; vet?: string }
export interface Treatment { id: string; drug: string; dose: string; start: string; end?: string; reason: string; withdrawalDays?: number; status: 'active' | 'done' }
export interface MedicalEvent { id: string; date: string; title: string; notes?: string; vet?: string }
export interface Consultation {
  id: string;
  animalId: string;
  vetId: string;
  date: string;
  reason: string;
  diagnosis?: string;
  notes?: string;
  prescriptions: Prescription[];
  status: 'scheduled' | 'done' | 'cancelled';
  remote?: boolean;
}
export interface Prescription { drug: string; dose: string; frequency: string; durationDays: number; withdrawalDays?: number }

export interface Reproduction {
  status: 'open' | 'inseminated' | 'pregnant' | 'lactating' | 'dry' | 'n/a';
  lastHeat?: string;
  inseminationDate?: string;
  expectedBirth?: string;
  births?: number;
}

export interface Animal {
  id: string;
  tag: string; // official ear tag / national ID
  name: string;
  species: Species;
  breed: string;
  sex: Sex;
  birthDate: string;
  weightKg: number;
  photo: string;
  farmId: string;
  group?: string;
  allergies: string[];
  vaccinations: Vaccination[];
  treatments: Treatment[];
  history: MedicalEvent[];
  reproduction: Reproduction;
  deviceId?: string;
  archived?: boolean;
  createdAt: string;
  shared?: boolean;
}

export type DeviceState = 'connected' | 'disconnected' | 'scanning' | 'error' | 'connecting';
export interface SensorStatus { key: SensorKey; ok: boolean; lastCalibrated?: string; offset?: number }
export type SensorKey = 'ecg' | 'temp' | 'imu' | 'pressure' | 'gps';

export interface Device {
  id: string;
  name: string;
  mac: string;
  model: 'VP-Collar' | 'VP-Leg' | 'VP-Patch' | 'VP-Station';
  firmware: string;
  animalId?: string;
  state: DeviceState;
  battery: number;
  solar: boolean;
  charging?: boolean;
  lastSync?: string;
  sampleRateHz: number;
  uploadEverySec: number;
  sensors: SensorStatus[];
  source: DataSource;
  ip?: string; // address on the farm Wi-Fi
  cloud?: string; // station code when it is read through the server (any network)
  ssid?: string;
  shared?: boolean;
}

export interface Reading {
  t: number;
  hr: number; // bpm
  temp: number; // °C
  activity: number; // 0..100 index
  steps: number;
  accel: [number, number, number]; // g
  gyro: [number, number, number]; // deg/s
  pressure: [number, number, number, number]; // % load per limb FL FR RL RR
  restMin: number; // cumulated rest today
  distanceM: number; // today
  lat: number;
  lng: number;
  source: DataSource;
  /** measured by the station: temp is the infrared SKIN temperature; activity, steps, limb load, accel and gyro do not exist */
  station?: boolean;
}

export interface Thresholds {
  hrMin: number; hrMax: number;
  tempMin: number; tempMax: number;
  activityMin: number;
  asymmetryMax: number; // % limb load asymmetry
  restMaxMin: number;
}

export interface Alert {
  id: string;
  animalId: string;
  date: string;
  level: Level;
  param: 'hr' | 'temp' | 'activity' | 'gait' | 'geofence' | 'battery' | 'device' | 'rest'
    | 'fire' | 'intrusion' | 'predator' | 'theft' | 'heatwave' | 'estrus' | 'calving' | 'vaccine' | 'epidemic';
  /** farm-level alerts (fire, heatwave, intrusion…) have animalId = "farm:<farmId>" */
  farmId?: string;
  photo?: string;
  value: string;
  message: string;
  evidence: string;
  action: string;
  read: boolean;
  source: DataSource;
  shared?: boolean;
}

export interface Appointment { id: string; animalId: string; vetId: string; farmId: string; date: string; reason: string; status: 'planned' | 'done' | 'cancelled' }

export interface Message { id: string; threadId: string; from: string; text?: string; image?: string; audio?: string; audioSec?: number; date: string }
export interface Thread { id: string; members: string[]; title: string; animalId?: string }

export interface Geofence { id: string; farmId: string; name: string; lat: number; lng: number; radiusM: number; active: boolean; shape?: 'circle' | 'polygon'; points?: { lat: number; lng: number }[] }

export interface CvResult {
  id: string;
  animalId?: string;
  date: string;
  uri: string;
  kind: 'photo' | 'video';
  width: number;
  height: number;
  model: string;
  detections: { label: string; score: number; box: [number, number, number, number] }[]; // normalized x,y,w,h
  keypoints: { name: string; x: number; y: number }[];
  findings: { title: string; detail: string; level: Level }[];
  /** fire, smoke, intruder… seen on the image (undefined: analysis older than this feature) */
  dangers?: { title: string; detail: string; level: Level; fireScore?: number }[];
  /** visible signs of disease; null = not examined, see healthError */
  health?: PhotoHealth | null;
  healthError?: string;
}

export interface PhotoHealth {
  animal: boolean; usable: boolean; level: Level; summary: string;
  signs: { part: string; seen: string; level: Level }[];
  possible: { name: string; why: string; contagious: boolean }[];
  dangers: { what: string; level: Level }[];
  advice: string[];
}

export interface ActivityLog { id: string; date: string; text: string }

export interface ChatMsg { id: string; role: 'user' | 'assistant'; text: string; image?: string; audio?: string; audioSec?: number; date: string; animalId?: string; engine?: string }

/** A fire detected by the camera, inferred from the collars, or declared by the user. */
export interface FireEvent {
  id: string; farmId: string; lat: number; lng: number; date: string;
  source: 'camera' | 'collars' | 'manual'; score: number; photo?: string; active: boolean;
}

export interface FinanceEntry {
  id: string; farmId: string; date: string; kind: 'income' | 'expense';
  category: 'milk' | 'sale' | 'feed' | 'vet' | 'drugs' | 'labour' | 'equipment' | 'other';
  amount: number; qty?: number; unit?: string; note?: string;
}

export interface SoukPrice {
  id: string; wilaya: string; species: Species; category: 'lamb' | 'ram' | 'ewe' | 'calf' | 'heifer' | 'cow' | 'bull' | 'goat' | 'kid' | 'horse';
  price: number; date: string; by?: string;
}

export interface WeatherDay { date: string; tmax: number; tmin: number; rhMax: number; thi: number; windMax: number; windDir: number }
export interface WeatherCache { farmId: string; fetchedAt: string; days: WeatherDay[]; windNow?: { speed: number; dir: number } }
