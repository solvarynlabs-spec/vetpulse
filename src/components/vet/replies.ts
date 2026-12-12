import { isEmail } from '@/services/auth';

/** What the vet answers to a text; `good` makes the vet nod. */
export interface Reply { key: string; vars?: Record<string, string | number>; good?: boolean }

const DOMAINS = ['gmail.com', 'hotmail.com', 'yahoo.com', 'yahoo.fr', 'outlook.com', 'outlook.fr', 'live.fr', 'icloud.com', 'hotmail.fr'];
/** One letter missing, added, changed or two swapped: the usual typing mistakes. */
function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

export const firstName = (text: string) => { const w = text.trim().split(/\s+/)[0] ?? ''; return w.slice(0, 14).replace(/^./, (c) => c.toUpperCase()); };

const ASK: Record<string, string> = { 'person-outline': 'vet.name', 'mail-outline': 'vet.mail', 'call-outline': 'vet.phone', 'lock-closed-outline': 'vet.pwd', 'keypad-outline': 'vet.code', 'home-outline': 'vet.farm' };

/** Answer for the usual fields, known by their icon. */
export function replyTo(field: string, text: string): Reply | undefined {
  const s = text.trim();
  const ask = ASK[field] ? { key: ASK[field] } : undefined;
  if (!s) return ask;
  switch (field) {
    case 'person-outline':
      if (/\d/.test(s)) return { key: 'vet.nameDigit' };
      return s.length < 3 ? ask : { key: 'vet.nice', vars: { name: firstName(s) }, good: true };
    case 'mail-outline': {
      if (/\s/.test(s)) return { key: 'vet.mailSpace' };
      const [, domain] = s.toLowerCase().split('@');
      if (domain === undefined) return s.length < 3 ? ask : { key: 'vet.mailAt' };
      if (!domain) return { key: 'vet.mailAfter' };
      const meant = DOMAINS.includes(domain) ? undefined : DOMAINS.find((d) => near(domain, d));
      // "gmail.co" may only be unfinished, but the pause before answering says otherwise
      if (meant) return { key: 'vet.mailMeant', vars: { domain: meant } };
      return isEmail(s) ? { key: 'vet.mailGood', good: true } : { key: 'vet.mailAfter' };
    }
    case 'call-outline': {
      const d = s.replace(/\D/g, '');
      const want = /^(213|00213)/.test(d) ? (d.startsWith('00') ? 14 : 12) : d.startsWith('0') ? 10 : 0;
      if (!want) return ask;
      if (d.length === want) return { key: 'vet.phoneGood', good: true };
      return d.length < want ? { key: 'vet.left', vars: { n: want - d.length } } : { key: 'vet.phoneLong' };
    }
    case 'keypad-outline':
      return s.length >= 6 ? { key: 'vet.codeGood', good: true } : { key: 'vet.left', vars: { n: 6 - s.length } };
    case 'home-outline':
      return s.length < 3 ? ask : { key: 'vet.farmGood', vars: { name: s.slice(0, 22) }, good: true };
  }
  return ask;
}

/** Help to choose a new password: the vet only says which rule is missing. */
export function newPassword(text: string): Reply {
  if (!text) return { key: 'vet.pwd' };
  if (!/[A-Z]/.test(text)) return { key: 'vet.pwdUpper' };
  if (!/\d/.test(text)) return { key: 'vet.pwdDigit' };
  if (!/[^A-Za-z0-9]/.test(text)) return { key: 'vet.pwdSign' };
  if (text.length < 8) return { key: 'vet.left', vars: { n: 8 - text.length } };
  return { key: 'vet.pwdGood', good: true };
}
export const samePassword = (first: string) => (text: string): Reply =>
  !text ? { key: 'vet.pwdAgain' } : text === first ? { key: 'vet.pwdSame', good: true } : first.startsWith(text) ? { key: 'vet.pwdAgain' } : { key: 'vet.pwdOther' };
