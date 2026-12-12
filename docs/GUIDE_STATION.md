# Guide de la station VetPulse

## Essai rapide, sans reprogrammer les cartes

Votre code actuel suffit si le téléphone ou le PC est sur le **même Wi-Fi que la station** :
1. Ouvrez l'adresse de l'application avec **Chrome ou Edge** sur Android ou un ordinateur (pas sur iPhone, ni Safari, ni Firefox).
2. Profil › Gestion des dispositifs › « Ajouter par adresse IP » : tapez l'adresse affichée sur l'écran.
3. Quand le navigateur demande l'accès au réseau local, choisissez **Autoriser**.
4. Choisissez l'animal et gardez l'application ouverte : c'est elle qui transmet les mesures au serveur.

Pour suivre l'animal depuis un autre réseau, il faut le nouveau code et le code `VP-XXXXXXXX` (étapes suivantes).

## 1. Programmer les cartes (une seule fois)

**ESP32-C3** : `firmware/vetpulse_station_c3/src/` (`main.cpp` + `secrets.h`)
1. PlatformIO : remplacez le `main.cpp` de votre projet par celui-ci et mettez `secrets.h` à côté. Vos bibliothèques ne changent pas.
2. Dans `secrets.h`, mettez le nom et le mot de passe du Wi-Fi où la station sera branchée.
3. Téléversez. L'écran affiche l'adresse IP en haut. La 2e ligne montre le code toutes les 3 secondes : `VP-XXXXXXXX NET:OK`.

**ESP32-CAM** : `firmware/VetPulseCam/` (`VetPulseCam.ino` + `secrets.h`)
1. Dans `secrets.h`, mettez le même Wi-Fi et l'adresse IP affichée par le C3.
2. Téléversez.

`secrets.h` contient le mot de passe du Wi-Fi : ne le publiez pas.

## 2. Changer l'adresse du serveur (seulement si besoin)

`https://vetpulse-34w8.onrender.com` est déjà dans `secrets.h`. Pour en mettre une autre :

1. Téléphone ou PC sur le **même Wi-Fi que la station**.
2. Ouvrez `http://<adresse IP de la station>/config`.
3. Collez l'adresse du serveur (`https://vetpulse-34w8.onrender.com`) et enregistrez.
4. L'écran affiche `NET:OK` à côté du code quand les mesures arrivent au serveur.

L'adresse reste en mémoire même sans courant. Si elle change, refaites seulement cette étape.

## 3. Dans l'application

1. Ouvrez l'adresse du serveur dans le navigateur et créez un compte, une ferme et un animal.
2. Profil › Gestion des dispositifs : tapez le code `VP-XXXXXXXX`.
3. Choisissez l'animal. Les mesures s'affichent en direct.

## Problèmes fréquents

| Ce que vous voyez | Quoi faire |
|---|---|
| `NET:--` sur l'écran | Adresse du serveur fausse ou ancienne : refaites l'étape 2. `/config` affiche l'erreur. |
| « Code introuvable » | La station n'a encore rien envoyé : attendez `NET:OK`. |
| « Hors ligne » dans l'application | Station éteinte, sans Wi-Fi, ou serveur en veille : attendez une minute. |
| Pas de fréquence cardiaque | Électrodes mal posées : `LO+` ou `LO−` indique « Décollée ». |
| Pression fausse | Plateau vide, touchez « Remettre la pression à zéro ». Il faut aussi étalonner `FSR_GAIN`. |
