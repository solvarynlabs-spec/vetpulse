# VetPulse — balance connectée sous le bol d'eau

Chaîne : capteur de poids → HX711 → ESP32 → Wi-Fi → `POST /scales/ingest` (HTTPS, JSON) → serveur VetPulse → application.

L'application affiche **« Eau en moins dans le bol »** et **« Baisse estimée du niveau d'eau du bol »**. Elle ne dit jamais que l'animal a bu cette quantité : l'eau peut être renversée, s'évaporer ou être bue par plusieurs animaux. Il n'y a ni diagnostic ni seuil médical.

## Ce qui a été testé

| | État |
|---|---|
| Analyse du bol (oscillation, baisse, remplissage, retrait/remise, petites gorgées) | **Testé en simulation** : `backend/tests/test_water.py` (tests unitaires) |
| Serveur : envoi, doublons, appareil non autorisé, validation, séparation entre deux comptes, séparation réel/simulé | **Testé en simulation** : `backend/tests/scale_e2e.py` contre le serveur Docker |
| Démo 500 g → oscillation → 450 g → retrait/remise → 600 g, affichée dans l'application | **Testé en simulation** avec `tools/scale_simulator.py` |
| Firmware ESP32 + HX711 | **Pas testé sur matériel** ni compilé ici (pas d'Arduino CLI sur ce poste). À vérifier sur la carte. |

## Parcours 1 — tester sans matériel

1. Démarrer le serveur (la migration crée les tables `scales` et `scale_readings`) :
   ```powershell
   cd backend; docker compose up -d --build
   ```
2. Lancer les tests :
   ```powershell
   python -m unittest discover -s backend/tests
   ```
   ```powershell
   python backend/tests/scale_e2e.py
   ```
3. Démo dans l'application, avec votre compte :
   ```powershell
   python tools/provision_scale.py --email vous@exemple.dz --name "Balance simulée" --simulated
   ```
   Le mot de passe est demandé. Le secret est écrit dans `backend/.scales/<id>.json` (ignoré par git) et n'est pas affiché.
   ```powershell
   python tools/scale_simulator.py backend/.scales/<id>.json
   ```
   Le simulateur passe par le même chemin HTTP que l'ESP32 : même route, mêmes en-têtes, mêmes identifiants de mesure, même file de renvoi. Ouvrez **Outils › Balances d'eau** (ou **Appareils › Mes balances**), puis la balance : le graphique se met à jour toutes les 10 s, la baisse de 50 g apparaît, le retrait du bol et le remplissage ne sont pas comptés comme une baisse.
   Les mesures d'une balance simulée sont enregistrées avec `source='sim'` et l'application la marque « Simulée ». Elles ne se mélangent jamais avec l'historique d'une vraie balance.

## Parcours 2 — connecter un vrai ESP32

### Matériel

- Une carte ESP32 (DevKit, S3, C3…), un module HX711, une cellule de charge adaptée au poids du bol plein (par exemple 1 kg ou 5 kg), un support rigide.
- Câblage HX711 ↔ ESP32 : `VCC` → 3V3, `GND` → GND, `DT/DOUT` → un GPIO d'entrée, `SCK/PD_SCK` → un GPIO de sortie.
- Cellule de charge ↔ HX711 : `E+`, `E-`, `A+`, `A-`. Les couleurs des fils changent selon les fabricants : suivez la fiche de **votre** cellule. Si le poids diminue quand vous appuyez, inversez `A+` et `A-`.
- **Aucune broche n'est imposée.** Choisissez-les d'après le brochage de votre carte et notez-les ici :

  | Signal | GPIO de votre carte |
  |---|---|
  | HX711 DT/DOUT | … |
  | HX711 SCK | … |

  Sur un ESP32 classique : évitez GPIO 6–11 (mémoire flash) et les broches de démarrage 0, 2, 12, 15. GPIO 34–39 sont en entrée seule : bien pour DOUT, pas pour SCK.

### Logiciel

1. Bibliothèques (gestionnaire de bibliothèques Arduino) : **HX711 Arduino Library** (bogde) et **ArduinoJson** v7. Carte : « esp32 » d'Espressif.
2. Créer la balance sur votre compte et générer `secrets.h` (ignoré par git) :
   ```powershell
   python tools/provision_scale.py --api https://votre-serveur --email vous@exemple.dz --name "Bol bergerie" --wifi-ssid MaFerme
   ```
   Pour un serveur de test sur votre réseau local (`http://<IP du PC>:8000`), ajoutez `--device-api-url http://<IP du PC>:8000 --plain-http`.
   Ouvrez ensuite `secrets.h` pour mettre le mot de passe Wi-Fi et, en HTTPS, le certificat racine `ROOT_CA` du serveur.
3. Copier `config.example.h` en `config.h` et définir `HX711_DOUT_PIN` et `HX711_SCK_PIN`. La compilation s'arrête tant que ce n'est pas fait.
4. Téléverser, puis ouvrir le moniteur série (115200 bauds, fin de ligne « Newline »).
5. Calibrer. Le facteur dépend de votre cellule : il n'y a pas de valeur universelle.
   - balance vide, sans bol : `tare` ;
   - poser un poids connu (par exemple une bouteille pesée sur une balance de cuisine), puis `cal 500` (en grammes) ;
   - vérifier avec `read`, puis `info`.
   La calibration est enregistrée dans la mémoire de l'ESP32. Tant qu'elle n'est pas faite, rien n'est envoyé.
6. Poser le bol. Dans l'application, **Mes balances** montre « Transmet » et la dernière mesure. Associez la balance à un animal.

### Comportement du firmware

- Lissage : environ 10 lectures par seconde, médiane par seconde, puis une mesure toutes les 15 s (médiane des 15 secondes).
- Chaque mesure a un identifiant unique `b<démarrage>-<numéro>` (compteur de démarrages en mémoire). Le serveur ignore une mesure déjà reçue.
- Sans réseau, jusqu'à 240 mesures (1 h) attendent dans une file bornée ; au-delà, les plus anciennes sont perdues et comptées (`info`). Renvois avec attente croissante de 5 s à 5 min. Reconnexion Wi-Fi automatique.
- Horodatage : l'heure NTP quand elle est disponible, sinon l'âge de la mesure (`age_ms`) que le serveur convertit.
- En cas de 401 (secret refusé), le firmware réessaie toutes les 5 min et l'affiche dans `info`.

## API

| Route | Qui | Rôle |
|---|---|---|
| `POST /scales` | propriétaire (jeton) | crée une balance et renvoie son secret **une seule fois** ; utilisée par `provision_scale.py`, jamais par l'écran |
| `POST /scales/ingest` | appareil (`X-Device-Id`, `X-Device-Secret`) | corps `{"device_id", "fw", "measurements":[{"measurement_id","grams","ts"?,"age_ms"?}]}`, 60 mesures au plus ; renvoie `accepted`, `duplicate`, `rejected` |
| `GET /scales` | propriétaire | ses balances, dernière mesure, heure de réception, en ligne / hors ligne (plus de 2 min sans mesure) |
| `PUT /scales/{id}/animal` | propriétaire | associer à un animal de ses fermes (ou `null`) |
| `GET /scales/{id}/water?days=7` | propriétaire | points sur 24 h, résumé, événements, historique par jour |

Le serveur ne stocke qu'un hachage SHA-256 du secret. Une balance inconnue et un mauvais secret reçoivent la même réponse 401. La balance d'un autre compte renvoie 404.

## Règles d'analyse (`backend/app/water.py`)

- Médiane glissante sur 5 points, puis paliers stables (au moins 3 points à moins de 10 g les uns des autres).
- Variation de moins de 10 g : bruit, ignorée. Les petites baisses successives s'additionnent tout de même, car chaque palier est comparé au dernier niveau compté.
- Baisse d'au moins 10 g : « Eau en moins dans le bol ». Hausse d'au moins 10 g : remplissage, jamais compté comme une baisse.
- Palier sous 30 g : bol retiré. La remise du bol n'est pas comptée. Si le niveau est plus bas après la remise, l'événement est affiché « non compté ».

## Fichiers

- `firmware/vetpulse_scale/` : `vetpulse_scale.ino`, `config.example.h`, `secrets.example.h`, `.gitignore`
- `backend/app/scales.py`, `backend/app/water.py`, `backend/app/migrations.sql`, `backend/schema.sql`, `backend/app/main.py` (2 lignes)
- `backend/tests/test_water.py`, `backend/tests/scale_e2e.py`
- `tools/provision_scale.py`, `tools/scale_simulator.py`
- `app/scales/index.tsx`, `app/scales/[id].tsx`, `src/services/scales.ts`, `app/tools.tsx`, `app/devices/index.tsx`, `src/i18n/{fr,en,ar}.ts`
