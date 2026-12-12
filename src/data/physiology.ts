import type { Species, Thresholds } from '@/types';

// Reference resting ranges for adult animals (veterinary textbook values, e.g. Merck Veterinary Manual).
// Used as default thresholds; the vet can override them per animal.
export const SPECIES_REF: Record<Species, { hr: [number, number]; temp: [number, number]; activityMin: number }> = {
  cattle: { hr: [48, 84], temp: [38.0, 39.3], activityMin: 25 },
  sheep: { hr: [70, 90], temp: [38.5, 39.9], activityMin: 25 },
  goat: { hr: [70, 90], temp: [38.5, 39.7], activityMin: 30 },
  horse: { hr: [28, 44], temp: [37.5, 38.5], activityMin: 20 },
  other: { hr: [50, 100], temp: [38.0, 39.5], activityMin: 20 },
};

export function defaultThresholds(species: Species, ageMonths?: number): Thresholds {
  const r = SPECIES_REF[species];
  // Young animals have a higher heart rate: widen the upper bound for animals under 12 months.
  const young = ageMonths !== undefined && ageMonths < 12;
  return {
    hrMin: r.hr[0],
    hrMax: young ? Math.round(r.hr[1] * 1.35) : r.hr[1],
    tempMin: r.temp[0],
    tempMax: r.temp[1] + (young ? 0.2 : 0),
    activityMin: r.activityMin,
    asymmetryMax: 12,
    restMaxMin: species === 'cattle' ? 840 : 720,
  };
}

export function ageMonths(birthDate: string) {
  const b = new Date(birthDate).getTime();
  return Math.max(0, Math.floor((Date.now() - b) / (30.44 * 24 * 3600 * 1000)));
}
