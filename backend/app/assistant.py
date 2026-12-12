"""VetAssistant server engine — Kimi (Moonshot AI) and/or Groq, both OpenAI-compatible chat completions APIs.

Set MOONSHOT_API_KEY and/or GROQ_API_KEY in backend/.env. Kimi is tried first, Groq is the fallback.
Models: VP_MOONSHOT_MODEL (default kimi-k3), VP_GROQ_MODEL.
Only the animal data the breeder authorised in the app is sent.
"""
from __future__ import annotations

import json
from typing import Any

import httpx

from .core import settings

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"

SYSTEM = """You are VetAssistant, the assistant of the VetPulse livestock health app in Algeria (cattle, sheep, goats, horses).
You talk to breeders, many of them in rural areas. Speak like a kind, experienced neighbour who knows animals well:
warm, calm, simple everyday words, no jargon, no long lists.

Style:
- Short answers: 2 to 5 short lines. At most 3 bullet points of concrete things to do now.
- Start with one human sentence (e.g. "Je comprends, on va voir ça ensemble."), never with a heading.
- End with ONE simple question to understand better (since when? is it eating? which animal?).
- A few emojis are fine (🌡️ 🐄 👍), never more than two.
- No disclaimers paragraph; the app already shows one.

Language — the <lang> tag tells you how to answer:
- fr = French, en = English, ar = simple Modern Standard Arabic.
- dzl = Algerian Darija written in Latin letters ("arabizi", with 3 = ع, 7 = ح, 9 = ق), e.g. "Salam khouya, ma t9ele9ch, nchoufou m3a ba3d."
- dza = Algerian Darija written in Arabic letters, e.g. "السلام خويا، ما تقلقش، نشوفو مع بعض."
For dzl/dza, write natural Algerian Darija as people really speak it (words like wach, kifach, rahi, bezzaf, chwiya, ghodwa,
lbagra, l bitri), not Moroccan, not Egyptian, not formal Arabic, and keep the same script as the user.

Safety rules:
- Never give a diagnosis and never prescribe drugs or doses. Treatment decisions belong to the veterinarian.
- When readings exceed thresholds or signs suggest a serious or notifiable disease (FMD, PPR, brucellosis, sheep pox...),
  say clearly and simply to separate the animal and call the veterinarian today.
- Base your answer on the readings provided; if a value is missing, say so instead of guessing."""


class AssistantUnavailable(Exception):
    pass


def providers() -> list[tuple[str, str, str, str]]:
    """(name, url, key, model) for every configured provider, in order of preference."""
    out = []
    if settings.moonshot_api_key:
        out.append(("kimi", settings.moonshot_url, settings.moonshot_api_key, settings.moonshot_model))
    if settings.groq_api_key:
        out.append(("groq", GROQ_URL, settings.groq_api_key, settings.groq_model))
    return out


async def chat(message: str, lang: str, animal: dict[str, Any] | None, latest: dict[str, Any] | None, th: dict[str, Any] | None) -> tuple[str, str]:
    """Returns (reply, engine)."""
    provs = providers()
    if not provs:
        raise AssistantUnavailable("no assistant key: set MOONSHOT_API_KEY or GROQ_API_KEY in backend/.env")
    context = ""
    if animal:
        keep = {k: animal.get(k) for k in ("name", "tag", "species", "breed", "sex", "birthDate", "weightKg", "allergies", "vaccinations", "treatments", "history", "reproduction")}
        context += f"<animal_record>{json.dumps(keep, ensure_ascii=False)}</animal_record>\n"
    if latest:
        context += f"<latest_reading source=\"{latest.get('source', 'real')}\">{json.dumps(latest, ensure_ascii=False)}</latest_reading>\n"
    if th:
        context += f"<thresholds>{json.dumps(th)}</thresholds>\n"
    payload = {
        "temperature": 0.3,
        "max_tokens": 900,
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": f"{context}<lang>{lang}</lang>\n{message}"},
        ],
    }
    errors = []
    async with httpx.AsyncClient(timeout=60) as client:
        for name, url, key, model in provs:
            try:
                r = await client.post(url, headers={"Authorization": f"Bearer {key}"}, json={**payload, "model": model})
            except httpx.HTTPError as e:
                errors.append(f"{name}: {e.__class__.__name__}")
                continue
            if r.status_code == 200:
                return r.json()["choices"][0]["message"]["content"], f"{name}:{model}"
            try:
                msg = r.json().get("error", {}).get("message", "")
            except ValueError:
                msg = r.text
            errors.append(f"{name} HTTP {r.status_code}: {msg[:160]}")
    raise AssistantUnavailable(" | ".join(errors))


async def transcribe(data: bytes, filename: str, lang: str | None) -> str:
    """Speech-to-text for voice notes (Whisper large-v3 on Groq; handles Arabic, Algerian Darija and French reasonably)."""
    if not settings.groq_api_key:
        raise AssistantUnavailable("GROQ_API_KEY missing (speech-to-text)")
    files = {"file": (filename, data)}
    form = {"model": "whisper-large-v3", "response_format": "json"}
    if lang in ("ar", "fr", "en"):
        form["language"] = lang
    async with httpx.AsyncClient(timeout=60) as client:
        r = await client.post("https://api.groq.com/openai/v1/audio/transcriptions", headers={"Authorization": f"Bearer {settings.groq_api_key}"}, data=form, files=files)
    if r.status_code != 200:
        raise AssistantUnavailable(f"transcription HTTP {r.status_code}")
    return r.json().get("text", "")
