// VetAssistant. Two engines:
//  1. Server (real mode, backend reachable): FastAPI /assistant/chat → LLM with the authorised animal record.
//  2. Offline (default): local knowledge base + the animal's live data. Works without Internet.
// Neither engine makes a diagnosis; both point to a veterinarian when warning signs are present.
import type { Animal, Lang, Reading, Thresholds } from '@/types';
import { DISEASE_SHORT, EMPATHY, INTENT, P, SYMPTOMS, detectReplyLang, fill, type ReplyLang } from './assistantText';
import { api } from './api';
import { useApp } from '@/store';

type L3 = Record<Lang, string>;
interface Disease { id: string; name: L3; species: Animal['species'][]; keys: string[]; info: L3; urgent: boolean }

// Diseases relevant to Algerian livestock (general information only).
const KB: Disease[] = [
  { id: 'fmd', name: { fr: 'Fièvre aphteuse', en: 'Foot-and-mouth disease', ar: 'الحمى القلاعية' }, species: ['cattle', 'sheep', 'goat'], urgent: true,
    keys: ['aphte', 'bave', 'salive', 'vésicule', 'boiterie', 'blister', 'drool', 'saliva', 'لعاب', 'تقرحات', 'قلاعية', 'fièvre aphteuse', 'fmd'],
    info: { fr: 'Maladie virale très contagieuse et à déclaration obligatoire en Algérie : fièvre, salivation abondante, vésicules sur la bouche, les pieds et les trayons, boiterie. Isoler immédiatement et prévenir le vétérinaire / les services vétérinaires de la wilaya.', en: 'Highly contagious notifiable viral disease in Algeria: fever, heavy drooling, blisters on mouth, feet and teats, lameness. Isolate at once and inform your vet / wilaya veterinary services.', ar: 'مرض فيروسي شديد العدوى وواجب التصريح في الجزائر: حمى، سيلان لعاب غزير، بثور في الفم والأقدام والحلمات، عرج. اعزل الحيوان فوراً وأبلغ الطبيب البيطري أو المصالح البيطرية للولاية.' } },
  { id: 'mastitis', name: { fr: 'Mammite', en: 'Mastitis', ar: 'التهاب الضرع' }, species: ['cattle', 'goat', 'sheep'], urgent: false,
    keys: ['mamelle', 'lait', 'grumeaux', 'trayon', 'quartier', 'udder', 'milk', 'clots', 'teat', 'ضرع', 'حليب', 'حلمة'],
    info: { fr: 'Inflammation de la mamelle : lait anormal (grumeaux, sang), quartier chaud ou dur, parfois fièvre. Un test CMT aide au dépistage ; le traitement antibiotique doit être prescrit par le vétérinaire (délais d\'attente sur le lait).', en: 'Udder inflammation: abnormal milk (clots, blood), hot or hard quarter, sometimes fever. A CMT test helps screening; antibiotics must be prescribed by the vet (milk withdrawal periods).', ar: 'التهاب الضرع: حليب غير طبيعي (تخثرات، دم)، ربع ساخن أو صلب، وأحياناً حمى. اختبار CMT يساعد في الكشف، والعلاج بالمضادات الحيوية يصفه البيطري فقط (فترة سحب الحليب).' } },
  { id: 'enterotox', name: { fr: 'Entérotoxémie', en: 'Enterotoxaemia', ar: 'التسمم المعوي' }, species: ['sheep', 'goat'], urgent: true,
    keys: ['mort subite', 'convulsion', 'diarrhée', 'ballonnement', 'sudden death', 'convulsions', 'diarrhoea', 'diarrhea', 'نفوق مفاجئ', 'تشنج', 'إسهال'],
    info: { fr: 'Intoxication par Clostridium perfringens, souvent après un changement brutal d\'alimentation : mort subite, convulsions, diarrhée. La vaccination régulière du troupeau est la meilleure prévention.', en: 'Clostridium perfringens toxaemia, often after an abrupt feed change: sudden death, convulsions, diarrhoea. Regular flock vaccination is the best prevention.', ar: 'تسمم بجراثيم المطثية الحاطمة، غالباً بعد تغيير مفاجئ في العلف: نفوق مفاجئ، تشنجات، إسهال. التلقيح المنتظم للقطيع هو أفضل وقاية.' } },
  { id: 'footrot', name: { fr: 'Piétin', en: 'Foot rot', ar: 'تعفن الحافر' }, species: ['sheep', 'goat', 'cattle'], urgent: false,
    keys: ['boite', 'boiterie', 'sabot', 'onglon', 'pied', 'odeur', 'lame', 'limp', 'hoof', 'foot', 'عرج', 'حافر', 'ظلف'],
    info: { fr: 'Infection du pied (onglons) : boiterie, odeur nauséabonde, décollement de la corne, aggravée par l\'humidité. Parage, pédiluve et traitement selon le vétérinaire. Le capteur d\'appui VetPulse aide à repérer l\'asymétrie tôt.', en: 'Hoof infection: lameness, foul smell, separation of the horn, worse in wet conditions. Trimming, footbath and treatment per your vet. VetPulse load sensors help spot asymmetry early.', ar: 'عدوى في الحافر: عرج، رائحة كريهة، انفصال القرن، تتفاقم مع الرطوبة. التقليم وحوض القدم والعلاج حسب البيطري. حساسات الضغط في VetPulse تساعد على كشف عدم التوازن مبكراً.' } },
  { id: 'colic', name: { fr: 'Coliques', en: 'Colic', ar: 'المغص' }, species: ['horse'], urgent: true,
    keys: ['colique', 'se roule', 'gratte', 'regarde son flanc', 'colic', 'rolling', 'pawing', 'مغص', 'يتدحرج', 'يخدش'],
    info: { fr: 'Douleur abdominale du cheval : grattage du sol, se roule, regarde ses flancs, sudation, fréquence cardiaque élevée (> 60 bpm = signe de gravité). Retirer la nourriture et appeler le vétérinaire en urgence.', en: 'Equine abdominal pain: pawing, rolling, looking at flanks, sweating, high heart rate (> 60 bpm is a severity sign). Remove feed and call the vet urgently.', ar: 'ألم بطني لدى الحصان: يخدش الأرض، يتدحرج، ينظر إلى خاصرته، تعرق، نبض مرتفع (أكثر من 60 نبضة دليل خطورة). أزل العلف واتصل بالبيطري فوراً.' } },
  { id: 'theileriosis', name: { fr: 'Theilériose', en: 'Theileriosis', ar: 'داء الثيليريا' }, species: ['cattle'], urgent: true,
    keys: ['tique', 'ganglion', 'anémie', 'muqueuses pâles', 'tick', 'lymph', 'anaemia', 'anemia', 'قراد', 'فقر الدم', 'عقد لمفاوية'],
    info: { fr: 'Maladie transmise par les tiques (fréquente l\'été en Algérie) : forte fièvre, ganglions gonflés, muqueuses pâles, chute de production. Lutte contre les tiques et traitement spécifique par le vétérinaire.', en: 'Tick-borne disease (common in Algerian summers): high fever, swollen lymph nodes, pale mucous membranes, production drop. Tick control and specific treatment by the vet.', ar: 'مرض ينقله القراد (شائع صيفاً في الجزائر): حمى شديدة، تضخم العقد اللمفاوية، شحوب الأغشية المخاطية، انخفاض الإنتاج. مكافحة القراد وعلاج خاص من البيطري.' } },
  { id: 'ppr', name: { fr: 'Peste des petits ruminants (PPR)', en: 'Peste des petits ruminants (PPR)', ar: 'طاعون المجترات الصغيرة' }, species: ['sheep', 'goat'], urgent: true,
    keys: ['jetage', 'toux', 'larmoiement', 'ulcères buccaux', 'nasal discharge', 'cough', 'سيلان أنفي', 'سعال', 'دموع'],
    info: { fr: 'Maladie virale à déclaration obligatoire : fièvre, jetage nasal, larmoiement, ulcères buccaux, diarrhée, toux. Isoler et alerter le vétérinaire.', en: 'Notifiable viral disease: fever, nasal discharge, watery eyes, mouth ulcers, diarrhoea, cough. Isolate and alert the vet.', ar: 'مرض فيروسي واجب التصريح: حمى، سيلان أنفي، دموع، تقرحات فموية، إسهال، سعال. اعزل الحيوان وأبلغ البيطري.' } },
  { id: 'brucellosis', name: { fr: 'Brucellose', en: 'Brucellosis', ar: 'الحمى المالطية' }, species: ['cattle', 'sheep', 'goat'], urgent: true,
    keys: ['avortement', 'avorté', 'rétention placentaire', 'abortion', 'retained placenta', 'إجهاض', 'احتباس المشيمة'],
    info: { fr: 'Zoonose réglementée (transmissible à l\'homme) : avortements en fin de gestation, rétention placentaire. Manipuler les avortons avec des gants et prévenir les services vétérinaires.', en: 'Regulated zoonosis (transmissible to humans): late abortions, retained placenta. Handle aborted material with gloves and inform veterinary services.', ar: 'مرض حيواني المصدر ينتقل للإنسان: إجهاض في آخر الحمل، احتباس المشيمة. تعامل مع الأجنة المجهضة بقفازات وأبلغ المصالح البيطرية.' } },
];

const tokensOf = (q: string) => new Set(q.split(/[^\p{L}\p{N}']+/u).filter(Boolean));
/** Short Latin words must match a whole word ("hi" ≠ "chien"); longer words, phrases and Arabic match anywhere. */
function hits(q: string, toks: Set<string>, words: string[]) {
  return words.filter((w) => (/[^a-z0-9']/.test(w) || w.length >= 5 ? q.includes(w) : toks.has(w))).length;
}

export interface AssistantContext { animal?: Animal; latest?: Reading; th?: Thresholds; lang: Lang; hasImage?: boolean; hasAudio?: boolean }

/** Offline engine: short, simple and human replies, in the user's language (French, English, Arabic or Algerian Darija). */
export function localAssistant(text: string, ctx: AssistantContext, rl: ReplyLang = detectReplyLang(text, ctx.lang)): string {
  const L = (k: string, p?: Record<string, string | number>) => fill(P[k][rl], p);
  const { animal: a, latest: r, th } = ctx;
  const q = text.toLowerCase().trim();
  const toks = tokensOf(q);
  if (ctx.hasAudio && !q) return L('audio');
  if (ctx.hasImage && !q) return L('image');

  const syms = SYMPTOMS.filter((s) => hits(q, toks, s.words) > 0);
  const wantsData = hits(q, toks, INTENT.data) > 0;
  const wantsPrev = hits(q, toks, INTENT.prevent) > 0;
  const wantsPrep = hits(q, toks, INTENT.prep) > 0;
  const diseases = KB
    .filter((d) => !a || d.species.includes(a.species))
    .map((d) => ({ d, n: hits(q, toks, d.keys) + hits(q, toks, DISEASE_SHORT[d.id].dzKeys) + (q.includes(d.name.fr.toLowerCase()) || q.includes(d.name.ar) ? 2 : 0) }))
    .filter((x) => x.n > 0)
    .sort((x, y) => y.n - x.n)
    .slice(0, 2);
  const sick = syms.length > 0 || diseases.length > 0;

  if (!sick && !wantsData && !wantsPrev && !wantsPrep) {
    if (hits(q, toks, INTENT.thanks)) return L('thanks');
    if (hits(q, toks, INTENT.greet)) return L('greet');
    if (ctx.hasImage) return L('image');
    return L('fallback');
  }

  const out: string[] = [];
  if (sick) out.push(EMPATHY[rl][text.length % EMPATHY[rl].length]);

  if (a && r && th && (wantsData || sick)) {
    out.push(L('dataLine', { name: a.name, temp: r.temp.toFixed(1), hr: r.hr, act: r.activity }));
    const asym = Math.abs(r.pressure[2] - r.pressure[3]) + Math.abs(r.pressure[0] - r.pressure[1]);
    const hot = r.temp > th.tempMax, fast = r.hr > th.hrMax, lame = asym > th.asymmetryMax;
    if (!hot && !fast && !lame) { if (wantsData) out.push(L('dataOk')); }
    else {
      if (hot) out.push(L('dataHot'));
      if (fast) out.push(L('dataHr'));
      if (lame) out.push(L('dataLame'));
      if (!sick) out.push(L('callVet'));
    }
  } else if (wantsData) out.push(L('pickAnimal'));

  for (const s of syms.slice(0, 2)) out.push(s.advice[rl]);

  if (diseases.length) {
    const name = (d: Disease) => (rl === 'dzl' || rl === 'dza' ? DISEASE_SHORT[d.id].nameDz[rl] : d.name[rl]);
    out.push(L('maybe') + '\n' + diseases.map(({ d }) => `• **${name(d)}** — ${DISEASE_SHORT[d.id].short[rl]}`).join('\n'));
  }

  if (wantsPrev) {
    out.push(L(`prev.${a?.species ?? 'other'}`));
    const due = a?.vaccinations.filter((v) => v.nextDue && new Date(v.nextDue).getTime() - Date.now() < 30 * 864e5) ?? [];
    if (due.length) out.push(L('dueSoon', { list: due.map((v) => v.name).join(', ') }));
  }

  if (wantsPrep) {
    if (a && r && !out.some((x) => x.startsWith(a.name))) out.push(L('dataLine', { name: a.name, temp: r.temp.toFixed(1), hr: r.hr, act: r.activity }));
    out.push(L('prep'));
  }

  if (sick) {
    const serious = syms.some((s) => s.id === 'abortion') || diseases.some(({ d, n }) => d.urgent && n >= 2);
    out.push(serious ? L('urgent') : L('callVet'));
    out.push(L('ask'));
  }
  return out.join('\n\n');
}

export async function askAssistant(text: string, ctx: AssistantContext & { image?: string }): Promise<{ text: string; engine: string; lang: ReplyLang; speech?: { text: string; lang: ReplyLang } }> {
  const s = useApp.getState();
  const rl = detectReplyLang(text, ctx.lang);
  {
    try {
      const res = await api<{ reply: string; engine: string }>('/assistant/chat', {
        method: 'POST',
        timeoutMs: 60000,
        json: {
          message: text,
          lang: rl,
          animal: s.settings.privacy.assistantAccess && ctx.animal ? { ...ctx.animal, photo: undefined } : null,
          latest: s.settings.privacy.assistantAccess ? ctx.latest : null,
          thresholds: ctx.th,
        },
      });
      return { text: res.reply, engine: res.engine, lang: rl, speech: { text: res.reply, lang: rl === 'dzl' ? 'fr' : rl } };
    } catch {
      // fall through to offline engine
    }
  }
  const reply = localAssistant(text, ctx, rl);
  await new Promise((res) => setTimeout(res, 450 + Math.min(1100, reply.length * 2))); // a human takes a moment to answer
  // Darija in Latin letters is spoken from its Arabic-script twin
  const speech = rl === 'dzl' ? { text: localAssistant(text, ctx, 'dza'), lang: 'dza' as ReplyLang } : { text: reply, lang: rl };
  return { text: reply, engine: 'offline', lang: rl, speech };
}
