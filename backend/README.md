# VetPulse — serveur (mode réel)

FastAPI · PostgreSQL/TimescaleDB · scikit-learn · YOLOv8 · Groq

## Démarrer

```powershell
cd backend
docker compose up -d --build
```

- API : http://localhost:8000 (santé : `/health`)
- Base : port `VP_DB_PORT` de `backend/.env` (5432 par défaut)

Assistant vétérinaire : mettez `GROQ_API_KEY=...` dans `backend/.env` (ce fichier n'est jamais commité), puis lancez `docker compose up -d api`.

## Brancher l'application

Dans Profil › Source des données, indiquez l'URL du serveur `http://<IP du PC>:8000` (sur le web : `http://localhost:8000`).
L'application lit le JSON du serveur toutes les 5 s (`GET /telemetry/latest`).

## Station (ESP32-C3)

Guide complet : `docs/GUIDE_STATION.md`. Code : `firmware/vetpulse_station_c3`.

| Route | Rôle |
|---|---|
| `POST /stations/{code}/push` | la station envoie le JSON de `/info` (en-tête `X-Device-Key`) ; enregistrée à son premier envoi |
| `POST /stations/{code}/photo` | la station envoie la dernière photo JPEG |
| `GET /stations/{code}/live?after=<index>` | l'application lit la dernière mesure et les nouveaux points ECG |
| `GET /stations/{code}/photo` | dernière photo |
| `POST /stations/{code}/tare` | remise à zéro de la pression, transmise à la station |

Historique : une mesure toutes les 10 s, une bande ECG de 8 s par minute, pour chaque animal associé.

## Mettre en ligne

```powershell
powershell -ExecutionPolicy Bypass -File scripts\heberger.ps1
```

L'application et l'API partagent la même adresse https. Le PC doit rester allumé ; l'adresse change à chaque lancement.

## IA côté serveur

| Endpoint | Modèle |
|---|---|
| `GET /ai/analyze/{animal}` | Isolation Forest (scikit-learn), prévision Holt à 6 h avec intervalle 90 % et heure estimée de dépassement de seuil, Pan-Tompkins (ECG), asymétrie de démarche |
| `POST /cv/analyze` | YOLOv8n : détection, posture, qualité d'image ; vidéo : suivi sur 8 images |
| `POST /assistant/chat` | Groq, `llama-3.3-70b-versatile` |
