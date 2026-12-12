// ============================================================================
//  CAMÉRA ESP32-CAM (AI THINKER) -> ENVOI D'IMAGES VERS UN ESP32-C3
// ============================================================================
//  BUT DU PROGRAMME :
//  - L'ESP32-CAM prend une photo toutes les 2 secondes.
//  - Il se connecte au WiFi.
//  - Il envoie chaque photo (au format JPEG) par une requête HTTP POST
//    vers une autre carte (un ESP32-C3) qui a l'adresse IP 192.168.100.41
//    et qui écoute sur le chemin "/image".
// ----------------------------------------------------------------------------
//  MATÉRIEL UTILISÉ :
//  - 1 carte ESP32-CAM modèle "AI Thinker" (avec capteur OV2640).
//  - La carte doit être alimentée correctement (5V, 2A conseillé) sinon
//    elle redémarre toute seule (phénomène de "brownout").
// ============================================================================

// ----------------------------------------------------------------------------
//  INCLUSION DES BIBLIOTHÈQUES
// ----------------------------------------------------------------------------
// WiFi.h        : pour gérer la connexion WiFi (mode station).
// HTTPClient.h  : pour envoyer des requêtes HTTP (ici des POST avec image).
// esp_camera.h  : pilote (driver) de la caméra de l'ESP32.
// soc/soc.h     : accès aux registres bas niveau du SoC (processeur).
// soc/rtc_cntl_reg.h : accès au registre qui contrôle le "brownout detector".
// ----------------------------------------------------------------------------
#include <WiFi.h>
#include "secrets.h"   // Wi-Fi et adresse du C3 (copier secrets.example.h)
#include <HTTPClient.h>
#include "esp_camera.h"
#include "soc/soc.h"
#include "soc/rtc_cntl_reg.h"

// ============================================================================
//  CONFIGURATION — à adapter selon ton réseau et ton montage
// ============================================================================
// WIFI_SSID : nom du réseau WiFi (routeur / partage de connexion).
const char* WIFI_SSID = SECRET_WIFI_SSID;

// WIFI_PASS : mot de passe de ce réseau.
const char* WIFI_PASS = SECRET_WIFI_PASS;

// C3_IP : adresse IP de l'ESP32-C3 qui reçoit les images.
// Elle est affichée sur le moniteur série du C3 au démarrage.
const char* C3_IP     = SECRET_C3_IP;

// INTERVAL_MS : temps (en millisecondes) entre deux envois d'images.
// 2000 ms = 1 image toutes les 2 secondes.
const unsigned long INTERVAL_MS = 2000;

// DISABLE_BROWNOUT :
//   1 = on désactive la détection de sous-tension (à utiliser uniquement
//       pour tester, car ça peut endommager la carte ou provoquer des bugs).
//   0 = la protection reste active (recommandé).
#define DISABLE_BROWNOUT 0
// ============================================================================


// ----------------------------------------------------------------------------
//  DÉFINITION DES BROCHES (GPIO) DE LA CAMÉRA
// ----------------------------------------------------------------------------
// Ces numéros correspondent au brochage du module "AI Thinker ESP32-CAM".
// Chaque broche GPIO du ESP32 est reliée à un signal de la caméra :
//   - D0..D7 : les 8 bits de données de l'image (bus parallèle).
//   - XCLK   : horloge fournie à la caméra.
//   - PCLK   : horloge des pixels (synchronise chaque pixel).
//   - VSYNC  : synchronisation verticale (début/fin d'une image).
//   - HREF   : synchronisation horizontale (début/fin d'une ligne).
//   - SIOD / SIOC : bus I2C pour configurer la caméra.
//   - PWDN / RESET : mise en veille et réinitialisation.
// ----------------------------------------------------------------------------
#define PWDN_GPIO_NUM   32   // Power down (veille) de la caméra
#define RESET_GPIO_NUM  -1   // -1 = non utilisé sur ce modèle
#define XCLK_GPIO_NUM    0   // Horloge maître vers la caméra
#define SIOD_GPIO_NUM   26   // Données I2C (SDA) pour la config caméra
#define SIOC_GPIO_NUM   27   // Horloge I2C (SCL) pour la config caméra
#define Y9_GPIO_NUM     35   // Bit de donnée 9 (D7 du bus image)
#define Y8_GPIO_NUM     34   // Bit de donnée 8 (D6)
#define Y7_GPIO_NUM     39   // Bit de donnée 7 (D5)
#define Y6_GPIO_NUM     36   // Bit de donnée 6 (D4)
#define Y5_GPIO_NUM     21   // Bit de donnée 5 (D3)
#define Y4_GPIO_NUM     19   // Bit de donnée 4 (D2)
#define Y3_GPIO_NUM     18   // Bit de donnée 3 (D1)
#define Y2_GPIO_NUM      5   // Bit de donnée 2 (D0)
#define VSYNC_GPIO_NUM  25   // Synchronisation verticale
#define HREF_GPIO_NUM   23   // Synchronisation horizontale
#define PCLK_GPIO_NUM   22   // Horloge pixel


// ----------------------------------------------------------------------------
//  VARIABLES GLOBALES
// ----------------------------------------------------------------------------
// c3Url     : URL complète construite au démarrage (ex: http://192.168.100.41/image)
// nbEnvoyees: compteur du nombre d'images envoyées depuis le démarrage,
//             utile pour le débogage sur le moniteur série.
// ----------------------------------------------------------------------------
String c3Url;
unsigned long nbEnvoyees = 0;


// ============================================================================
//  FONCTION initCamera()
// ============================================================================
//  Rôle : initialise le matériel caméra avec les paramètres choisis.
//  Retourne true si tout va bien, false en cas d'erreur.
// ----------------------------------------------------------------------------
bool initCamera() {
  // On crée une structure de configuration et on la met ENTIÈREMENT à zéro
  // (c = {}). C'est important, sinon des champs non initialisés peuvent
  // contenir des valeurs aléatoires et faire planter l'initialisation.
  camera_config_t c = {};

  // Canaux LEDC (générateur de PWM interne) utilisés pour produire XCLK.
  c.ledc_channel = LEDC_CHANNEL_0;
  c.ledc_timer   = LEDC_TIMER_0;

  // Affectation des broches GPIO aux signaux du bus de données de la caméra.
  c.pin_d0 = Y2_GPIO_NUM;  c.pin_d1 = Y3_GPIO_NUM;
  c.pin_d2 = Y4_GPIO_NUM;  c.pin_d3 = Y5_GPIO_NUM;
  c.pin_d4 = Y6_GPIO_NUM;  c.pin_d5 = Y7_GPIO_NUM;
  c.pin_d6 = Y8_GPIO_NUM;  c.pin_d7 = Y9_GPIO_NUM;

  // Signaux de synchronisation et d'horloge.
  c.pin_xclk  = XCLK_GPIO_NUM;
  c.pin_pclk  = PCLK_GPIO_NUM;
  c.pin_vsync = VSYNC_GPIO_NUM;
  c.pin_href  = HREF_GPIO_NUM;

  // Bus I2C (SCCB, variante d'I2C utilisée par les capteurs caméra).
  c.pin_sccb_sda = SIOD_GPIO_NUM;
  c.pin_sccb_scl = SIOC_GPIO_NUM;

  // Broches optionnelles de mise en veille et reset.
  c.pin_pwdn  = PWDN_GPIO_NUM;
  c.pin_reset = RESET_GPIO_NUM;

  // Fréquence de l'horloge fournie à la caméra.
  // 10 MHz au lieu de 20 MHz : consomme moins et chauffe moins,
  // ce qui aide à éviter les redémarrages (brownout) sur ESP32-CAM.
  c.xclk_freq_hz = 10000000;

  // Format des images produites : JPEG (compressé, prêt pour HTTP).
  c.pixel_format = PIXFORMAT_JPEG;

  // Résolution de l'image : QVGA = 320x240 pixels.
  // Plus la résolution est petite, plus l'envoi est rapide.
  c.frame_size   = FRAMESIZE_QVGA;

  // Qualité JPEG : plus la valeur est BASSE, meilleure est la qualité
  // (mais fichier plus gros). Plage typique : 10 (très bonne) à 30.
  c.jpeg_quality = 15;

  // Nombre de framebuffers (zones mémoire tampon pour les images).
  // 1 suffit ici car on capture puis on envoie avant de recommencer.
  c.fb_count     = 1;

  // Où stocker l'image : dans la PSRAM (mémoire externe de l'ESP32-CAM).
  c.fb_location  = CAMERA_FB_IN_PSRAM;

  // Stratégie de capture : ne capture que lorsque le buffer est vide
  // (évite d'écraser une image en cours d'utilisation).
  c.grab_mode    = CAMERA_GRAB_WHEN_EMPTY;

  // Initialisation effective : renvoie un code d'erreur (ESP_OK si succès).
  esp_err_t err = esp_camera_init(&c);

  // Si erreur : on affiche le code (en hexadécimal) et on renvoie false.
  if (err != ESP_OK) {
    Serial.printf("Camera init erreur 0x%x\n", err);
    return false;
  }
  return true;
}


// ============================================================================
//  FONCTION connectWifi()
// ============================================================================
//  Rôle : connecte la carte au réseau WiFi en mode station (STA),
//         c'est-à-dire comme un téléphone ou un PC qui se connecte à un routeur.
//         Attend jusqu'à 15 secondes, puis continue dans tous les cas.
// ----------------------------------------------------------------------------
void connectWifi() {
  // WIFI_STA = mode "client" (par opposition à WIFI_AP = point d'accès).
  WiFi.mode(WIFI_STA);

  // Lance la connexion avec le SSID et le mot de passe définis plus haut.
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  Serial.print("Connexion WiFi");

  // On retient l'instant de départ pour respecter le timeout.
  unsigned long t0 = millis();

  // Tant qu'on n'est pas connecté ET qu'on n'a pas dépassé 15 s :
  // on attend en affichant des points (retour visuel).
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 15000) {
    delay(300);
    Serial.print(".");
  }

  // À la fin, on affiche le résultat : IP obtenue ou échec.
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("\nWiFi OK, IP de la CAM : ");
    Serial.println(WiFi.localIP());   // IP attribuée par le routeur (DHCP)
  } else {
    Serial.println("\nWiFi echec");
  }
}


// ============================================================================
//  FONCTION sendImage()
// ============================================================================
//  Rôle :
//   1) Jette l'ancienne image éventuellement encore en mémoire.
//   2) Capture une nouvelle image.
//   3) L'envoie en HTTP POST vers l'ESP32-C3.
// ----------------------------------------------------------------------------
void sendImage() {
  // ÉTAPE 1 : on récupère une éventuelle image restée dans la file,
  // et on la rend immédiatement (pour vider le buffer) → la prochaine
  // capture donnera une image "fraîche".
  camera_fb_t* old = esp_camera_fb_get();
  if (old) esp_camera_fb_return(old);

  // ÉTAPE 2 : nouvelle capture.
  camera_fb_t* fb = esp_camera_fb_get();
  if (!fb) {
    // Si fb est NULL : la caméra n'a pas pu produire d'image.
    Serial.println("Capture echouee");
    return;
  }

  // ÉTAPE 3 : préparation de la requête HTTP.
  HTTPClient http;
  http.setTimeout(8000);        // Délai max (ms) avant abandon de la requête.
  http.begin(c3Url);            // URL cible (ex: http://192.168.100.41/image)
  http.addHeader("Content-Type", "image/jpeg"); // On indique qu'on envoie du JPEG.

  // POST des octets de l'image (fb->buf) sur fb->len octets.
  // Le serveur C3 doit accepter un corps de requête contenant l'image brute.
  int code = http.POST(fb->buf, fb->len);

  // On incrémente le compteur d'images envoyées (utile pour les logs).
  nbEnvoyees++;

  // Affichage du résultat : code HTTP (200 = OK) et taille de l'image.
  if (code > 0) {
    Serial.printf("#%lu POST -> %d (%u octets)\n",
                  nbEnvoyees, code, (unsigned)fb->len);
  } else {
    // code négatif : erreur réseau (serveur injoignable, timeout, etc.).
    Serial.printf("#%lu POST -> %d (%s)\n",
                  nbEnvoyees, code, http.errorToString(code).c_str());
  }

  // On libère proprement les ressources : connexion HTTP et buffer caméra.
  http.end();
  esp_camera_fb_return(fb);
}


// ============================================================================
//  FONCTION setup()
// ============================================================================
//  Exécutée UNE SEULE fois au démarrage (ou après un reset).
// ----------------------------------------------------------------------------
void setup() {
  // (Optionnel) Désactivation du brownout detector si DISABLE_BROWNOUT = 1.
  // Le brownout detector redémarre la carte si la tension chute trop bas.
  // À ne désactiver qu'en test car on perd une protection importante.
#if DISABLE_BROWNOUT
  WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0);
#endif

  // Initialisation du port série (console de debug) à 115200 bauds.
  Serial.begin(115200);
  delay(500);  // Petite pause pour laisser le temps au port série de démarrer.

  // Construction de l'URL de destination : "http://<IP_C3>/image"
  c3Url = String("http://") + C3_IP + "/image";

  // Initialisation de la caméra : si échec, on bloque le programme
  // (boucle infinie) pour éviter de tourner dans le vide.
  if (!initCamera()) {
    Serial.println("Camera KO : verifie la nappe et l'alimentation");
    while (true) delay(1000);
  }

  // Connexion au réseau WiFi.
  connectWifi();

  // On rappelle l'URL cible pour vérifier la configuration à l'écran.
  Serial.println("Envoi vers : " + c3Url);
}


// ============================================================================
//  FONCTION loop()
// ============================================================================
//  Appelée en boucle sans fin après setup().
// ----------------------------------------------------------------------------
void loop() {
  // Si on n'est pas (ou plus) connecté au WiFi → on retente la connexion.
  if (WiFi.status() != WL_CONNECTED) connectWifi();

  // Si le WiFi est OK → on envoie une image.
  if (WiFi.status() == WL_CONNECTED) sendImage();

  // On attend INTERVAL_MS (2000 ms = 2 s) avant le prochain cycle.
  // Cela définit la cadence d'envoi (1 image / 2 s).
  delay(INTERVAL_MS);
}