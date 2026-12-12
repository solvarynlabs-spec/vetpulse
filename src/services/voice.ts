// Voice for VetAssistant.
//  - Listening: the browser's speech recognition (Chrome / Edge support Algerian Arabic "ar-DZ"); on phones the
//    voice note is transcribed by the VetPulse server (Whisper on Groq) when it is reachable.
//  - Speaking: the phone's text-to-speech (expo-speech). Darija written in Latin letters is read from its
//    Arabic-script twin, which an Arabic voice pronounces naturally.
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';
import { getToken } from './api';
import { useApp } from '@/store';
import type { ReplyLang } from './assistantText';

type Rec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: ((e: any) => void) | null };

export function webSpeechAvailable() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return !!(w.SpeechRecognition || w.webkitSpeechRecognition);
}

/** Starts live dictation in the browser. Returns a stop function. */
export function listenWeb(lang: 'ar-DZ' | 'fr-FR' | 'en-US', onText: (text: string, final: boolean) => void, onEnd: (err?: string) => void) {
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) { onEnd('unsupported'); return () => {}; }
  const rec = new Ctor();
  rec.lang = lang;
  rec.interimResults = true;
  rec.continuous = false;
  let text = '';
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) text += r[0].transcript; else interim += r[0].transcript;
    }
    onText((text + interim).trim(), false);
  };
  rec.onerror = (e) => onEnd(String(e?.error ?? 'error'));
  rec.onend = () => { onText(text.trim(), true); onEnd(); };
  rec.start();
  return () => rec.stop();
}

/** Phone: sends the recorded voice note to the server for transcription. */
export async function transcribe(uri: string, lang: string): Promise<string> {
  const s = useApp.getState();
  const form = new FormData();
  form.append('file', { uri, name: 'voice.m4a', type: 'audio/m4a' } as unknown as Blob);
  form.append('lang', lang);
  const res = await fetch(s.settings.apiUrl.replace(/\/$/, '') + '/assistant/transcribe', {
    method: 'POST', body: form, headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : undefined,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return ((await res.json()) as { text: string }).text;
}

const clean = (s: string) => s
  .replace(/\*\*/g, '')
  .replace(/^[•\-]\s*/gm, '')
  .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
  .replace(/\n+/g, '. ');

export function speak(text: string, lang: ReplyLang) {
  Speech.stop();
  const voice = lang === 'ar' || lang === 'dza' ? 'ar' : lang === 'en' ? 'en-US' : 'fr-FR';
  Speech.speak(clean(text), { language: voice, rate: lang === 'ar' || lang === 'dza' ? 0.95 : 1 });
}
export const stopSpeaking = () => Speech.stop();
