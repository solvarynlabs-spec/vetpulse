// Computer-vision pipeline — real models only.
//  1. Real mode + server configured: FastAPI /cv/analyze (YOLOv8 + OpenCV) when weights are loaded.
//  2. Otherwise, on the phone: COCO-SSD (TensorFlow.js, MobileNet v2) detects cow / sheep / horse in the
//     photo or in frames sampled from the video; image quality and animal movement are measured from pixels.
// No simulated annotation is ever produced: if no model is available the analysis fails with a clear message.
import { Platform } from 'react-native';
import type { Animal, CvResult, Level } from '@/types';
import { useApp, uid } from '@/store';
import { translate } from '@/i18n';
import { getToken } from './api';
import { tk } from './alerts';
import { detect, type RawDetection } from './vision/bridge';

export const VISION_MODEL = 'COCO-SSD · TensorFlow.js (MobileNet v2)';
const LIVESTOCK = ['cow', 'sheep', 'horse'];
const SPECIES_CLASS: Record<string, string[]> = { cattle: ['cow'], sheep: ['sheep'], goat: ['sheep', 'cow', 'dog'], horse: ['horse'], other: LIVESTOCK };

export async function toDataUrl(uri: string, kind: 'photo' | 'video', base64?: string) {
  if (base64) return `data:image/jpeg;base64,${base64}`;
  if (uri.startsWith('data:')) return uri;
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    return await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob); });
  }
  const { File } = require('expo-file-system');
  const b64: string = await new File(uri).base64();
  return `data:${kind === 'video' ? 'video/mp4' : 'image/jpeg'};base64,${b64}`;
}

export async function analyzeImage(uri: string, w: number, h: number, kind: 'photo' | 'video', animal?: Animal, base64?: string): Promise<CvResult> {
  const s = useApp.getState();
  const t = (k: string, p?: Record<string, string | number>) => translate(s.settings.lang, k, p);

  // ---- 1. server model (YOLOv8) ----
  {
    try {
      const form = new FormData();
      const name = kind === 'video' ? 'capture.mp4' : 'capture.jpg';
      if (Platform.OS === 'web') form.append('file', await (await fetch(base64 ? `data:image/jpeg;base64,${base64}` : uri)).blob(), name); // a browser needs a real Blob
      else form.append('file', { uri, name, type: kind === 'video' ? 'video/mp4' : 'image/jpeg' } as unknown as Blob);
      if (animal) form.append('animal_id', animal.id);
      const res = await fetch(s.settings.apiUrl.replace(/\/$/, '') + '/cv/analyze', { method: 'POST', body: form, headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : undefined });
      if (res.ok) {
        const r = await res.json();
        const findings = (r.findings ?? []).map((f: { title: string; detail: string; level: Level }) => (r.i18n ? { ...f, title: t(f.title), detail: tk(t, f.detail) } : f));
        return { id: uid('cv'), animalId: animal?.id, date: new Date().toISOString(), uri, kind, width: w, height: h, model: r.model, detections: r.detections, keypoints: r.keypoints ?? [], findings };
      }
    } catch {}
  }

  // ---- 2. on-device model (COCO-SSD) ----
  const src = await toDataUrl(uri, kind, base64);
  const r = await detect(src, kind);
  const frames = r.frames ?? [{ t: 0, detections: r.detections ?? [] }];
  const best = (d: RawDetection[]) => d.filter((x) => LIVESTOCK.includes(x.label)).sort((a, b) => b.score - a.score)[0];
  const shown = kind === 'video' ? (frames.find((f) => best(f.detections))?.detections ?? []) : (r.detections ?? []);
  const main = best(shown);
  const findings: CvResult['findings'] = [];

  // detection & identification
  if (!main) {
    const others = shown.map((d) => d.label).filter((v, i, a) => a.indexOf(v) === i);
    findings.push({ title: t('cv.f.detect'), detail: others.length ? t('cv.f.noLivestockOthers', { list: others.join(', ') }) : t('cv.f.noLivestock'), level: 'watch' });
  } else {
    const count = shown.filter((d) => LIVESTOCK.includes(d.label) && d.score > 0.4).length;
    findings.push({ title: t('cv.f.detect'), detail: t('cv.f.detected', { label: t(`cv.class.${main.label}`), s: Math.round(main.score * 100), n: count }), level: 'normal' });
    if (animal) {
      const ok = (SPECIES_CLASS[animal.species] ?? LIVESTOCK).includes(main.label);
      findings.push({ title: t('cv.f.identity'), detail: ok ? t('cv.f.identityOk', { name: animal.name, sp: t(`species.${animal.species}`) }) : t('cv.f.identityKo', { name: animal.name, sp: t(`species.${animal.species}`), label: t(`cv.class.${main.label}`) }), level: ok ? 'normal' : 'watch' });
    }
    // posture / framing from the real bounding box geometry
    const ratio = (main.box[2] * (r.width || w)) / Math.max(1, main.box[3] * (r.height || h));
    const lying = ratio > 2.1 && main.box[3] < 0.45;
    findings.push({ title: t('cv.f.posture'), detail: lying ? t('cv.f.postureLying', { r: ratio.toFixed(2) }) : ratio > 1.15 ? t('cv.f.postureSide', { r: ratio.toFixed(2) }) : t('cv.f.postureFront', { r: ratio.toFixed(2) }), level: lying ? 'watch' : 'normal' });
  }

  // gait / mobility from video frames: displacement of the animal's box centre
  if (kind === 'video' && frames.length > 1) {
    const track = frames.map((f) => ({ t: f.t, b: best(f.detections) })).filter((x) => x.b);
    if (track.length >= 2) {
      let dist = 0;
      for (let i = 1; i < track.length; i++) {
        const a = track[i - 1].b!.box, b = track[i].b!.box;
        const bodyW = (a[2] + b[2]) / 2 || 1;
        dist += Math.hypot(b[0] + b[2] / 2 - (a[0] + a[2] / 2), b[1] + b[3] / 2 - (a[1] + a[3] / 2)) / bodyW;
      }
      const dt = Math.max(0.1, track[track.length - 1].t - track[0].t);
      const speed = dist / dt; // body lengths per second
      const level: Level = speed < 0.05 ? 'watch' : 'normal';
      findings.push({ title: t('cv.f.gait'), detail: t('cv.f.gaitReal', { v: speed.toFixed(2), n: track.length, f: frames.length }), level });
    } else findings.push({ title: t('cv.f.gait'), detail: t('cv.f.gaitNoTrack'), level: 'watch' });
  }

  // image quality (real pixel metrics)
  const { brightness, sharpness } = r.metrics;
  const qLevel: Level = brightness < 45 || sharpness < 120 ? 'watch' : 'normal';
  findings.push({ title: t('cv.f.quality'), detail: t('cv.f.qualityD', { b: brightness, s: sharpness }) + (brightness < 45 ? ' ' + t('cv.f.tooDark') : '') + (sharpness < 120 ? ' ' + t('cv.f.blurry') : ''), level: qLevel });

  return {
    id: uid('cv'), animalId: animal?.id, date: new Date().toISOString(), uri, kind,
    width: r.width || w, height: r.height || h, model: VISION_MODEL,
    detections: shown.filter((d) => d.score >= 0.35),
    keypoints: [],
    findings,
  };
}

export const visionErrorKey = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  if (m.includes('offline')) return 'cam.modelOffline';
  if (m.includes('loading') || m.includes('not-ready')) return 'cam.modelLoading';
  if (m.includes('decode')) return 'cam.decodeError';
  return 'cam.err';
};
