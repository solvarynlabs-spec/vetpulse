// VetPulse ML — real algorithms running on the phone, no server needed.
//  • Isolation Forest (Liu, Ting & Zhou 2008): unsupervised model TRAINED on each animal's own baseline,
//    then used to score recent multivariate readings (HR, temperature, activity, limb asymmetry, rest).
//  • Pan-Tompkins (1985): QRS detection on the ECG signal → heart rate, RR intervals, HRV (RMSSD), irregularity.
//  • CUSUM (Page 1954): detects a sustained drift (e.g. rising temperature) and when it started.

// ---------- seeded RNG (reproducible training) ----------
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}

// ---------- Isolation Forest ----------
type Node = { leaf: true; size: number } | { leaf: false; feat: number; split: number; left: Node; right: Node };

const EULER = 0.5772156649;
/** Average path length of an unsuccessful BST search — normalisation constant c(n). */
export const cFactor = (n: number) => (n <= 1 ? 0 : n === 2 ? 1 : 2 * (Math.log(n - 1) + EULER) - (2 * (n - 1)) / n);

export class IsolationForest {
  private trees: Node[] = [];
  private sample = 0;
  private nTrees: number;
  private sampleSize: number;
  private seed: number;
  constructor(nTrees = 100, sampleSize = 64, seed = 42) {
    this.nTrees = nTrees;
    this.sampleSize = sampleSize;
    this.seed = seed;
  }

  fit(X: number[][]) {
    const rand = rng(this.seed);
    this.sample = Math.min(this.sampleSize, X.length);
    const maxDepth = Math.ceil(Math.log2(Math.max(2, this.sample)));
    this.trees = [];
    for (let t = 0; t < this.nTrees; t++) {
      const idx: number[] = [];
      for (let i = 0; i < this.sample; i++) idx.push(Math.floor(rand() * X.length));
      this.trees.push(this.build(idx.map((i) => X[i]), 0, maxDepth, rand));
    }
    return this;
  }

  private build(X: number[][], depth: number, maxDepth: number, rand: () => number): Node {
    if (depth >= maxDepth || X.length <= 1) return { leaf: true, size: X.length };
    const dims = X[0].length;
    // pick a feature that actually varies in this node
    for (let attempt = 0; attempt < dims * 2; attempt++) {
      const feat = Math.floor(rand() * dims);
      let lo = Infinity, hi = -Infinity;
      for (const r of X) { if (r[feat] < lo) lo = r[feat]; if (r[feat] > hi) hi = r[feat]; }
      if (hi - lo < 1e-9) continue;
      const split = lo + rand() * (hi - lo);
      const L = X.filter((r) => r[feat] < split);
      const R = X.filter((r) => r[feat] >= split);
      return { leaf: false, feat, split, left: this.build(L, depth + 1, maxDepth, rand), right: this.build(R, depth + 1, maxDepth, rand) };
    }
    return { leaf: true, size: X.length };
  }

  private pathLength(x: number[], n: Node, depth: number): number {
    if (n.leaf) return depth + cFactor(n.size);
    return this.pathLength(x, x[n.feat] < n.split ? n.left : n.right, depth + 1);
  }

  /** Anomaly score in (0,1): ≈0.5 normal, > 0.6 suspicious, > 0.7 strongly anomalous. */
  score(x: number[]) {
    if (!this.trees.length) return 0.5;
    const mean = this.trees.reduce((s, t) => s + this.pathLength(x, t, 0), 0) / this.trees.length;
    return Math.pow(2, -mean / cFactor(this.sample));
  }
}

// ---------- Pan-Tompkins QRS detector ----------
export interface EcgResult { beats: number[]; hr: number; rr: number[]; rmssd: number; irregularity: number; quality: number }

export function panTompkins(sig: number[], fs: number): EcgResult {
  const n = sig.length;
  if (n < fs * 2) return { beats: [], hr: 0, rr: [], rmssd: 0, irregularity: 0, quality: 0 };
  // 1. band-pass (5–15 Hz) approximated by moving-average high-pass + low-pass
  const ma = (a: number[], w: number) => { const o = new Array(a.length).fill(0); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= w) s -= a[i - w]; o[i] = s / Math.min(i + 1, w); } return o; };
  const base = ma(sig, Math.round(fs * 0.2));
  const hp = sig.map((v, i) => v - base[i]);
  const bp = ma(hp, Math.max(2, Math.round(fs * 0.012)));
  // 2. derivative, 3. squaring, 4. moving-window integration (150 ms)
  const der = bp.map((v, i) => (i < 2 || i > n - 3 ? 0 : (2 * bp[i + 1] + bp[i + 2] - bp[i - 2] - 2 * bp[i - 1]) / 8));
  const sq = der.map((v) => v * v);
  const mwi = ma(sq, Math.round(fs * 0.15));
  // 5. adaptive threshold with 200 ms refractory period
  let spk = Math.max(...mwi.slice(0, fs * 2)) * 0.25;
  let npk = 0;
  const beats: number[] = [];
  const refractory = Math.round(fs * 0.2);
  for (let i = 1; i < n - 1; i++) {
    if (mwi[i] > mwi[i - 1] && mwi[i] >= mwi[i + 1]) {
      const thr = npk + 0.25 * (spk - npk);
      if (mwi[i] > thr && (!beats.length || i - beats[beats.length - 1] > refractory)) { beats.push(i); spk = 0.125 * mwi[i] + 0.875 * spk; }
      else npk = 0.125 * mwi[i] + 0.875 * npk;
    }
  }
  const rr = beats.slice(1).map((b, i) => (b - beats[i]) / fs);
  if (rr.length < 2) return { beats, hr: 0, rr, rmssd: 0, irregularity: 0, quality: 0.2 };
  const meanRR = rr.reduce((a, b) => a + b, 0) / rr.length;
  const diffs = rr.slice(1).map((v, i) => v - rr[i]);
  const rmssd = Math.sqrt(diffs.reduce((a, d) => a + d * d, 0) / Math.max(1, diffs.length)) * 1000;
  const sd = Math.sqrt(rr.reduce((a, v) => a + (v - meanRR) ** 2, 0) / rr.length);
  const plausible = rr.filter((v) => v > 0.25 && v < 3).length / rr.length;
  return { beats, hr: Math.round(60 / meanRR), rr, rmssd: Math.round(rmssd), irregularity: sd / meanRR, quality: plausible };
}

// ---------- CUSUM drift detector ----------
/** One-sided upper CUSUM. Returns the index where a sustained upward shift is confirmed (or -1). */
export function cusumUp(x: number[], mu: number, sigma: number, k = 0.5, h = 5) {
  let s = 0;
  let start = -1;
  for (let i = 0; i < x.length; i++) {
    const z = (x[i] - mu) / (sigma || 1e-6);
    const next = Math.max(0, s + z - k);
    if (s === 0 && next > 0) start = i;
    s = next;
    if (s > h) return start;
  }
  return -1;
}
export function cusumDown(x: number[], mu: number, sigma: number, k = 0.5, h = 5) {
  return cusumUp(x.map((v) => -v), -mu, sigma, k, h);
}
