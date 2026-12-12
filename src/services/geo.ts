// Geofencing geometry: circular zones and drawn polygon fences (virtual fences).
import type { Geofence } from '@/types';

export type LatLng = { lat: number; lng: number };

/** Local equirectangular projection around a reference point (metres) — accurate at farm scale. */
function toXY(p: LatLng, ref: LatLng) {
  const k = Math.cos((ref.lat * Math.PI) / 180);
  return { x: (p.lng - ref.lng) * 111_320 * k, y: (p.lat - ref.lat) * 111_320 };
}

/** Ray-casting point-in-polygon test. */
export function pointInPolygon(pt: LatLng, poly: LatLng[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.lat > pt.lat) !== (b.lat > pt.lat) && pt.lng < ((b.lng - a.lng) * (pt.lat - a.lat)) / (b.lat - a.lat) + a.lng) inside = !inside;
  }
  return inside;
}

/** Distance (m) from a point to the polygon boundary. */
export function distanceToEdge(pt: LatLng, poly: LatLng[]) {
  const P = toXY(pt, pt);
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const A = toXY(poly[i], pt), B = toXY(poly[(i + 1) % poly.length], pt);
    const dx = B.x - A.x, dy = B.y - A.y;
    const t = Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.y - A.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(A.x + t * dx - P.x, A.y + t * dy - P.y));
  }
  return best;
}

/** Shoelace area (m²) and perimeter (m) of a polygon. */
export function polygonStats(poly: LatLng[]) {
  if (poly.length < 3) return { areaM2: 0, perimeterM: poly.length === 2 ? haversine(poly[0].lat, poly[0].lng, poly[1].lat, poly[1].lng) : 0 };
  const ref = poly[0];
  const xy = poly.map((p) => toXY(p, ref));
  let a = 0, per = 0;
  for (let i = 0; i < xy.length; i++) {
    const j = (i + 1) % xy.length;
    a += xy[i].x * xy[j].y - xy[j].x * xy[i].y;
    per += Math.hypot(xy[j].x - xy[i].x, xy[j].y - xy[i].y);
  }
  return { areaM2: Math.abs(a) / 2, perimeterM: per };
}

export function centroid(poly: LatLng[]): LatLng {
  return { lat: poly.reduce((s, p) => s + p.lat, 0) / poly.length, lng: poly.reduce((s, p) => s + p.lng, 0) / poly.length };
}

/** Metres outside the zone (0 when inside). */
export function outsideBy(g: Geofence, pt: LatLng) {
  if (g.shape === 'polygon' && g.points && g.points.length >= 3) return pointInPolygon(pt, g.points) ? 0 : distanceToEdge(pt, g.points);
  const d = haversine(g.lat, g.lng, pt.lat, pt.lng);
  return Math.max(0, d - g.radiusM);
}

export const isOutside = (g: Geofence, pt: LatLng) => outsideBy(g, pt) > 0;

export const fmtArea = (m2: number) => (m2 >= 10_000 ? `${(m2 / 10_000).toFixed(2)} ha` : `${Math.round(m2)} m²`);

/** Great-circle distance in metres. */
export function haversine(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371000, r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
