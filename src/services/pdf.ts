import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { router } from 'expo-router';
import { create } from 'zustand';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

const LOGO = `<svg width="40" height="40" viewBox="0 0 64 64"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#10B981"/><stop offset="1" stop-color="#047857"/></linearGradient></defs><rect width="64" height="64" rx="18" fill="url(#lg)"/><path d="M8 36 H20 L24 28 L30 46 L36 16 L41 36 H56" stroke="#fff" stroke-width="4.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function reportShell(title: string, body: string, opts: { rtl?: boolean; footer: string; subtitle?: string }) {
  const font = opts.rtl ? 'Cairo' : 'Inter';
  return `<!doctype html><html dir="${opts.rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Cairo:wght@400;600;700&display=swap" rel="stylesheet">
<style>
@page{size:A4;margin:14mm}
*{box-sizing:border-box}
body{font-family:${font},Arial,sans-serif;color:#0F172A;margin:0;overflow-x:hidden;padding:0 4px;font-size:11.5px;line-height:1.5;background:#fff}
.page{max-width:820px;margin:0 auto;padding:0 0 24px}
.cover{background:linear-gradient(135deg,#064E3B 0%,#047857 55%,#10B981 100%);color:#fff;border-radius:18px;padding:22px 24px;display:flex;justify-content:space-between;align-items:center;margin-bottom:18px}
.brand{display:flex;align-items:center;gap:12px}.brand b{font-size:22px;letter-spacing:-.5px}.brand b span{color:#A7F3D0}
.cover h1{font-size:19px;margin:0 0 2px;font-weight:800}.cover .sub{opacity:.85;font-size:11px}
.meta{font-size:10.5px;opacity:.9;text-align:end}
h2{font-size:14px;color:#064E3B;margin:22px 0 10px;display:flex;align-items:center;gap:8px}
h2:before{content:"";width:4px;height:16px;border-radius:2px;background:#10B981;display:inline-block}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:6px 0 4px}
.kpi{border:1px solid #E3EAE6;border-radius:14px;padding:12px 14px;background:#F8FBF9}
.kpi .v{font-size:22px;font-weight:800;letter-spacing:-.5px}.kpi .l{color:#52615A;font-size:10.5px}
.ok{color:#059669}.warn{color:#D97706}.crit{color:#DC2626}.info{color:#2563EB}
table{width:100%;table-layout:fixed;word-break:break-word;border-collapse:separate;border-spacing:0;margin:6px 0;border:1px solid #E3EAE6;border-radius:12px;overflow:hidden}
th{background:#F1F6F3;color:#334155;font-weight:600;font-size:10.5px;text-transform:uppercase;letter-spacing:.3px}
td,th{padding:8px 10px;text-align:${opts.rtl ? 'right' : 'left'};vertical-align:top;border-bottom:1px solid #EEF2F0}
tr:last-child td{border-bottom:0}tr:nth-child(even) td{background:#FBFCFB}
.badge{display:inline-block;padding:2px 9px;border-radius:99px;font-size:10px;font-weight:700}
.b-normal{background:#DDF5EA;color:#047857}.b-watch{background:#FEF3DC;color:#B45309}.b-critical{background:#FDE8E8;color:#B91C1C}
.chart{border:1px solid #E3EAE6;border-radius:14px;padding:10px 12px;margin:8px 0;background:#fff}
.chart .t{font-weight:600;font-size:11px;margin-bottom:4px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.sim{background:#EDE9FE;color:#5B21B6;padding:9px 12px;border-radius:10px;margin:0 0 12px;font-weight:600;font-size:10.5px}
.note{background:#FFFBEB;border:1px solid #FDE68A;color:#92400E;padding:10px 12px;border-radius:10px;margin-top:14px;font-size:10.5px}
.ft{margin-top:26px;border-top:1px solid #E3EAE6;padding-top:8px;color:#64748B;font-size:9.5px;display:flex;justify-content:space-between}
.sig{margin-top:40px;display:flex;justify-content:flex-end}.sig div{border-top:1px solid #0F172A;width:230px;text-align:center;padding-top:4px}
</style></head><body><div class="page">
<div class="cover"><div class="brand">${LOGO}<div><b>Vet<span>Pulse</span></b><div class="sub">${esc(opts.footer.split(' · ')[0])}</div></div></div>
<div class="meta"><h1>${esc(title)}</h1>${esc(opts.subtitle ?? '')}<br/>${new Date().toLocaleString()}</div></div>

${body}
<div class="ft"><span>${esc(opts.footer)}</span><span>VetPulse · ${new Date().getFullYear()}</span></div>
</div></body></html>`;
}

/** Inline SVG line chart for reports (with normal-range band and threshold). */
function svgLine(values: number[], o: { color?: string; max?: number; min?: number; limit?: number; height?: number; unit?: string } = {}) {
  const W = 360, H = o.height ?? 110, pad = 26;
  const v = values.filter(Number.isFinite);
  if (v.length < 2) return '';
  let lo = Math.min(...v, o.min ?? Infinity, o.limit ?? Infinity), hi = Math.max(...v, o.max ?? -Infinity, o.limit ?? -Infinity);
  const m = (hi - lo || 1) * 0.12; lo -= m; hi += m;
  const X = (i: number) => pad + (i / (v.length - 1)) * (W - pad - 6);
  const Y = (x: number) => 8 + (1 - (x - lo) / (hi - lo)) * (H - 22);
  const d = v.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(x).toFixed(1)}`).join('');
  const c = o.color ?? '#059669';
  const area = `${d}L${X(v.length - 1)},${H - 14}L${X(0)},${H - 14}Z`;
  const ticks = [lo + (hi - lo) * 0.2, (lo + hi) / 2, hi - (hi - lo) * 0.2];
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}">
${ticks.map((tv) => `<line x1="${pad}" x2="${W - 6}" y1="${Y(tv)}" y2="${Y(tv)}" stroke="#EEF2F0"/><text x="${pad - 4}" y="${Y(tv) + 3}" font-size="8" fill="#94A3B8" text-anchor="end">${tv.toFixed(tv < 50 ? 1 : 0)}</text>`).join('')}
${o.limit !== undefined ? `<line x1="${pad}" x2="${W - 6}" y1="${Y(o.limit)}" y2="${Y(o.limit)}" stroke="#DC2626" stroke-dasharray="4 3"/>` : ''}
<path d="${area}" fill="${c}" opacity=".12"/><path d="${d}" fill="none" stroke="${c}" stroke-width="1.8" stroke-linejoin="round"/>
<circle cx="${X(v.length - 1)}" cy="${Y(v[v.length - 1])}" r="3" fill="${c}"/>
<text x="${W - 6}" y="${H - 2}" font-size="8" fill="#94A3B8" text-anchor="end">${esc(o.unit ?? '')}</text></svg>`;
}

function svgBars(items: { label: string; value: number; color?: string }[], unit = '') {
  const W = 360, H = 120, max = Math.max(1, ...items.map((i) => i.value));
  const bw = Math.min(30, (W / items.length) * 0.55);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}">${items.map((it, i) => {
    const slot = W / items.length, h = ((H - 34) * it.value) / max, x = slot * i + (slot - bw) / 2;
    return `<rect x="${x}" y="${H - 18 - h}" width="${bw}" height="${Math.max(2, h)}" rx="5" fill="${it.color ?? '#059669'}"/><text x="${x + bw / 2}" y="${H - 22 - h}" font-size="8.5" fill="#475569" text-anchor="middle">${it.value.toFixed(it.value < 50 ? 1 : 0)}${unit}</text><text x="${x + bw / 2}" y="${H - 5}" font-size="8.5" fill="#64748B" text-anchor="middle">${esc(it.label)}</text>`;
  }).join('')}</svg>`;
}

export const html = {
  esc,
  table: (head: string[], rows: (string | number)[][]) => `<table><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${typeof c === 'string' && c.startsWith('<span class="badge') ? c : esc(c)}</td>`).join('')}</tr>`).join('')}</table>`,
  kpis: (items: { v: string | number; l: string; cls?: string }[]) => `<div class="kpis">${items.map((k) => `<div class="kpi"><div class="v ${k.cls ?? ''}">${esc(k.v)}</div><div class="l">${esc(k.l)}</div></div>`).join('')}</div>`,
  badge: (level: 'normal' | 'watch' | 'critical', label: string) => `<span class="badge b-${level}">${esc(label)}</span>`,
  chart: (title: string, values: number[], o: Parameters<typeof svgLine>[1] = {}) => `<div class="chart"><div class="t">${esc(title)}</div>${svgLine(values, o)}</div>`,
  bars: (title: string, items: { label: string; value: number; color?: string }[], unit = '') => `<div class="chart"><div class="t">${esc(title)}</div>${svgBars(items, unit)}</div>`,
  note: (text: string) => `<div class="note">${esc(text)}</div>`,
};

// ---------- in-app preview ----------
export const useReport = create<{ html: string; name: string; set: (h: string, n: string) => void }>()((set) => ({ html: '', name: 'rapport.pdf', set: (h, n) => set({ html: h, name: n }) }));

/** Opens the in-app preview; the user then exports, shares or prints from there. */
export async function exportPdf(htmlDoc: string, fileName: string) {
  useReport.getState().set(htmlDoc, fileName);
  router.push('/report-preview');
}

export async function exportPdfFile(htmlDoc: string, fileName: string) {
  if (Platform.OS === 'web') {
    await Print.printAsync({ html: htmlDoc });
    return;
  }
  const { uri } = await Print.printToFileAsync({ html: htmlDoc });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: fileName, UTI: 'com.adobe.pdf' });
}

export async function printPdf(htmlDoc: string) {
  await Print.printAsync({ html: htmlDoc });
}
