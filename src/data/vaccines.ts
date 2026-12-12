// Indicative vaccination calendar for Algeria, built on the national campaigns run by the Direction des Services
// Vétérinaires (FMD, sheep pox, PPR, rabies, lumpy skin disease) and usual practice for the other diseases.
// Always to be confirmed with the farm's veterinarian / the wilaya veterinary inspection (doses, campaigns, zones).
import type { Animal, Lang, Species } from '@/types';

type L3 = Record<Lang, string>;
export interface VaccineRule {
  id: string; name: L3; species: Species[]; match: string[];
  firstAgeMonths: number; boosterDays?: number; everyDays?: number; once?: boolean; femalesOnly?: boolean; campaign?: boolean; note: L3;
  /** only in at-risk areas / on the vet's advice: followed once a first dose is recorded */
  optional?: boolean;
}

export const VACCINES: VaccineRule[] = [
  { id: 'fmd', name: { fr: 'Fièvre aphteuse', en: 'Foot-and-mouth disease', ar: 'الحمى القلاعية' }, species: ['cattle', 'sheep', 'goat'], match: ['aphteuse', 'fmd', 'قلاعية'],
    firstAgeMonths: 4, boosterDays: 30, everyDays: 365, campaign: true,
    note: { fr: 'Campagne nationale DSV — vaccination obligatoire.', en: 'National veterinary services campaign — compulsory.', ar: 'حملة وطنية للمصالح البيطرية — إجبارية.' } },
  { id: 'lsd', name: { fr: 'Dermatose nodulaire contagieuse', en: 'Lumpy skin disease', ar: 'الجلد العقدي' }, species: ['cattle'], match: ['dermatose', 'lsd', 'عقدي'],
    firstAgeMonths: 6, everyDays: 365, campaign: true,
    note: { fr: 'Campagne nationale dans les zones à risque.', en: 'National campaign in at-risk areas.', ar: 'حملة وطنية في المناطق المعرضة.' } },
  { id: 'blackleg', name: { fr: 'Charbon symptomatique', en: 'Blackleg', ar: 'الفحم العرضي' }, species: ['cattle'], match: ['charbon', 'blackleg'],
    firstAgeMonths: 6, everyDays: 365, optional: true, note: { fr: 'Avant la mise à l’herbe.', en: 'Before turning out to pasture.', ar: 'قبل الخروج إلى المرعى.' } },
  { id: 'b19', name: { fr: 'Brucellose (B19)', en: 'Brucellosis (B19)', ar: 'الحمى المالطية (B19)' }, species: ['cattle'], match: ['b19', 'brucellose'],
    firstAgeMonths: 3, once: true, femalesOnly: true, note: { fr: 'Génisses de 3 à 8 mois, selon le programme de la wilaya.', en: 'Heifers 3–8 months, as per the wilaya programme.', ar: 'العجلات من 3 إلى 8 أشهر حسب برنامج الولاية.' } },
  { id: 'pox', name: { fr: 'Clavelée', en: 'Sheep pox', ar: 'جدري الأغنام' }, species: ['sheep'], match: ['clavel', 'pox', 'جدري'],
    firstAgeMonths: 3, everyDays: 365, campaign: true, note: { fr: 'Campagne nationale annuelle.', en: 'Annual national campaign.', ar: 'حملة وطنية سنوية.' } },
  { id: 'ppr', name: { fr: 'Peste des petits ruminants', en: 'Peste des petits ruminants', ar: 'طاعون المجترات الصغيرة' }, species: ['sheep', 'goat'], match: ['ppr', 'peste', 'طاعون'],
    firstAgeMonths: 3, everyDays: 1095, campaign: true, note: { fr: 'Immunité d’environ 3 ans ; campagnes nationales.', en: 'About 3 years of immunity; national campaigns.', ar: 'مناعة حوالي 3 سنوات؛ حملات وطنية.' } },
  { id: 'entero', name: { fr: 'Entérotoxémie', en: 'Enterotoxaemia', ar: 'التسمم المعوي' }, species: ['sheep', 'goat'], match: ['entéro', 'entero', 'تسمم'],
    firstAgeMonths: 1, boosterDays: 30, everyDays: 180, note: { fr: 'Rappel avant les changements d’alimentation.', en: 'Booster before feed changes.', ar: 'جرعة تذكيرية قبل تغيير العلف.' } },
  { id: 'rev1', name: { fr: 'Brucellose (Rev-1)', en: 'Brucellosis (Rev-1)', ar: 'الحمى المالطية (Rev-1)' }, species: ['sheep', 'goat'], match: ['rev-1', 'rev1'],
    firstAgeMonths: 3, once: true, femalesOnly: true, note: { fr: 'Jeunes femelles de 3 à 6 mois.', en: 'Young females aged 3–6 months.', ar: 'الإناث الصغيرة من 3 إلى 6 أشهر.' } },
  { id: 'flu', name: { fr: 'Grippe équine', en: 'Equine influenza', ar: 'أنفلونزا الخيول' }, species: ['horse'], match: ['grippe', 'influenza'],
    firstAgeMonths: 6, boosterDays: 30, everyDays: 365, note: { fr: 'Rappel annuel (6 mois pour les chevaux de compétition).', en: 'Yearly booster (6 months for competition horses).', ar: 'جرعة سنوية (6 أشهر لخيول المنافسة).' } },
  { id: 'tetanus', name: { fr: 'Tétanos', en: 'Tetanus', ar: 'الكزاز' }, species: ['horse'], match: ['tétanos', 'tetanos', 'tetanus'],
    firstAgeMonths: 6, boosterDays: 30, everyDays: 730, note: { fr: 'Rappel tous les 2 ans.', en: 'Booster every 2 years.', ar: 'جرعة تذكيرية كل سنتين.' } },
  { id: 'rabies', name: { fr: 'Rage', en: 'Rabies', ar: 'داء الكلب' }, species: ['horse', 'cattle'], match: ['rage', 'rabies', 'كلب'],
    firstAgeMonths: 6, everyDays: 365, optional: true, note: { fr: 'Zones à risque ; campagne DSV.', en: 'At-risk areas; DSV campaign.', ar: 'المناطق المعرضة؛ حملة المصالح البيطرية.' } },
];

export type VaxStatus = 'overdue' | 'missing' | 'soon' | 'ok' | 'done';
export interface VaxLine { rule: VaccineRule; last?: string; due?: string; status: VaxStatus; days: number }

const DAY = 864e5;

export function vaccinePlan(a: Animal, now = Date.now()): VaxLine[] {
  const birth = new Date(a.birthDate).getTime();
  const out: VaxLine[] = [];
  for (const rule of VACCINES) {
    if (!rule.species.includes(a.species) || (rule.femalesOnly && a.sex !== 'F')) continue;
    const doses = a.vaccinations.filter((v) => rule.match.some((m) => v.name.toLowerCase().includes(m))).sort((x, y) => +new Date(y.date) - +new Date(x.date));
    const last = doses[0];
    let due: number | undefined;
    if (!last) {
      if (rule.optional) continue; // at-risk areas only: shown once the vet has started it
      if (rule.once && (now - birth) / DAY > rule.firstAgeMonths * 30.4 + 240) continue; // window passed: not applicable any more
      const firstDue = birth + rule.firstAgeMonths * 30.4 * DAY;
      if (firstDue <= now) { out.push({ rule, status: 'missing', days: 0 }); continue; } // old enough, never vaccinated
      due = firstDue;
    } else if (rule.once) {
      out.push({ rule, last: last.date, status: 'done', days: 0 });
      continue;
    } else if (last.nextDue) due = new Date(last.nextDue).getTime();
    else if (doses.length === 1 && rule.boosterDays && (now - new Date(last.date).getTime()) / DAY < 365) due = new Date(last.date).getTime() + rule.boosterDays * DAY;
    else due = new Date(last.date).getTime() + (rule.everyDays ?? 365) * DAY;
    const days = Math.round((due - now) / DAY);
    out.push({ rule, last: last?.date, due: new Date(due).toISOString(), days, status: days < 0 ? 'overdue' : days <= 30 ? 'soon' : 'ok' });
  }
  const order: Record<VaxStatus, number> = { overdue: 0, missing: 1, soon: 2, ok: 3, done: 4 };
  return out.sort((x, y) => order[x.status] - order[y.status] || x.days - y.days);
}
