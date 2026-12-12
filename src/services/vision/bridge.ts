// Promise bridge between React screens and the hidden vision page.
export type VisionStatus = 'loading' | 'ready' | 'offline' | 'error';
export interface RawDetection { label: string; score: number; box: [number, number, number, number] }
export interface FireResult { ratio: number; core: number; texture: number; smoke: number; score: number; night: boolean; box: [number, number, number, number] | null }
export interface VisionResult {
  width: number; height: number;
  detections?: RawDetection[];
  fire?: FireResult;
  frames?: { t: number; detections: RawDetection[]; fire?: FireResult }[];
  metrics: { brightness: number; sharpness: number };
}

const senders: ((msg: object) => void)[] = [];
let status: VisionStatus = 'loading';
const listeners = new Set<(s: VisionStatus) => void>();
const pending = new Map<string, { resolve: (r: VisionResult) => void; reject: (e: Error) => void }>();

/** Several hosts may be mounted (monitoring tab + camera screen): the most recent one is used. */
export function registerSender(fn: (msg: object) => void) { senders.push(fn); return () => { const i = senders.lastIndexOf(fn); if (i >= 0) senders.splice(i, 1); }; }
export function setVisionStatus(s: VisionStatus) { status = s; listeners.forEach((l) => l(s)); }
export function getVisionStatus() { return status; }
export function onVisionStatus(l: (s: VisionStatus) => void) { listeners.add(l); return () => { listeners.delete(l); }; }

export function handleVisionMessage(m: { type: string; id?: string; status?: VisionStatus; error?: string } & Partial<VisionResult>) {
  if (m.type === 'status' && m.status) setVisionStatus(m.status);
  if (m.type === 'result' && m.id && pending.has(m.id)) {
    const p = pending.get(m.id)!;
    pending.delete(m.id);
    if (m.error) p.reject(new Error(m.error));
    else p.resolve(m as unknown as VisionResult);
  }
}

export function detect(src: string, kind: 'photo' | 'video', timeoutMs = 45000): Promise<VisionResult> {
  return new Promise((resolve, reject) => {
    const sender = senders[senders.length - 1];
    if (!sender) return reject(new Error('vision-not-mounted'));
    if (status !== 'ready') return reject(new Error(`model-${status}`));
    const id = Math.random().toString(36).slice(2);
    pending.set(id, { resolve, reject });
    sender({ type: 'detect', id, src, kind });
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('timeout')); } }, timeoutMs);
  });
}
