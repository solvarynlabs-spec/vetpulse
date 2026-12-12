// VetAssistant conversational texts: short, simple, human. Five reply languages:
// fr, en, ar (Modern Standard Arabic) and Algerian Darija, in Latin script "arabizi" (dzl) or Arabic script (dza).
// The reply language follows the user's own message (Darija → Darija in the same script), else the app language.
import type { Animal, Lang } from '@/types';

export type ReplyLang = Lang | 'dzl' | 'dza';
type T5 = Record<ReplyLang, string>;

const ARABIC = /[؀-ۿ]/;
const DZ_LATIN = new Set(['wach', 'wech', 'wesh', 'kifach', 'kifech', 'kifah', 'ta3i', 'ta3ek', 'ta3ha', 'ta3ou', 'rahi', 'raho', 'rani', 'rak', 'makach', 'kayen', 'bezzaf', 'bzaf', 'chwiya', 'chwia', 'ndir', 'n3ml', '3andi', 'bgra', 'bagra', 'begra', 'lbgra', 'lbagra', 'skhouna', 's5ouna', 'sekhana', 's5ana', 'mlih', 'mli7', 'saha', 'sahit', 'yakel', 'takel', 'tekol', 'takol', 'matakelch', 'mayakelch', 'matekolch', 'labas', 'hamdoulah', 'hamdullah', 'barka', 'brk', 'khouya', 'khoya', 'khti', '3lach', 'mazal', 'lyoum', 'ghodwa', 'drk', 'dork', 'tbib', 'bitri', 'mrida', 'mrid', 'tal3a', 'ya3tik', 'y3tik', 'ghanem', 'ghnem', 'ma3za', 'mo3za', '3oud', 'kebch', 'na3ja', 't3arej', 'ya3rej', '3erja', 'shal', 'sehal', 'tkoh', 'ykoh', 'k7a', 'hlib', '7lib', 'l7lib', 'tay7et', 'tay7at', 'gerad', 'grad', 'nchouf', 'nchoufha', 'kach', 'ida', 'wla', 'wela', 'kima', 'bach', 'nta', 'nti', 'ana', 'hna']);
const DZ_ARABIC = ['واش', 'كيفاش', 'راهي', 'راهو', 'راني', 'راك', 'بزاف', 'شوية', 'ندير', 'ماكاش', 'كاين', 'تاعي', 'تاعك', 'تاعها', 'تاعو', 'سخونة', 'السخانة', 'ماراهيش', 'ماتاكلش', 'ماكلاتش', 'مايكلش', 'علاش', 'مازال', 'غدوة', 'درك', 'ضرك', 'تكح', 'تعرج', 'سهال', 'يعطيك', 'خويا', 'نتا', 'لاباس', 'كيما', 'بصح', 'برك', 'طيحت', 'البيطري تاع', 'ديرلها', 'نديرلها', 'معزتي', 'عودي', 'الحولي'];

const EN = new Set(['my', 'the', 'is', 'not', 'how', 'what', 'cow', 'sheep', 'goat', 'horse', 'eating', 'limping', 'fever', 'hello', 'hi', 'thanks', 'has', 'does', 'it', 'he', 'she', 'can', 'should', 'do', 'i']);
const FR = new Set(['ma', 'mon', 'mes', 'est', 'le', 'la', 'les', 'vache', 'mouton', 'brebis', 'chèvre', 'cheval', 'ne', 'pas', 'il', 'elle', 'que', 'faire', 'a', 'de', 'des', 'bonjour', 'merci', 'je', 'comment', 'quoi', 'plus']);

/** Language to answer in, from what the user wrote. */
export function detectReplyLang(text: string, appLang: Lang): ReplyLang {
  const s = text.toLowerCase();
  if (ARABIC.test(s)) return DZ_ARABIC.some((w) => s.includes(w)) ? 'dza' : 'ar';
  const words = s.split(/[^a-z0-9'àâäçéèêëîïôöùûü]+/).filter(Boolean);
  const arabizi = words.some((w) => /[a-z][379]|[379][a-z]/.test(w) && !/^\d+$/.test(w));
  const dzHits = words.filter((w) => DZ_LATIN.has(w)).length;
  if (dzHits >= 2 || (dzHits >= 1 && arabizi) || (arabizi && words.length <= 4)) return 'dzl';
  const en = words.filter((w) => EN.has(w)).length, fr = words.filter((w) => FR.has(w)).length;
  if (en >= 2 && en > fr) return 'en';
  if (fr >= 2 && fr > en) return 'fr';
  return appLang === 'ar' ? 'fr' : appLang;
}

export const isRtlReply = (l: ReplyLang) => l === 'ar' || l === 'dza';

export const fill = (s: string, p: Record<string, string | number> = {}) => s.replace(/\{(\w+)\}/g, (_, k) => String(p[k] ?? ''));
export const pick = <X,>(a: X[]) => a[Math.floor(Math.random() * a.length)];

export const P: Record<string, T5> = {
  greet: {
    fr: 'Salam 👋 Je suis là. Dites-moi en quelques mots ce qui ne va pas avec votre bête.',
    en: "Hi 👋 I'm here. Tell me in a few words what's wrong with your animal.",
    ar: 'أهلاً 👋 أنا هنا. قل لي باختصار ما الذي يحدث مع حيوانك.',
    dzl: 'Salam khouya 👋 Ana hna. Goulli wach bih l7ayawan ta3ek, b kelmtin.',
    dza: 'السلام خويا 👋 أنا هنا. قولّي واش بيه الحيوان تاعك، بكلمتين.',
  },
  thanks: {
    fr: 'Avec plaisir 🙏 Prenez soin de vous et de vos bêtes. Je reste là si besoin.',
    en: "You're welcome 🙏 Take care of yourself and your animals. I'm here if you need me.",
    ar: 'على الرحب والسعة 🙏 اعتنِ بنفسك وبحيواناتك. أنا هنا إن احتجت.',
    dzl: 'Bla mziya 🙏 Rabbi ychafiha. Ida s9sit 3la 7aja, ana hna.',
    dza: 'بلا مزية 🙏 ربي يشافيها. إذا سقسيت على حاجة، أنا هنا.',
  },
  pickAnimal: {
    fr: "Choisissez d'abord l'animal en haut de l'écran, et je regarde ses mesures tout de suite.",
    en: "Pick the animal at the top of the screen first, and I'll check its readings right away.",
    ar: 'اختر الحيوان في أعلى الشاشة أولاً، وسأطّلع على قياساته فوراً.',
    dzl: "Khayer l7ayawan lfoug f l'écran, w nchouf les mesures ta3ou drk.",
    dza: 'خيّر الحيوان لفوق في الشاشة، ونشوف القياسات تاعو درك.',
  },
  dataLine: {
    fr: '{name} : {temp} °C, cœur {hr} bpm, activité {act}/100.',
    en: '{name}: {temp} °C, heart {hr} bpm, activity {act}/100.',
    ar: '{name}: الحرارة {temp}°، النبض {hr}، النشاط {act}/100.',
    dzl: '{name}: s5ana {temp} °C, l9alb {hr} bpm, nachat {act}/100.',
    dza: '{name}: السخانة {temp}°، القلب {hr}، النشاط {act}/100.',
  },
  dataOk: {
    fr: "Tout est normal 👍 Rien d'inquiétant pour l'instant.",
    en: 'Everything looks normal 👍 Nothing worrying right now.',
    ar: 'كل شيء طبيعي 👍 لا شيء مقلق حالياً.',
    dzl: 'Kolech normal 👍 Ma kayen walou li y9al9.',
    dza: 'كلش نورمال 👍 ما كاين والو لي يقلق.',
  },
  dataHot: {
    fr: "Sa température est un peu haute 🌡️ Mettez-la à l'ombre avec de l'eau fraîche, et revérifiez dans 2 heures.",
    en: 'Its temperature is a bit high 🌡️ Keep it in the shade with fresh water and check again in 2 hours.',
    ar: 'حرارته مرتفعة قليلاً 🌡️ ضعه في الظل مع ماء بارد، وأعد القياس بعد ساعتين.',
    dzl: 'S5ana ta3ha chwiya tal3a 🌡️ Dirha f dell m3a ma bared, w 3awed 9issha mba3d sa3tin.',
    dza: 'السخانة تاعها شوية طالعة 🌡️ ديرها في الظل مع ما بارد، وعاود قيسها من بعد ساعتين.',
  },
  dataHr: {
    fr: 'Son cœur bat un peu vite ❤️ Laissez-la au calme et surveillez.',
    en: 'Its heart is beating a bit fast ❤️ Keep it calm and watch it.',
    ar: 'قلبه ينبض بسرعة قليلاً ❤️ اتركه في هدوء وراقبه.',
    dzl: '9albha ydo9 chwiya bezzaf ❤️ Khalliha trayah w 3ass 3liha.',
    dza: 'قلبها يدق شوية بزاف ❤️ خليها ترتاح وعس عليها.',
  },
  dataLame: {
    fr: "Elle ne s'appuie pas bien sur ses pattes 🦶 Jetez un œil à ses sabots.",
    en: "It isn't putting even weight on its legs 🦶 Have a look at the hooves.",
    ar: 'لا يرتكز جيداً على قوائمه 🦶 افحص الحوافر.',
    dzl: 'Ma rahich tetkel mlih 3la rjelha 🦶 Chouf dfarha.',
    dza: 'ماراهيش تتكل مليح على رجليها 🦶 شوف ظفارها.',
  },
  callVet: {
    fr: "Si ça ne s'améliore pas d'ici demain, appelez le vétérinaire.",
    en: "If it doesn't get better by tomorrow, call the vet.",
    ar: 'إذا لم يتحسن حتى الغد، اتصل بالبيطري.',
    dzl: 'Ida ma t7assnetch 7atta l ghodwa, 3ayet l bitri.',
    dza: 'إذا ما تحسّنتش حتى لغدوة، عيّط للبيطري.',
  },
  urgent: {
    fr: "⚠️ Ça peut être grave : séparez-la des autres et appelez le vétérinaire aujourd'hui.",
    en: '⚠️ This could be serious: separate it from the others and call the vet today.',
    ar: '⚠️ قد يكون الأمر خطيراً: اعزله عن القطيع واتصل بالبيطري اليوم.',
    dzl: '⚠️ Momkin tkoun 7aja khatira: ferredha 3la l9a3 w 3ayet l bitri lyoum.',
    dza: '⚠️ ممكن تكون حاجة خطيرة: فرّدها على القطيع وعيّط للبيطري اليوم.',
  },
  maybe: { fr: 'Ça peut faire penser à :', en: 'It could be, for example:', ar: 'قد يكون مثلاً:', dzl: 'Momkin tkoun:', dza: 'ممكن تكون:' },
  ask: {
    fr: 'Depuis quand elle est comme ça ?',
    en: 'How long has it been like this?',
    ar: 'منذ متى وهو على هذه الحال؟',
    dzl: 'Mn waktach rahi hakda?',
    dza: 'من وقتاش راهي هكذا؟',
  },
  fallback: {
    fr: "Je n'ai pas bien compris 🙂 Dites-moi simplement : elle mange ? elle boite ? elle a de la fièvre ?",
    en: "I didn't quite get that 🙂 Just tell me: is it eating? limping? feverish?",
    ar: 'لم أفهم جيداً 🙂 قل لي ببساطة: هل يأكل؟ هل يعرج؟ هل عنده حمى؟',
    dzl: 'Ma fhemtekch mlih 🙂 Goulli berk: rahi takel? t3arej? fiha s5ouna?',
    dza: 'ما فهمتكش مليح 🙂 قولّي برك: راهي تاكل؟ تعرج؟ فيها السخونة؟',
  },
  image: {
    fr: 'Photo bien reçue 📷 Dites-moi aussi ce que vous voyez.',
    en: 'Got the photo 📷 Tell me what you see too.',
    ar: 'وصلتني الصورة 📷 أخبرني أيضاً بما تلاحظه.',
    dzl: 'Wsletni tsswira 📷 Goulli tani wach rak tchouf.',
    dza: 'وصلتني التصويرة 📷 قولّي تاني واش راك تشوف.',
  },
  audio: {
    fr: "Message vocal reçu 🎙️ Sans Internet je ne peux pas l'écouter, écrivez-moi en quelques mots.",
    en: "Voice note received 🎙️ Offline I can't listen to it, please type a few words.",
    ar: 'وصلتني الرسالة الصوتية 🎙️ بدون إنترنت لا أستطيع سماعها، اكتب لي باختصار.',
    dzl: 'Wsalni l vocal 🎙️ Bla internet ma n9derch nesma3, ktebli wach bih.',
    dza: 'وصلني الفوكال 🎙️ بلا أنترنت ما نقدرش نسمع، كتبلي واش بيه.',
  },
  prep: {
    fr: "Pour le vétérinaire, notez : depuis quand, s'il mange et boit, le lait, les médicaments déjà donnés. Une photo ou une vidéo aide beaucoup 📸",
    en: 'For the vet, note: since when, eating and drinking, milk, any drugs already given. A photo or video helps a lot 📸',
    ar: 'للبيطري، دوّن: منذ متى، هل يأكل ويشرب، الحليب، والأدوية التي أُعطيت. صورة أو فيديو يفيد كثيراً 📸',
    dzl: 'Bach tchouf l bitri, 7ader: mn waktach, rahi takel w tochrob wela la, l7lib, w dwa li 3titelha. Tsswira wela video t3awen bezzaf 📸',
    dza: 'باش تشوف البيطري، حضّر: من وقتاش، راهي تاكل وتشرب ولا لا، الحليب، والدوا لي عطيتلها. تصويرة ولا فيديو تعاون بزاف 📸',
  },
  dueSoon: { fr: 'Rappel : {list} à faire bientôt 💉', en: 'Reminder: {list} due soon 💉', ar: 'تذكير: {list} قريباً 💉', dzl: 'Ma tensach: {list} 9rib 💉', dza: 'ما تنساش: {list} قريب 💉' },
  'prev.cattle': {
    fr: "Pour les vaches : vaccin fièvre aphteuse à jour, chasse aux tiques l'été, traite propre, et parage des sabots 2 fois par an 🐄",
    en: 'For cows: keep the FMD vaccine up to date, fight ticks in summer, clean milking, and hoof trimming twice a year 🐄',
    ar: 'للأبقار: لقاح الحمى القلاعية في وقته، مكافحة القراد صيفاً، حلب نظيف، وتقليم الحوافر مرتين في السنة 🐄',
    dzl: "L lbgar: l9a7 ta3 l7ema l9ola3iya f wa9tou, na7i l gerad f sif, l7lib n9i, w 9os dfar marratin f l3am 🐄",
    dza: 'للبقر: لقاح الحمى القلاعية في وقتو، نحّي القراد في الصيف، الحليب نقي، وقص الظفار مرتين في العام 🐄',
  },
  'prev.sheep': {
    fr: "Pour les moutons : vaccins clavelée, entérotoxémie et PPR, changements d'aliment en douceur, et de l'ombre quand il fait chaud 🐑",
    en: 'For sheep: sheep pox, enterotoxaemia and PPR vaccines, gentle feed changes, and shade in the heat 🐑',
    ar: 'للأغنام: لقاحات الجدري والتسمم المعوي وطاعون المجترات، تغيير العلف بالتدريج، وظل في الحر 🐑',
    dzl: 'L ghanem: l9a7at ta3 jedri, tasamom w PPR, bedel l3alef b chwiya, w dell ki tkoun s5ana 🐑',
    dza: 'للغنم: لقاحات الجدري والتسمم وطاعون الغنم، بدّل العلف بالشوية، وظل كي تكون السخانة 🐑',
  },
  'prev.goat': {
    fr: 'Pour les chèvres : vaccin entérotoxémie, vermifuge au bon moment, traite propre et un abri sec 🐐',
    en: 'For goats: enterotoxaemia vaccine, sensible deworming, clean milking and a dry shelter 🐐',
    ar: 'للماعز: لقاح التسمم المعوي، دواء الديدان في وقته، حلب نظيف ومأوى جاف 🐐',
    dzl: 'L m3iz: l9a7 ta3 tasamom, dwa ta3 dod, l7lib n9i w blasa nachfa 🐐',
    dza: 'للمعيز: لقاح التسمم، دوا الدود، الحليب نقي وبلاصة ناشفة 🐐',
  },
  'prev.horse': {
    fr: "Pour les chevaux : vaccins grippe et tétanos chaque année, vermifuge, dents et sabots surveillés, et changements d'aliment lents 🐎",
    en: 'For horses: flu and tetanus vaccines every year, deworming, check teeth and hooves, and slow feed changes 🐎',
    ar: 'للخيول: لقاح الأنفلونزا والكزاز سنوياً، دواء الديدان، مراقبة الأسنان والحوافر، وتغيير العلف ببطء 🐎',
    dzl: 'L khil: l9a7 grippe w tétanos kol 3am, dwa dod, chouf snan w dfar, w bedel l3alef b chwiya 🐎',
    dza: 'للخيل: لقاح القريب والتيتانوس كل عام، دوا الدود، شوف السنان والظفار، وبدّل العلف بالشوية 🐎',
  },
  'prev.other': {
    fr: "Vaccins à jour, eau propre, bonne nourriture et un coup d'œil chaque jour : c'est la base 🌿",
    en: "Up-to-date vaccines, clean water, good feed and a daily look: that's the basics 🌿",
    ar: 'لقاحات في وقتها، ماء نظيف، علف جيد ونظرة كل يوم: هذا هو الأساس 🌿',
    dzl: 'L9a7at f wa9tha, ma n9i, makla mlih w chouf 3liha kol nhar: hadi hiya l2asas 🌿',
    dza: 'اللقاحات في وقتها، ما نقي، ماكلة مليحة وشوف عليها كل نهار: هادي هي الأساس 🌿',
  },
};

export const EMPATHY: Record<ReplyLang, string[]> = {
  fr: ['Je comprends, on va regarder ça ensemble.', "D'accord, voyons ça ensemble.", 'Ne vous inquiétez pas, on va voir ce qu’on peut faire.'],
  en: ["I understand, let's look at this together.", "Okay, let's go through it together.", "Don't worry, let's see what we can do."],
  ar: ['أفهمك، لنرَ ذلك معاً.', 'حسناً، لنتابع الأمر معاً.', 'لا تقلق، لنرَ ما يمكن فعله.'],
  dzl: ['Fhemtek, ma t9ele9ch, nchoufou m3a ba3d.', 'Saha, nchoufou m3a ba3d.', 'Ma tkhafch khouya, nchoufou wach ndirou.'],
  dza: ['فهمتك، ما تقلقش، نشوفو مع بعض.', 'صحّا، نشوفو مع بعض.', 'ما تخافش خويا، نشوفو واش نديرو.'],
};

/** Symptom groups: words in all five languages, and simple first steps. */
export const SYMPTOMS: { id: string; words: string[]; advice: T5 }[] = [
  {
    id: 'fever',
    words: ['fièvre', 'fievre', 'fever', 'chaude', 'حمى', 'سخونة', 'سخانة', 'السخونة', 'skhouna', 's5ouna', 'sekhana', 's5ana', 'sokhana'],
    advice: {
      fr: 'Une fièvre, c’est souvent une infection 🌡️\n• Prenez sa température (normale ≈ 38,5–39,3 °C chez la vache)\n• Ombre, calme et eau fraîche\n• Séparez-la des autres',
      en: 'Fever often means an infection 🌡️\n• Take its temperature (normal ≈ 38.5–39.3 °C for a cow)\n• Shade, rest and fresh water\n• Keep it away from the others',
      ar: 'الحمى غالباً علامة عدوى 🌡️\n• قِس حرارته (الطبيعي ≈ 38.5–39.3° عند البقرة)\n• ظل وهدوء وماء بارد\n• اعزله عن البقية',
      dzl: 'S5ouna ghaliban fiha infection 🌡️\n• 9is s5ana ta3ha (normal ≈ 38.5–39.3 f lbagra)\n• Dell, ra7a w ma bared\n• Ferredha 3la lokhrin',
      dza: 'السخونة غالباً فيها عدوى 🌡️\n• قيس السخانة تاعها (النورمال ≈ 38.5–39.3 في البقرة)\n• ظل، راحة وما بارد\n• فرّدها على لوخرين',
    },
  },
  {
    id: 'appetite',
    words: ['mange pas', 'mange plus', 'mange rien', 'appétit', 'appetit', 'not eating', "won't eat", 'appetite', 'لا يأكل', 'لا تأكل', 'ماتاكلش', 'ماكلاتش', 'مايكلش', 'ماراهيش تاكل', 'ماراهوش ياكل', 'matakelch', 'mayakelch', 'matekolch', 'makletch', 'ma takelch', 'ma tekolch', 'ma takolch', 'ma yakelch', 'rahi ma takelch'],
    advice: {
      fr: 'Quand elle ne mange plus, il faut regarder de près 👀\n• Vérifiez qu’elle boit bien\n• Regardez si le ventre est gonflé\n• Proposez du bon foin frais',
      en: 'When it stops eating, look closely 👀\n• Check it is drinking\n• See if the belly is swollen\n• Offer good fresh hay',
      ar: 'إذا توقف عن الأكل يجب الانتباه 👀\n• تأكد أنه يشرب\n• انظر هل البطن منتفخ\n• قدّم له تبناً طازجاً',
      dzl: "Ki ma tekolch, lazem t3ass 3liha mlih 👀\n• Chouf rahi tochrob wela la\n• Chouf kerch'ha manfoukha wela la\n• 3tiha 3alef jdid",
      dza: 'كي ماتاكلش، لازم تعس عليها مليح 👀\n• شوف راهي تشرب ولا لا\n• شوف كرشها منفوخة ولا لا\n• عطيها علف جديد',
    },
  },
  {
    id: 'lame',
    words: ['boite', 'boiterie', 'lame', 'limp', 'عرج', 'يعرج', 'تعرج', 'العرجة', '3erja', '3arja', 't3arej', 'ya3rej', 'ta3rej'],
    advice: {
      fr: 'Pour une boiterie 🦶\n• Soulevez la patte et regardez entre les onglons\n• Cherchez une pierre, une plaie ou une mauvaise odeur\n• Gardez-la sur un sol sec',
      en: 'For limping 🦶\n• Lift the leg and look between the claws\n• Look for a stone, a wound or a bad smell\n• Keep it on dry ground',
      ar: 'بالنسبة للعرج 🦶\n• ارفع القائمة وانظر بين الأظلاف\n• ابحث عن حجر أو جرح أو رائحة كريهة\n• أبقه على أرض جافة',
      dzl: '3la l3erja 🦶\n• Hez rejlha w chouf bin dfar\n• 9alleb 3la 7jra, jer7 wela ri7a machi mli7a\n• Khalliha f blasa nachfa',
      dza: 'على العرجة 🦶\n• هز رجلها وشوف بين الظفار\n• قلّب على حجرة، جرح ولا ريحة ماشي مليحة\n• خليها في بلاصة ناشفة',
    },
  },
  {
    id: 'diarrhea',
    words: ['diarrhée', 'diarrhee', 'diarrhea', 'diarrhoea', 'إسهال', 'اسهال', 'سهال', 'shal', 'sehal', "s'hal"],
    advice: {
      fr: 'Pour la diarrhée 💧\n• L’eau d’abord : elle se déshydrate vite\n• Pas de changement brusque d’aliment\n• Isolez-la et nettoyez bien',
      en: 'For diarrhoea 💧\n• Water first: it dehydrates fast\n• No sudden feed change\n• Isolate it and clean well',
      ar: 'بالنسبة للإسهال 💧\n• الماء أولاً لأنه يفقد السوائل بسرعة\n• لا تغيّر العلف فجأة\n• اعزله ونظّف جيداً',
      dzl: '3la shal 💧\n• L ma 9bel kolech, tenchef b zerba\n• Ma tbedelch l3alef fjaa\n• Ferredha w na99i mlih',
      dza: 'على السهال 💧\n• الما قبل كلش، تنشف بالزربة\n• ما تبدّلش العلف فجأة\n• فرّدها ونقّي مليح',
    },
  },
  {
    id: 'cough',
    words: ['toux', 'tousse', 'cough', 'سعال', 'يسعل', 'كحة', 'تكح', 'يكح', 'tkoh', 'ykoh', 'k7a', 'kehha', 'respire', 'breathing', 'يتنفس'],
    advice: {
      fr: 'Pour la toux 😷\n• Aérez l’étable sans courant d’air froid\n• Regardez si le nez coule ou si elle respire vite\n• Séparez-la, ça peut être contagieux',
      en: 'For coughing 😷\n• Ventilate the barn without cold draughts\n• Check for a runny nose or fast breathing\n• Separate it, it may be contagious',
      ar: 'بالنسبة للسعال 😷\n• هوِّ الإسطبل دون تيار هواء بارد\n• انظر هل يسيل الأنف أو يتنفس بسرعة\n• اعزله، قد يكون معدياً',
      dzl: '3la l k7a 😷\n• Hawwi zriba bla berd\n• Chouf ida nifha ysil wela tetnaffes b zerba\n• Ferredha, momkin t3ady',
      dza: 'على الكحة 😷\n• هوّي الزريبة بلا برد\n• شوف إذا نيفها يسيل ولا تتنفس بالزربة\n• فرّدها، ممكن تعدي',
    },
  },
  {
    id: 'milk',
    words: ['mamelle', 'lait', 'trayon', 'udder', 'milk', 'teat', 'ضرع', 'الضرع', 'حليب', 'الحليب', 'حلمة', 'hlib', '7lib', 'l7lib', 'dra3', 'ddra3'],
    advice: {
      fr: 'Pour la mamelle 🥛\n• Touchez : chaude ou dure ?\n• Regardez le lait : grumeaux ou sang ?\n• Traite propre et mains lavées',
      en: 'For the udder 🥛\n• Feel it: hot or hard?\n• Check the milk: clots or blood?\n• Clean milking and washed hands',
      ar: 'بالنسبة للضرع 🥛\n• المسه: هل هو ساخن أو صلب؟\n• انظر إلى الحليب: تخثر أو دم؟\n• حلب نظيف وأيدٍ مغسولة',
      dzl: '3la dra3 🥛\n• 9issou: s5oun wela 9asse7?\n• Chouf l7lib: fih 7bibat wela dem?\n• A7leb n9i w ydik maghsoulin',
      dza: 'على الضرع 🥛\n• قيسو: سخون ولا قاصح؟\n• شوف الحليب: فيه حبيبات ولا دم؟\n• احلب نقي ويديك مغسولين',
    },
  },
  {
    id: 'abortion',
    words: ['avort', 'abortion', 'aborted', 'إجهاض', 'اجهاض', 'أجهضت', 'طيحت', 'tay7et', 'tay7at', 'tay7at'],
    advice: {
      fr: 'Un avortement, ça se prend au sérieux 🧤\n• Ne touchez rien sans gants\n• Isolez la femelle\n• Gardez l’avorton pour le vétérinaire',
      en: 'An abortion must be taken seriously 🧤\n• Don’t touch anything without gloves\n• Isolate the female\n• Keep the foetus for the vet',
      ar: 'الإجهاض أمر جدي 🧤\n• لا تلمس شيئاً بدون قفازات\n• اعزل الأنثى\n• احتفظ بالجنين للبيطري',
      dzl: 'Ki tay7et, lazem t9adder lamr 🧤\n• Ma tmess walou bla gants\n• Ferred lbhima\n• Khalli lmouloud l bitri',
      dza: 'كي طيحت، لازم تقدّر الأمر 🧤\n• ما تمسّ والو بلا قفازات\n• فرّد البهيمة\n• خلي الجنين للبيطري',
    },
  },
];

/** Darija name + one simple line for each disease of the knowledge base (fr/en/ar too). */
export const DISEASE_SHORT: Record<string, { dzKeys: string[]; short: T5; nameDz: { dzl: string; dza: string } }> = {
  fmd: { dzKeys: ['riq', 'ri9', 'ريق', 'تبزق', 'جروح في الفم', 'l7ema l9ola3iya'], nameDz: { dzl: "L7ema l9ola3iya", dza: 'الحمى القلاعية' },
    short: { fr: 'très contagieuse, bave et boiterie, à déclarer', en: 'very contagious, drooling and limping, notifiable', ar: 'شديدة العدوى، لعاب وعرج، يجب التصريح بها', dzl: "t3ady bezzaf, riq w 3erja, lazem tbelegh", dza: 'تعدي بزاف، ريق وعرجة، لازم تبلّغ' } },
  mastitis: { dzKeys: ['dra3', 'ddra3', 'hlib', '7lib', 'l7lib'], nameDz: { dzl: 'Dra3 malhoub', dza: 'التهاب الضرع' },
    short: { fr: 'lait anormal, mamelle chaude', en: 'abnormal milk, hot udder', ar: 'حليب غير طبيعي وضرع ساخن', dzl: 'l7lib mbeddel w dra3 s5oun', dza: 'الحليب مبدّل والضرع سخون' } },
  enterotox: { dzKeys: ['matet', 'mat fjaa', 'ماتت', 'ماتو', 'shal', 'sehal', 'سهال'], nameDz: { dzl: 'Tasamom', dza: 'التسمم' },
    short: { fr: 'souvent après un changement d’aliment, peut tuer vite', en: 'often after a feed change, can kill fast', ar: 'غالباً بعد تغيير العلف، وقد يقتل بسرعة', dzl: 'ghaliban mor tbdil l3alef, ymot b zerba', dza: 'غالباً مور تبديل العلف، يموّت بالزربة' } },
  footrot: { dzKeys: ['3erja', '3arja', 't3arej', 'ya3rej', 'dfar', 'تعرج', 'يعرج', 'العرجة', 'الظفر', 'ظفارها'], nameDz: { dzl: "Ta3fen dfar", dza: 'تعفن الظفر' },
    short: { fr: 'infection du pied, mauvaise odeur', en: 'hoof infection, bad smell', ar: 'عدوى في الحافر مع رائحة كريهة', dzl: 'infection f rejl w ri7a khayba', dza: 'عدوى في الرجل وريحة خايبة' } },
  colic: { dzKeys: ['mghas', 'kerch', 'yetmerregh', 'مغص', 'يتمرغ', 'الكرش'], nameDz: { dzl: 'Mghas', dza: 'المغص' },
    short: { fr: 'douleur au ventre, c’est une urgence', en: 'belly pain, an emergency', ar: 'ألم في البطن، حالة طارئة', dzl: 'waja3 f kerch, ista3jal', dza: 'وجع في الكرش، استعجالي' } },
  theileriosis: { dzKeys: ['gerad', 'grad', 'guerad', 'قرادة', 'القراد'], nameDz: { dzl: 'Theileria', dza: 'الثيليريا' },
    short: { fr: 'transmise par les tiques, forte fièvre l’été', en: 'tick-borne, high fever in summer', ar: 'ينقلها القراد، حمى شديدة صيفاً', dzl: 'yjibha l gerad, s5ouna 9wiya f sif', dza: 'يجيبها القراد، سخونة قوية في الصيف' } },
  ppr: { dzKeys: ['k7a', 'tkoh', 'nif ysil', 'تكح', 'النيف يسيل'], nameDz: { dzl: 'PPR (ta3oun lghanem)', dza: 'طاعون الغنم' },
    short: { fr: 'contagieuse : nez qui coule, toux, plaies dans la bouche', en: 'contagious: runny nose, cough, mouth sores', ar: 'معدٍ: سيلان الأنف، سعال، وتقرحات في الفم', dzl: 't3ady: nif ysil, k7a w jrou7 f fem', dza: 'تعدي: النيف يسيل، كحة وجروح في الفم' } },
  brucellosis: { dzKeys: ['tay7et', 'tay7at', 'طيحت', 'malta', 'المالطية'], nameDz: { dzl: 'Lmalta', dza: 'المالطية' },
    short: { fr: 'avortements, transmissible à l’homme', en: 'abortions, can pass to humans', ar: 'إجهاض، وتنتقل إلى الإنسان', dzl: "t7ayyah, w tet3adda l bnadem", dza: 'تطيّح، وتتعدّى لبنادم' } },
};

export const INTENT = {
  greet: ['salam', 'slm', 'bonjour', 'bonsoir', 'salut', 'coucou', 'hello', 'hi', 'hey', 'cc', 'ahla', 'saha', 'سلام', 'السلام', 'مرحبا', 'أهلا', 'اهلا', 'صباح', 'مساء'],
  thanks: ['merci', 'thanks', 'thank you', 'thx', 'شكرا', 'شكراً', 'يعطيك', 'بارك الله', 'saha', 'sa7a', 'ya3tik', 'y3tik', 'barak allah', 'baraka allah'],
  data: ['température', 'temperature', 'fréquence', 'cardiaque', 'bpm', 'capteur', 'mesure', 'données', 'donnees', 'sensor', 'heart', 'data', 'reading', 'constantes', 'حرارة', 'نبض', 'قلب', 'بيانات', 'قياس', 'حساس', 'ecg', 'كيفاش راهي', 'واش راهي', 'حالتها', 'kifach rahi', 'kifah rahi', 'wach rahi', 'halatha', '7altha', 'les mesures'],
  prevent: ['prévention', 'prevention', 'prévenir', 'vaccin', 'vaccination', 'conseil', 'advice', 'prevent', 'وقاية', 'تلقيح', 'لقاح', 'نصيحة', 'نحمي', 'nhami', 'nhemi', 'l9a7', 'lqa7', 'nasi7a'],
  prep: ['préparer', 'preparer', 'prépare', 'consultation', 'rendez-vous', 'prepare', 'appointment', 'visit', 'تحضير', 'استشارة', 'موعد', 'mi3ad', 'maw3id', 'n7ader', 'نحضر'],
};

export const speciesOf = (a?: Animal) => (a?.species ?? 'other') as Animal['species'];
