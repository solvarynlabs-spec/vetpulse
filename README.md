# VetPulse — Smart Veterinary Mobile Application

Application mobile Android / iOS (React Native + Expo SDK 58) de surveillance intelligente de la santé animale :
IoT vétérinaire (ESP32, Wi-Fi, HTTP/JSON), aide à la décision par IA, vision par ordinateur, espace vétérinaire.
**VetPulse — startup algérienne.** Fondateurs : Abderrahim Salem et Benaboud Roqia. Encadrement : Pr. Dehimi Nour El Houda et Dr. Tolba Zakaria.

## Lancer l'application

```powershell
npm install
npx expo start          # QR code → Expo Go, ou touche "w" pour le navigateur
npx expo run:android    # build de développement Android
```

Un compte sur le serveur VetPulse est nécessaire (voir `backend/README.md`). L'application ne contient plus de données de démonstration : elle affiche uniquement ce que la station envoie.

## Connectivité

ESP32-CAM → `POST /image` → station ESP32-C3, puis deux chemins possibles vers l'application :

- **Par Internet (code `VP-XXXXXXXX`)** : la station envoie son JSON au serveur toutes les 2 s (`POST /stations/<code>/push`), l'application le lit sur le serveur. Marche depuis n'importe quel réseau.
- **Par le Wi-Fi local (adresse IP)** : l'application lit `http://<ip>/info` et `/photo`, puis transmet au serveur.

Mise en ligne : `scripts/heberger.ps1`. Guide de la station : `docs/GUIDE_STATION.md`. Aucun Bluetooth.

## Architecture

```
app/                    écrans (Expo Router) — onglets Accueil, Animaux, Monitoring, IA, Profil
src/store               état Zustand persistant (AsyncStorage) = mode hors connexion + file de synchronisation
src/services/station.ts lecture du JSON de la station (Wi-Fi, HTTP)
src/services/ai         VetPulse Intelligence (interface AiEngine prête pour TFLite / PyTorch)
src/services/engine     lecture JSON du serveur → seuils → alertes → notifications
src/i18n                français, arabe (RTL, police Cairo), anglais
backend/                FastAPI + PostgreSQL/TimescaleDB (docker compose up)
firmware/               station (vetpulse_station_c3 + VetPulseCam) et balance (vetpulse_scale)
```

Backend : `cd backend; docker compose up` puis, dans l'app, Profil › Source des données › URL du serveur.
VetAssistant serveur : définir `ANTHROPIC_API_KEY` (modèle `claude-opus-5-5`, repli automatique en cas de refus activé).
Notifications app fermée : définir `VP_FIREBASE_CREDENTIALS` (FCM) et configurer `google-services.json` dans `app.json`.

## À remplacer avant production

- Coordonnées du support (`app/profile/support.tsx`) : numéros et e-mail factices.
- Envoi réel des codes de vérification (SMTP/SMS) dans `backend/app/main.py`.
- Poids YOLO entraînés et validation clinique avant toute utilisation des modèles IA.
- Photos : Unsplash (licence Unsplash) et Wikimedia Commons (vérifier l'attribution CC requise par chaque fichier).

## Crédits photographiques

- Vétérinaires (auscultation, équipe) — USDA APHIS, domaine public.
- Vétérinaire au pâturage, vache en pâture à Seraïdi (Algérie), chèvres en Kabylie, bélier, carte ESP32 — Wikimedia Commons, CC BY-SA 4.0.
- Bovins, ovins, caprins, équins — Unsplash (licence Unsplash) et Wikimedia Commons.
