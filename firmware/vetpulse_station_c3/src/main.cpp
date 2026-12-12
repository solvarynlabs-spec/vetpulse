/*
  VetPulse - ESP32-C3 Super Mini : serveur HTTP + capteurs + 4 FSR + GPS
  avec REDONDANCE : un module en panne est saute, puis re-essaye en arriere-plan

  -----------------------------------------
  BROCHAGE  (version corrigee : batterie sur GPIO5, LO+ sur GPIO10)
  --------------------------------------------
  GPIO0  : ECG (AD8232 OUTPUT, ADC1)         
  GPIO1-4: FSR 1 a 4 (ADC1)                 
  GPIO5  : Batterie (pont diviseur 2 x 100k) 
  GPIO6  : AD8232 LO-                        
  GPIO7  : LED d'alerte                      
  GPIO8  : I2C SDA (OLED + GY-906)           
  GPIO9  : I2C SCL (OLED + GY-906)          
  GPIO10 : AD8232 LO+                       
  GPIO20 : RX de l'ESP32  <- TX du GPS GY-GPS6MV2   (UART1)
  GPIO21 : TX de l'ESP32  -> RX du GPS GY-GPS6MV2   (UART1)
*/

#include <Arduino.h>
#include <WiFi.h>
#include <Wire.h>
#include <time.h>
#include <math.h>
#include <Adafruit_MLX90614.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <TinyGPSPlus.h>
#include "mbedtls/base64.h"
#include <Preferences.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include "secrets.h"      // Wi-Fi + adresse du serveur (copier secrets.example.h)

// CONFIG 
// Identifiants du reseau WiFi sur lequel la carte va se connecter.
const char* WIFI_SSID = SECRET_WIFI_SSID;
const char* WIFI_PASS = SECRET_WIFI_PASS;

// ------- Affectation des broches (voir le tableau en haut) -------
#define I2C_SDA   8    
#define I2C_SCL   9
#define ECG_PIN   0     
#define LO_PLUS   10   
#define LO_MINUS  6     
#define BAT_PIN   5     
#define LED_PIN   7     
#define GPS_RX_PIN 20   
#define GPS_TX_PIN 21   

// ------- Parametres ECG -------
const int   ECG_FS   = 250;     // Frequence d'echantillonnage : 250 Hz (4 ms par point)
const int   ECG_BUF  = 1000;    // 4 s de signal : les envois au serveur (toutes les 2 s) se recouvrent, sans trou
const int   RR_MAX   = 12;      // Nombre max d'intervalles RR gardes (12 battements)
const float ECG_GAIN = 1100.0f; // Gain total suppose du module, Sert a convertir la tension lue en mV physiologiques. 


// ---------- Seuils d'alerte BPM ----------
// En dehors de cette plage, la LED d'alerte clignote.
// 50 bpm = bradycardie, 120 bpm = tachycardie.
const float BPM_MIN = 50.0f;
const float BPM_MAX = 120.0f;

// ---------- OLED ----------
#define OLED_WIDTH   128
#define OLED_HEIGHT  64
#define OLED_ADDR    0x3C   // Adresse I2C standard de l'ecran SSD1306
#define OLED_RESET   -1     // Pas de broche reset (l'ecran en a rarement une)
// ==========================================

WiFiServer server(80);   // Serveur HTTP qui ecoute sur le port 80

// ---------- OLED ----------
Adafruit_SSD1306 display(OLED_WIDTH, OLED_HEIGHT, & Wire, OLED_RESET);
bool oledOk = false;     // true = l'ecran repond, false = en panne (on saute)

// ---------- Alerte BPM ----------
// true  = le BPM courant est hors [BPM_MIN, BPM_MAX] -> la LED clignote
// false = tout va bien -> LED eteinte
bool bpmAlert = false;

// ---------- Image recue de la CAM ----------
// Un autre ESP32 cam envoie une photo JPEG en POST /image.
// On la stocke ici pour pouvoir la renvoyer dans le JSON (base64) ou en /photo.
const size_t MAX_IMG = 30000;      // Taille max acceptee : 30 Ko
static uint8_t imgBuf[MAX_IMG];    // Buffer brut de l'image
size_t imgLen = 0;                 // Taille actuelle (0 = pas d'image)
unsigned long imgTimeMs = 0;       // Date de reception 
unsigned long nbImages = 0;        // Compteur d'images recues

//  REDONDANCE / SURVEILLANCE DES MODULES
/*
  Chaque module physique (OLED, capteur temperature, FSR, batterie, GPS) a un
  etat "Health" qui repond a 3 questions :

    - Est-ce que le module repond actuellement ? (ok)
    - Combien de fois a-t-il echoue d'affilee ? (fails)
    - A partir de quand peut-on re-essayer ? (nextTryMs)

  Principe :
    - Si ok = true  -> on lit normalement a chaque cycle.
    - Si ok = false -> on SAUTE la lecture (les autres capteurs continuent).
                       On re-essaie uniquement apres nextTryMs.
    - Le delai double a chaque echec (5 s, 10 s, 20 s, 40 s, 60 s max).
      Si le module repond entre-temps, tout revient a la normale.
*/
struct Health {
  const char* name;      // Nom affiche dans les logs
  bool     ok;           // true = module operationnel
  uint16_t fails;        // Nombre d'echecs consecutifs
  uint32_t nextTryMs;    // Timestamp (millis) du prochain essai autorise
  uint32_t delayMs;      // Delai courant entre 2 essais (double a chaque echec)
};

const uint32_t RETRY_MIN_MS = 5000;    // 5 secondes au premier essai
const uint32_t RETRY_MAX_MS = 60000;   // 60 secondes maximum

// Un "Health" par module physique surveille
Health hOled = {"oled",     true, 0, 0, RETRY_MIN_MS};
Health hTemp = {"mlx90614", true, 0, 0, RETRY_MIN_MS};
Health hFsr  = {"fsr",      true, 0, 0, RETRY_MIN_MS};
Health hBat  = {"battery",  true, 0, 0, RETRY_MIN_MS};
Health hGps  = {"gps",      true, 0, 0, RETRY_MIN_MS};

// Peut-on tenter une lecture maintenant ?
// Oui si le module est OK, ou si le delai de retry est ecoule.
// Le cast en int32_t gere le debordement de millis() 
bool healthDue(const Health& h) {
  return h.ok || (int32_t)(millis() - h.nextTryMs) >= 0;
}

// A appeler quand le module vient de repondre correctement :
// on remet tout a zero (dont le delai de retry).
void healthGood(Health& h) {
  if (!h.ok) Serial.printf("[%s] de nouveau OK\n", h.name);
  h.ok = true;
  h.fails = 0;
  h.delayMs = RETRY_MIN_MS;
}

// A appeler quand le module ne repond pas :
// on programme le prochain essai et on double le delai (plafonne a 60 s).
void healthBad(Health& h) {
  if (h.ok) Serial.printf("[%s] EN PANNE : saute, nouvel essai en arriere-plan\n", h.name);
  h.ok = false;
  if (h.fails < 65535) h.fails++;
  h.nextTryMs = millis() + h.delayMs;
  h.delayMs = (h.delayMs * 2 > RETRY_MAX_MS) ? RETRY_MAX_MS : h.delayMs * 2;
}

// Petit utilitaire : teste si un peripherique I2C repond a une adresse donnee.
// Utile pour detecter qu'un ecran est debranche sans bloquer la boucle.
bool i2cPresent(uint8_t addr) {
  Wire.beginTransmission(addr);
  return Wire.endTransmission() == 0;
}

// Essaie d'initialiser l'ecran OLED. Retourne true si succes.
bool oledTryInit() {
  if (!i2cPresent(OLED_ADDR)) return false;   // personne a cette adresse
  return display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR);
}

// Vaut true si BAT_PIN a bien un ADC. Mis a jour dans setup().
// Sert a gratter proprement si l'utilisateur a mal cable.
bool batAdcSupported = true;

// ---------- GY-906 : temperature infrarouge ----------
Adafruit_MLX90614 mlx;              // Capteur de temperature sans contact
bool  mlxOk = false;                // true = le capteur repond
float tAmbient = NAN, tObject = NAN;// Temperatures (NAN = pas de valeur)
unsigned long lastSensorMs = 0;     // Derniere lecture (pour l'appeler toutes les 1s)

// Verification de plausibilite : le MLX90614 ne mesure pas en dessous de -70 C
// ni au-dessus de 380 C. Hors de ces bornes = valeur aberrante.
bool validTemp(float t) { return !isnan(t) && t > -70 && t < 380; }

void readTemperature() {
  // En panne : on saute et on met null dans le JSON
  if (!healthDue(hTemp)) { tAmbient = tObject = NAN; return; }

  // Si le capteur ne s'est jamais initialise, on essaie maintenant
  if (!mlxOk) {
    mlxOk = mlx.begin(0x5A, &Wire);
    if (!mlxOk) { healthBad(hTemp); tAmbient = tObject = NAN; return; }
  }

  // Lecture des 2 temperatures : ambiante (boitier) et objet (ce qu'on vise)
  float a = mlx.readAmbientTempC();
  float o = mlx.readObjectTempC();

  if (validTemp(a) && validTemp(o)) {
    tAmbient = a;
    tObject = o;
    healthGood(hTemp);
  } else {
    // Valeur aberrante : on considere le capteur en panne
    mlxOk = false;
    healthBad(hTemp);
    tAmbient = tObject = NAN;
  }
}

// ---------- FSR x4 : UNE seule valeur de pression ----------
// Un FSR (Force Sensitive Resistor) est une resistance qui diminue quand on
// appuie dessus. En le montant en pont diviseur avec une resistance fixe,
// on obtient une tension (mV) qui augmente avec la pression.
const int N_FSR = 4;
const uint8_t FSR_PINS[N_FSR] = {1, 2, 3, 4};   // 4 FSR sur GPIO1..4

const float FSR_R_FIXED = 10000.0f;   // Resistance fixe du pont (10 kOhm vers GND)
const float FSR_VCC     = 3300.0f;    // Tension d'alimentation du pont (3.3 V)
const float FSR_R0      = 10000.0f;   // Resistance du FSR a vide (10 kOhm typique)

// Calibration : multiplie la force de chaque capteur (1.0 = non calibre).
// A regler avec un poids connu (ex : poser 1 kg sur chaque capteur et ajuster
// pour que la valeur lue soit 1000 g).
const float FSR_GAIN[N_FSR] = {1.0f, 1.0f, 1.0f, 1.0f};

// Surface sur laquelle le poids se repartit (cm2). A REGLER : surface du support
// ou surface de contact estimee de l'animal. Pression = force totale / surface.
const float CONTACT_AREA_CM2 = 2400.0f;

// Force totale minimale pour considerer qu'un animal est present (grammes)
const float ANIMAL_MIN_G = 300.0f;

// Tare automatique au demarrage (garder le support VIDE a ce moment).
// La tare mesure le "poids du support" et le soustrait pour que vide = 0 g.
const bool TARE_AT_BOOT = true;

// Redondance : si un FSR est en panne, on estime le total a partir des autres
// (somme des capteurs valides x 4 / nombre de valides). Signale par "estimated".
const bool FSR_EXTRAPOLATE_MISSING = true;

// Structure representant un FSR et ses valeurs calculees
struct FsrCell {
  float mv;        // Tension lue (mV)
  float res;       // Resistance calculee du FSR (Ohm)
  float rawG;      // Force brute (g) avant tare
  float netG;      // Force apres tare (g) - c'est ce qu'on utilise
  bool  valid;     // false = capteur en panne / sature
};

FsrCell fsr[N_FSR];
float fsrTareG[N_FSR] = {0, 0, 0, 0};   // Valeur "a vide" pour chaque capteur

float fsrTotalG      = NAN;   // Somme des 4 capteurs (g)
float fsrPressureKpa = NAN;   // LA valeur de pression envoyee dans le JSON
int   fsrValidCount  = 0;     // Combien de FSR sont valides (0..4)
bool  fsrPressed     = false; // true = animal present (au-dessus du seuil)
bool  fsrEstimated   = false; // true = un capteur manque, valeur extrapolee
unsigned long lastFsrMs = 0;  // Horodatage derniere lecture (toutes les 100 ms)

// Lit UN capteur FSR : moyenne 8 lectures ADC pour reduire le bruit.
void readFsrCell(int i) {
  uint32_t acc = 0;
  for (int k = 0; k < 8; k++) acc += analogReadMilliVolts(FSR_PINS[i]);
  float mv = acc / 8.0f;

  FsrCell& c = fsr[i];
  c.mv = mv;

  if (mv <= 1.0f) {
    // Aucune pression : le FSR est tres haute resistance, on ne peut pas
    // la calculer. On considere la force comme 0 (valide).
    c.res = NAN;
    c.rawG = 0;
    c.valid = true;
  } else if (mv >= FSR_VCC - 1.0f) {
    // Tension saturee = court-circuit ou fil coupe. Le capteur est en panne.
    c.res = 0;
    c.rawG = NAN;
    c.valid = false;
  } else {
    // Formule du pont diviseur : R_fsr = R_fixed * (Vcc - V) / V
    float r = FSR_R_FIXED * (FSR_VCC - mv) / mv;
    c.res = r;
    // Formule empirique du FSR : F ~ (R0/R)^(1/0.7)
    // 0.7 est le coefficient de la courbe force-resistance typique du FSR.
    float g = powf(FSR_R0 / r, 1.0f / 0.7f) * FSR_GAIN[i];
    c.rawG = (g < 0) ? 0 : g;
    c.valid = true;
  }
}

// Combine les 4 FSR en une seule valeur de pression.
void computeFsr() {
  float sumG = 0;
  int nv = 0;

  for (int i = 0; i < N_FSR; i++) {
    FsrCell& c = fsr[i];
    if (!c.valid) { c.netG = NAN; continue; }
    nv++;
    // Soustraction de la tare, avec plancher a 0 (pas de poids negatif)
    float n = c.rawG - fsrTareG[i];
    if (n < 0) n = 0;
    c.netG = n;
    sumG += n;
  }
  fsrValidCount = nv;
  fsrEstimated = false;

  // Met a jour la sante du module FSR selon le nombre de capteurs valides
  if (nv == N_FSR) healthGood(hFsr);
  else             healthBad(hFsr);

  if (nv == 0) {
    // Aucun capteur valide : tout a null
    fsrTotalG = NAN;
    fsrPressureKpa = NAN;
    fsrPressed = false;
    return;
  }

  // Capteur(s) manquant(s) : estimation a partir des capteurs valides.
  // On suppose que la charge est repartie uniformement, donc on ramene la
  // moyenne des valides a l'echelle des 4 capteurs.
  if (nv < N_FSR && FSR_EXTRAPOLATE_MISSING) {
    sumG *= (float)N_FSR / nv;
    fsrEstimated = true;
  }

  fsrTotalG = sumG;
  // Conversion : force en grammes -> newtons (x 0.00980665) -> pression kPa
  // Pression = force (N) / surface (cm2) ; 1 N/cm2 = 10 kPa
  fsrPressureKpa = (sumG * 0.00980665f / CONTACT_AREA_CM2) * 10.0f;
  fsrPressed = (sumG >= ANIMAL_MIN_G);
}

// Texte de statut pour le JSON : "ok", "degraded" ou "error"
const char* fsrStatusText() {
  if (fsrValidCount >= N_FSR) return "ok";
  if (fsrValidCount > 0)      return "degraded";   // au moins un capteur manque
  return "error";
}

// Lit tous les FSR puis recalcule le total
void readFsr() {
  for (int i = 0; i < N_FSR; i++) readFsrCell(i);
  computeFsr();
}

// Remet les capteurs a zero (support vide). A appeler avec RIEN sur le support.
void tareFsr() {
  float acc[N_FSR] = {0, 0, 0, 0};
  const int N = 10;      // On moyenne sur 10 lectures (300 ms environ)
  for (int k = 0; k < N; k++) {
    for (int i = 0; i < N_FSR; i++) {
      readFsrCell(i);
      if (fsr[i].valid) acc[i] += fsr[i].rawG;
    }
    delay(30);
  }
  for (int i = 0; i < N_FSR; i++) fsrTareG[i] = acc[i] / N;
  computeFsr();
  Serial.println("Tare FSR effectuee (support vide = 0)");
}

// ---------- Batterie ----------
// Un pont diviseur 2 x 100 kOhm ramene la tension batterie (max 4.2 V)
// a une tension lisible par l'ADC (max ~3.3 V). Ici : 4.2 V -> 2.1 V.
const float BAT_R1 = 100000.0f;        // Resistance du haut du pont
const float BAT_R2 = 100000.0f;        // Resistance du bas (vers GND)
const float BAT_RATIO = (BAT_R1 + BAT_R2) / BAT_R2;   // Facteur de division = 2
const float BAT_V_FULL = 4.20f;        // Tension batterie pleine (LiPo)
const float BAT_V_EMPTY = 3.30f;       // Tension batterie vide

float batVoltage = NAN;     // Tension batterie reconstituee (V)
float batPercent = NAN;     // Pourcentage estime (0-100)
bool  batCharging = false;  // true si V > 4.15 V (charge en cours supposee)
unsigned long lastBatMs = 0;
int   batFailCount = 0;     // Compteur d'echecs consecutifs

void readBattery() {
  if (!batAdcSupported) return;   // pas d'ADC sur cette broche : on abandonne
  if (!healthDue(hBat)) return;   // en panne : on attend le prochain essai

  // Moyenne sur 16 lectures, en ignorant les valeurs < 100 mV (= lecture ratee)
  uint32_t acc = 0;
  int good = 0;
  for (int i = 0; i < 16; i++) {
    uint32_t mv = analogReadMilliVolts(BAT_PIN);
    if (mv >= 100) { acc += mv; good++; }
  }

  if (good < 4) {
    // Pas assez de lectures valides : on garde la derniere valeur un moment,
    // puis on declare la batterie en panne si ca dure.
    if (++batFailCount > 10) {
      batVoltage = NAN;
      batPercent = NAN;
      batCharging = false;
      healthBad(hBat);
    }
    return;
  }
  batFailCount = 0;
  healthGood(hBat);

  // Reconstitution de la tension batterie depuis la tension du pont diviseur
  float mv = acc / (float)good;
  float vbat = (mv / 1000.0f) * BAT_RATIO;
  batVoltage = vbat;

  // Conversion tension -> pourcentage par interpolation lineaire
  if (vbat >= BAT_V_FULL)        batPercent = 100;
  else if (vbat <= BAT_V_EMPTY)  batPercent = 0;
  else {
    batPercent = (vbat - BAT_V_EMPTY) / (BAT_V_FULL - BAT_V_EMPTY) * 100.0f;
    if (batPercent < 0)   batPercent = 0;
    if (batPercent > 100) batPercent = 100;
  }
  batCharging = (vbat > 4.15f);   // Seuil arbitraire pour "en charge"
}

// ---------- GPS : GY-GPS6MV2 (NEO-6M) ----------
// Le GPS communique en UART a 9600 bauds. Il envoie en continu des trames
// NMEA que la bibliotheque TinyGPSPlus decode.
const uint32_t GPS_BAUD       = 9600;
const uint32_t GPS_SILENCE_MS = 10000;    // plus aucune trame depuis 10 s = panne
const uint32_t GPS_HOLD_MS    = 600000;   // derniere position gardee 10 min apres perte du fix

HardwareSerial gpsSerial(1);   // UART1 materiel (RX=20, TX=21)
TinyGPSPlus gps;               // Decodeur de trames NMEA

bool   gpsValid = false;       // fix recent (moins de 10 s)
bool   gpsHeld  = false;       // une position (recente ou derniere connue) est dispo
double gpsLat = NAN, gpsLon = NAN;
int    gpsSats = 0;            // Nombre de satellites vus
float  gpsAgeS = NAN;          // Age du dernier fix (s)
uint32_t gpsLastChars = 0;     // Compteur precedent (detection d'activite)
uint32_t gpsLastDataMs = 0;    // Dernier moment ou on a recu quelque chose

// Avale tout ce qui est disponible dans le buffer UART et le decode
void feedGps() {
  while (gpsSerial.available()) gps.encode(gpsSerial.read());
}

// Met a jour les variables exposées a partir de l'etat interne de TinyGPSPlus
void updateGps() {
  bool loc = gps.location.isValid();
  uint32_t age = loc ? gps.location.age() : 0xFFFFFFFF;
  gpsValid = loc && age < 10000;    // fix < 10 s
  gpsHeld  = loc && age < GPS_HOLD_MS;  // position utilisable < 10 min
  gpsSats  = gps.satellites.isValid() ? (int)gps.satellites.value() : 0;
  gpsLat   = loc ? gps.location.lat() : NAN;
  gpsLon   = loc ? gps.location.lng() : NAN;
  gpsAgeS  = loc ? age / 1000.0f : NAN;
}

// Surveille le module : plus de trames = panne. Le GPS est alors saute
// (position null) et son port serie est reinitialise en arriere-plan.
void gpsWatchdog() {
  uint32_t chars = gps.charsProcessed();
  if (chars != gpsLastChars) {
    // Des caracteres sont arrives : le GPS vit
    gpsLastChars = chars;
    gpsLastDataMs = millis();
    if (!hGps.ok) healthGood(hGps);
    return;
  }
  // Pas de nouveau caractere depuis trop longtemps : on considere en panne
  if (millis() - gpsLastDataMs > GPS_SILENCE_MS) {
    if (hGps.ok) {
      healthBad(hGps);
    } else if (healthDue(hGps)) {
      // Reessai en arriere-plan : on reinitialise le port serie
      Serial.println("[gps] reinitialisation du port serie (essai en arriere-plan)");
      gpsSerial.end();
      gpsSerial.setRxBufferSize(1024);
      gpsSerial.begin(GPS_BAUD, SERIAL_8N1, GPS_RX_PIN, GPS_TX_PIN);
      healthBad(hGps);
    }
  }
}

// Statut texte pour le JSON
const char* gpsStatusText() {
  if (!hGps.ok || gps.charsProcessed() < 10) return "no_data";   // rien recu : cablage ?
  if (gpsValid) return "fix";
  return gpsHeld ? "last_known" : "searching";
}

// ---------- Gestion alerte BPM (LED seulement) ----------
void updateAlert(float hr) {
  if (isnan(hr) || hr <= 0) {
    bpmAlert = false;
    digitalWrite(LED_PIN, LOW);
    return;
  }
  bpmAlert = (hr < BPM_MIN || hr > BPM_MAX);
  if (bpmAlert) digitalWrite(LED_PIN, (millis() / 250) % 2 ? HIGH : LOW);  // clignote 2 Hz
  else          digitalWrite(LED_PIN, LOW);
}

// ---------- AD8232 : ECG ----------
/*
  Le AD8232 est un amplificateur d'instrumentation specialise pour l'ECG.
  Il delivre une tension analogique centree autour de Vcc/2 (~1.65 V).
  On echantillonne cette tension a 250 Hz pour reconstruire le signal cardiaque.

  La tache ecgTask tourne en parallele de loop() (FreeRTOS) pour garantir
  un echantillonnage REGULIER a 250 Hz, independamment du serveur HTTP.
*/
static int16_t  ecgBuf[ECG_BUF];   // Buffer circulaire des echantillons
volatile uint32_t ecgHead = 0;     // Index d'ecriture dans ecgBuf
static float    rrBuf[RR_MAX];     // Intervalles RR (ms)
static int      rrCount = 0, rrHeadI = 0;
static uint32_t peakBuf[RR_MAX];   // Indices des pics R detectes
static int      peakCount = 0, peakHeadI = 0;
volatile int32_t lastClipK = -100000;   // Derniere saturation connue
volatile bool loPlusOff = true, loMinusOff = true;  // Etat des electrodes
portMUX_TYPE ecgMux = portMUX_INITIALIZER_UNLOCKED; // Verrou pour l'acces concurrent

void ecgTask(void*) {
  TickType_t last = xTaskGetTickCount();
  const TickType_t period = pdMS_TO_TICKS(1000 / ECG_FS);   // 4 ms

  float base = 0, amp = 0;      // Ligne de base mobile + amplitude du signal
  bool baseInit = false, above = false, havePeak = false;
  uint32_t lastPeakK = 0;

  for (;;) {
    // Attend precisement 4 ms depuis le dernier reveil (cadence stable)
    vTaskDelayUntil(&last, period);

    // Lecture des electrodes LO+ / LO- (0 = decrochee)
    bool lp = digitalRead(LO_PLUS);
    bool lm = digitalRead(LO_MINUS);
    loPlusOff = lp;
    loMinusOff = lm;
    bool off = lp || lm;

    // Moyenne de 4 lectures ADC pour reduire le bruit
    uint32_t s = 0;
    for (int i = 0; i < 4; i++) s += analogReadMilliVolts(ECG_PIN);
    float mv = s / 4.0f;

    // Estimation de la ligne de base par moyenne mobile tres lente
    if (!baseInit) { base = mv; baseInit = true; }
    base += 0.005f * (mv - base);
    // Signal utile = difference avec la ligne de base (passe-haut)
    float hp = mv - base;
    int16_t hv = (int16_t)constrain((int)hp, -3000, 3000);

    // Ecriture dans le buffer circulaire (section critique)
    uint32_t k;
    portENTER_CRITICAL(&ecgMux);
    k = ecgHead;
    ecgBuf[k % ECG_BUF] = hv;
    ecgHead = k + 1;
    portEXIT_CRITICAL(&ecgMux);

    // Detection de saturation (signal colle a 0 ou a 3.3 V)
    if (mv < 80 || mv > 3150) lastClipK = (int32_t)k;

    // Si les electrodes sont decrochees, on efface les RR et on continue
    if (off) {
      portENTER_CRITICAL(&ecgMux);
      rrCount = 0; rrHeadI = 0;
      portEXIT_CRITICAL(&ecgMux);
      havePeak = false; above = false; amp = 0;
      continue;
    }

    // Detection de pics R :
    // - amp suit lentement l'amplitude du signal (enveloppe)
    // - le seuil = 60% de l'amplitude max
    // - on detecte un pic quand le signal franchit le seuil et redescend
    amp *= 0.999f;
    if (hp > amp) amp = hp;
    float thr = 0.6f * amp;

    if (!above && amp > 150 && hp > thr) {
      above = true;
      // Calcul de l'intervalle RR depuis le dernier pic
      uint32_t dtMs = havePeak ? (uint32_t)((uint64_t)(k - lastPeakK) * 1000 / ECG_FS) : 0;
      if (!havePeak || dtMs > 300) {   // > 300 ms = au moins 200 bpm max
        portENTER_CRITICAL(&ecgMux);
        peakBuf[peakHeadI] = k;
        peakHeadI = (peakHeadI + 1) % RR_MAX;
        if (peakCount < RR_MAX) peakCount++;
        if (havePeak) {
          if (dtMs <= 2000) {   // < 2 s = rythme plausible (30 bpm mini)
            rrBuf[rrHeadI] = (float)dtMs;
            rrHeadI = (rrHeadI + 1) % RR_MAX;
            if (rrCount < RR_MAX) rrCount++;
          } else {
            // Trop long : on reinitialise (perte de contact, etc.)
            rrCount = 0; rrHeadI = 0;
          }
        }
        portEXIT_CRITICAL(&ecgMux);
        havePeak = true;
        lastPeakK = k;
      }
    } else if (above && hp < thr * 0.5f) {
      // Le signal est redescendu sous 50% du seuil : on re-arme
      above = false;
    }

    // Si aucun pic depuis 4 s, on considere qu'on a perdu le rythme
    if (havePeak && (k - lastPeakK) > (uint32_t)(4 * ECG_FS)) {
      portENTER_CRITICAL(&ecgMux);
      rrCount = 0; rrHeadI = 0;
      portEXIT_CRITICAL(&ecgMux);
      havePeak = false;
    }
  }
}

// ---------- Etat des modules : liste des pannes ----------
const char* camStatusText() {
  if (imgLen == 0) return "no_image";
  if (millis() - imgTimeMs > 60000) return "stale";
  return "ok";
}

// L'ECG est en faute si : electrodes off, ou saturation trop recente
bool ecgFault() {
  return loPlusOff || loMinusOff || ((int32_t)ecgHead - lastClipK < 500);
}

// Statut batterie en texte
const char* batStatusText() {
  if (!batAdcSupported) return "no_adc_on_pin";   // pin mal choisie
  if (!hBat.ok || isnan(batVoltage)) return "no_reading";
  return "ok";
}

// Construit la liste des modules en panne ("oled,gps,battery").
// quoted = true -> ajoute des guillemets autour de chaque nom (pour JSON).
String faultList(bool quoted) {
  String f;
  auto add = [&](const char* n) {
    if (f.length()) f += ",";
    if (quoted) f += "\"";
    f += n;
    if (quoted) f += "\"";
  };
  if (!hOled.ok)                                         add("oled");
  if (!hTemp.ok)                                         add("mlx90614");
  if (fsrValidCount < N_FSR)                             add("fsr");
  if (!batAdcSupported || !hBat.ok || isnan(batVoltage)) add("battery");
  if (!hGps.ok || gps.charsProcessed() < 10)             add("gps");
  if (ecgFault())                                        add("ad8232");
  if (strcmp(camStatusText(), "ok") != 0)                add("camera");
  return f;
}

// ---------- WiFi + heure (NON bloquant, reconnexion en arriere-plan) ----------
// L'idee : si le WiFi tombe, les capteurs continuent de tourner et on
// reessaie en arriere-plan avec un delai qui double (meme logique que les
// modules en panne). Cote utilisateur, il suffit que le telephone soit sur
// le meme reseau pour consulter les donnees.
bool     serverStarted = false;
bool     wifiWasUp     = false;
uint32_t wifiNextTryMs = 0;
uint32_t wifiRetryMs   = RETRY_MIN_MS;

void wifiStart() {
  WiFi.mode(WIFI_STA);           // Mode station (client WiFi, pas point d'acces)
  WiFi.setSleep(false);          // Pas de veille WiFi : reponse HTTP plus rapide
  WiFi.setAutoReconnect(true);   // Laisse la couche WiFi gerer aussi la reconnexion
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  wifiNextTryMs = millis() + wifiRetryMs;
  Serial.println("WiFi : connexion en arriere-plan...");
}

void wifiService() {
  bool up = (WiFi.status() == WL_CONNECTED);

  // Transition down -> up : on vient de se connecter
  if (up && !wifiWasUp) {
    Serial.print("WiFi OK - IP du C3 : ");
    Serial.println(WiFi.localIP());
    // Synchronise l'heure via NTP (necessaire pour l'horodatage du JSON)
    configTime(3600, 0, "pool.ntp.org", "time.google.com");
    if (!serverStarted) {
      server.begin();
      serverStarted = true;
      Serial.println("Serveur pret.");
    }
    wifiRetryMs = RETRY_MIN_MS;
  }
  // Transition up -> down : on vient de perdre la connexion
  else if (!up && wifiWasUp) {
    Serial.println("WiFi perdu : les capteurs continuent, reconnexion en arriere-plan");
    wifiNextTryMs = millis() + wifiRetryMs;
  }
  wifiWasUp = up;

  // On reessaie de se connecter si le delai est ecoule
  if (!up && (int32_t)(millis() - wifiNextTryMs) >= 0) {
    WiFi.begin(WIFI_SSID, WIFI_PASS);
    wifiNextTryMs = millis() + wifiRetryMs;
    wifiRetryMs = (wifiRetryMs * 2 > RETRY_MAX_MS) ? RETRY_MAX_MS : wifiRetryMs * 2;
  }
}

// Renvoie la date courante au format ISO 8601, ou "" si l'heure n'est pas synchronisee
String nowIso() {
  struct tm t;
  if (!getLocalTime(&t, 0)) return "";
  char b[32];
  strftime(b, sizeof(b), "%Y-%m-%dT%H:%M:%S+01:00", &t);
  return String(b);
}

// ---------- JSON ----------
// Formate un double en JSON : "null" si NaN, sinon arrondi a d decimales.
String jnum(double v, int d) { return isnan(v) ? String("null") : String(v, d); }

// Construit tout l'objet JSON de l'etat capteurs.
// withImage = true  -> ajoute une chaine base64 de l'image JPEG (lourd !)
// withImage = false -> ne l'ajoute pas (route /info, plus legere)
String jsonHead(bool withImage) {
  // Copie l'etat ECG depuis les variables partagees (sous verrou) pour
  // eviter que la tache ecgTask modifie les donnees pendant la lecture.
  static int16_t  snap[ECG_BUF];
  static float    rrS[RR_MAX];
  static uint32_t pkS[RR_MAX];
  uint32_t head;
  int rrN, pkN;

  portENTER_CRITICAL(&ecgMux);
  head = ecgHead;
  memcpy(snap, ecgBuf, sizeof(snap));
  rrN = rrCount;
  pkN = peakCount;
  for (int i = 0; i < rrN; i++)
    rrS[i] = rrBuf[(((rrHeadI - rrN + i) % RR_MAX) + RR_MAX) % RR_MAX];
  for (int i = 0; i < pkN; i++)
    pkS[i] = peakBuf[(((peakHeadI - pkN + i) % RR_MAX) + RR_MAX) % RR_MAX];
  portEXIT_CRITICAL(&ecgMux);

  // Nombre d'echantillons a envoyer (tout le buffer ou moins au demarrage)
  uint32_t n = head < (uint32_t)ECG_BUF ? head : ECG_BUF;
  uint32_t start = head - n;

  // Calcul du pic-a-pic pour evaluer la qualite du signal
  int16_t mn = 32767, mx = -32768;
  for (uint32_t i = 0; i < n; i++) {
    int16_t v = snap[(start + i) % ECG_BUF];
    if (v < mn) mn = v;
    if (v > mx) mx = v;
  }
  float p2p = n ? (mx - mn) / ECG_GAIN : 0;

  // Determination de la qualite globale du signal
  bool lp = loPlusOff, lm = loMinusOff;
  bool off = lp || lm;
  const char* quality;
  if (off) quality = "no_contact";
  else if ((int32_t)head - lastClipK < 500) quality = "saturated";
  else if (n < (uint32_t)ECG_BUF) quality = "starting";
  else if (p2p < 0.3f) quality = "low_signal";
  else quality = "good";

  // Calcul des indicateurs de rythme cardiaque
  float hr = NAN, hrMin = NAN, hrMax = NAN, rrMean = NAN, sdnn = NAN, rmssd = NAN;
  const char* regularity = "undetermined";
  if (rrN >= 3) {
    float sum = 0, mnr = 1e9, mxr = 0;
    for (int i = 0; i < rrN; i++) {
      sum += rrS[i];
      if (rrS[i] < mnr) mnr = rrS[i];
      if (rrS[i] > mxr) mxr = rrS[i];
    }
    rrMean = sum / rrN;
    hr = 60000.0f / rrMean;        // BPM moyen
    hrMin = 60000.0f / mxr;        // BPM min (RR max)
    hrMax = 60000.0f / mnr;        // BPM max (RR min)
    // SDNN : ecart-type des intervalles RR (variabilite cardiaque)
    // RMSSD : racine de la moyenne des carres des differences (variabilite court terme)
    float var = 0, sd = 0;
    for (int i = 0; i < rrN; i++) var += (rrS[i] - rrMean) * (rrS[i] - rrMean);
    for (int i = 1; i < rrN; i++) { float d = rrS[i] - rrS[i - 1]; sd += d * d; }
    sdnn = sqrtf(var / (rrN - 1));
    rmssd = sqrtf(sd / (rrN - 1));
    if (rrN >= 5) regularity = ((mxr - mnr) / rrMean > 0.20f) ? "irregular" : "regular";
  }

  String iso = nowIso();
  String s;
  s.reserve(14000);   // Evite les reallocations multiples
  s = "{\n";
  s += "  \"device\": \"c3\",\n";
  s += "  \"recorded_at\": " + (iso.length() ? "\"" + iso + "\"" : String("null")) + ",\n";
  s += "  \"id\": " + String(nbImages) + ",\n";
  s += "  \"uptime_s\": " + String(millis() / 1000) + ",\n";
  s += "  \"sensors\": {\n";

  // --- Temperature ---
  s += "    \"mlx90614\": {\n";
  s += String("      \"status\": \"") + (mlxOk ? "ok" : "error") + "\",\n";
  s += "      \"ambient_c\": " + jnum(tAmbient, 2) + ",\n";
  s += "      \"object_c\": " + jnum(tObject, 2) + "\n";
  s += "    },\n";

  // --- FSR x4 combines : UNE seule valeur de pression ---
  s += "    \"fsr\": {\n";
  s += String("      \"status\": \"") + fsrStatusText() + "\",\n";
  s += "      \"pressure_kpa\": " + jnum(fsrPressureKpa, 2) + ",\n";
  s += String("      \"pressed\": ") + (fsrPressed ? "true" : "false") + ",\n";
  s += "      \"valid_sensors\": " + String(fsrValidCount) + ",\n";
  s += String("      \"estimated\": ") + (fsrEstimated ? "true" : "false") + "\n";
  s += "    },\n";

  // --- GPS : position ---
  s += "    \"gps\": {\n";
  s += String("      \"status\": \"") + gpsStatusText() + "\",\n";
  s += String("      \"valid\": ") + (gpsValid ? "true" : "false") + ",\n";
  s += "      \"latitude\": " + jnum(gpsHeld ? gpsLat : NAN, 6) + ",\n";
  s += "      \"longitude\": " + jnum(gpsHeld ? gpsLon : NAN, 6) + ",\n";
  s += "      \"satellites\": " + String(gpsSats) + ",\n";
  s += "      \"fix_age_s\": " + jnum(gpsAgeS, 1) + "\n";
  s += "    },\n";

  // --- Batterie ---
  s += "    \"battery\": {\n";
  s += String("      \"status\": \"") + batStatusText() + "\",\n";
  s += "      \"pin\": " + String(BAT_PIN) + ",\n";
  s += "      \"voltage_v\": " + jnum(batVoltage, 2) + ",\n";
  s += "      \"percent\": " + jnum(batPercent, 0) + ",\n";
  s += String("      \"charging\": ") + (batCharging ? "true" : "false") + ",\n";
  s += "      \"r1_ohm\": " + String(BAT_R1, 0) + ",\n";
  s += "      \"r2_ohm\": " + String(BAT_R2, 0) + "\n";
  s += "    },\n";

  // --- ECG ---
  s += "    \"ad8232\": {\n";
  s += "      \"info\": {\n";
  s += "        \"lead\": \"single lead (RA/LA with RL reference), similar to lead I\",\n";
  s += "        \"unit\": \"mV (approximate, assumed total gain " + String((int)ECG_GAIN) + ")\",\n";
  s += "        \"hardware_filter_hz\": \"0.5-40\",\n";
  s += "        \"disclaimer\": \"Indicative recording, not a certified medical device\"\n";
  s += "      },\n";
  s += String("      \"signal_quality\": \"") + quality + "\",\n";
  s += "      \"electrodes\": {\n";
  s += String("        \"leads_off\": ") + (off ? "true" : "false") + ",\n";
  s += String("        \"lo_plus_off\": ") + (lp ? "true" : "false") + ",\n";
  s += String("        \"lo_minus_off\": ") + (lm ? "true" : "false") + "\n";
  s += "      },\n";
  s += "      \"rhythm\": {\n";
  s += "        \"heart_rate_bpm\": " + jnum(hr, 0) + ",\n";
  s += "        \"heart_rate_min_bpm\": " + jnum(hrMin, 0) + ",\n";
  s += "        \"heart_rate_max_bpm\": " + jnum(hrMax, 0) + ",\n";
  s += "        \"beats_analysed\": " + String(rrN > 0 ? rrN + 1 : 0) + ",\n";
  s += "        \"rr_mean_ms\": " + jnum(rrMean, 0) + ",\n";
  s += "        \"sdnn_ms\": " + jnum(sdnn, 1) + ",\n";
  s += "        \"rmssd_ms\": " + jnum(rmssd, 1) + ",\n";
  s += String("        \"regularity\": \"") + regularity + "\",\n";
  s += "        \"rr_intervals_ms\": [";
  for (int i = 0; i < rrN; i++) { s += String((int)rrS[i]); if (i + 1 < rrN) s += ","; }
  s += "]\n";
  s += "      },\n";
  s += "      \"recording\": {\n";
  s += "        \"sample_rate_hz\": " + String(ECG_FS) + ",\n";
  s += "        \"samples\": " + String(n) + ",\n";
  s += "        \"start_ms\": " + String((unsigned long)((uint64_t)start * 1000 / ECG_FS)) + ",\n";
  s += "        \"end_ms\": " + String((unsigned long)((uint64_t)head * 1000 / ECG_FS)) + ",\n";
  s += "        \"ecg_last_index\": " + String(head) + ",\n";
  s += "        \"r_peaks_ms\": [";
  bool firstPk = true;
  for (int i = 0; i < pkN; i++) {
    if (pkS[i] < start) continue;
    if (!firstPk) s += ",";
    s += String((unsigned long)((uint64_t)pkS[i] * 1000 / ECG_FS));
    firstPk = false;
  }
  s += "],\n";
  s += "        \"ecg_mv\": [";
  for (uint32_t i = 0; i < n; i++) {
    s += String(snap[(start + i) % ECG_BUF] / ECG_GAIN, 3);
    if (i + 1 < n) s += ",";
  }
  s += "]\n";
  s += "      }\n";
  s += "    }\n";
  s += "  },\n";

  // --- Alerte ---
  s += "  \"alert\": {\n";
  s += String("    \"bpm_alert\": ") + (bpmAlert ? "true" : "false") + ",\n";
  s += "    \"bpm_min\": " + String(BPM_MIN, 0) + ",\n";
  s += "    \"bpm_max\": " + String(BPM_MAX, 0) + ",\n";
  s += "    \"led_pin\": " + String(LED_PIN) + "\n";
  s += "  },\n";

  // --- Sante : modules en panne ---
  String pannes = faultList(true);
  s += "  \"health\": {\n";
  s += String("    \"all_ok\": ") + (pannes.length() ? "false" : "true") + ",\n";
  s += "    \"faults\": [" + pannes + "]\n";
  s += "  },\n";

  // --- Camera (image envoyee par un autre ESP32) ---
  s += "  \"camera\": {\n";
  s += String("    \"status\": \"") + camStatusText() + "\",\n";
  s += "    \"image_bytes\": " + String(imgLen) + ",\n";
  s += "    \"image_age_s\": " + (imgLen ? String((millis() - imgTimeMs) / 1000) : String(-1));
  if (withImage) s += ",\n    \"image\": \"";
  return s;
}

// Envoie une reponse HTTP 200 contenant le JSON.
// withImage = true -> ajoute le base64 de l'image a la fin.
void sendJson(WiFiClient& c, bool withImage) {
  String head = jsonHead(withImage);
  String tail = withImage ? "\"\n  }\n}" : "\n  }\n}";
  // Taille du base64 : chaque 3 octets d'entree donnent 4 octets de sortie
  size_t b64len = withImage ? ((imgLen + 2) / 3) * 4 : 0;
  size_t total  = head.length() + b64len + tail.length();

  // En-tete HTTP, avec Content-Length calcule a l'avance (obligatoire pour
  // que le navigateur sache ou s'arrete la reponse).
  c.printf("HTTP/1.1 200 OK\r\n"
           "Content-Type: application/json\r\n"
           "Access-Control-Allow-Origin: *\r\n"
           "Content-Length: %u\r\n"
           "Connection: close\r\n\r\n", (unsigned)total);
  c.print(head);

  if (withImage) {
    // Encodage base64 par blocs de 768 octets (pour eviter un buffer geant)
    const size_t CH = 768;
    unsigned char enc[CH / 3 * 4 + 4];
    for (size_t i = 0; i < imgLen; i += CH) {
      size_t n = min(CH, imgLen - i);
      size_t olen = 0;
      mbedtls_base64_encode(enc, sizeof(enc), &olen, imgBuf + i, n);
      c.write(enc, olen);
    }
  }
  c.print(tail);
}

// Envoie l'image JPEG brute (route /photo)
void sendPhoto(WiFiClient& c) {
  if (imgLen == 0) {
    c.print("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\nPas d'image");
    return;
  }
  c.printf("HTTP/1.1 200 OK\r\nContent-Type: image/jpeg\r\n"
           "Content-Length: %u\r\nConnection: close\r\n\r\n", (unsigned)imgLen);
  c.write(imgBuf, imgLen);
}

// ============================================================================
//  ENVOI AU SERVEUR VETPULSE PAR INTERNET
// ============================================================================
/*
  Toutes les 2 s, le meme JSON que /info part en HTTPS vers le serveur :
      POST <serveur>/stations/<code>/push     (JSON)
      POST <serveur>/stations/<code>/photo    (JPEG, seulement si la photo est nouvelle)
  L'application le lit sur le serveur : le telephone peut etre sur un autre reseau.

  - Code (VP-XXXXXXXX) et cle : tires au hasard au premier demarrage et gardes en
    memoire flash. Le code s'affiche sur l'OLED, on le tape dans l'application.
  - Adresse du serveur : SECRET_SERVER_URL, modifiable sans reprogrammer la carte
    sur la page  http://<ip de la carte>/config
  - loop() prepare les donnees, une tache separee les envoie : le Wi-Fi lent ne
    bloque ni les capteurs, ni l'ECG, ni le serveur local.
*/
const uint32_t CLOUD_EVERY_MS = 2000;
const uint32_t CLOUD_PHOTO_MS = 5000;

Preferences prefs;
String cloudUrl, cloudNewUrl, cloudCode, cloudKey;
String   cloudJson;                  // donnees en cours d'envoi (a la tache tant que cloudBusy)
uint8_t* cloudJpg = nullptr;
size_t   cloudJpgLen = 0;
volatile bool cloudBusy = false;     // true = la tache d'envoi travaille
volatile bool cloudTare = false;     // remise a zero demandee depuis l'application
volatile int  cloudLast = 0;         // dernier code HTTP (200 = recu, negatif = pas de connexion)
uint32_t cloudNextMs = 0, cloudFails = 0, cloudPhotoMs = 0;
unsigned long cloudPhotoSent = 0;
SemaphoreHandle_t cloudGo = nullptr;

int cloudPost(HTTPClient& http, WiFiClientSecure& tls, WiFiClient& plain, const char* path,
              const char* type, uint8_t* data, size_t len, String* answer) {
  String url = cloudUrl + "/stations/" + cloudCode + path;
  bool ok = url.startsWith("https://") ? http.begin(tls, url) : http.begin(plain, url);
  if (!ok) return -1;
  http.setConnectTimeout(8000);
  http.setTimeout(8000);
  http.addHeader("Content-Type", type);
  http.addHeader("X-Device-Key", cloudKey);
  http.addHeader("X-Local-IP", WiFi.localIP().toString());  // ajout par adresse IP depuis un iPhone
  int rc = http.POST(data, len);
  if (rc > 0) {
    String a = http.getString();     // a lire meme si on l'ignore : la connexion est reutilisee
    if (answer) *answer = a;
  }
  http.end();
  return rc;
}

void cloudTask(void*) {
  static WiFiClientSecure tls;
  static WiFiClient plain;
  static HTTPClient http;
  tls.setInsecure();                 // prototype : liaison chiffree, certificat du serveur non verifie
  http.setReuse(true);               // garde la connexion ouverte entre deux envois
  for (;;) {
    xSemaphoreTake(cloudGo, portMAX_DELAY);
    String answer;
    int rc = cloudPost(http, tls, plain, "/push", "application/json",
                       (uint8_t*)cloudJson.c_str(), cloudJson.length(), &answer);
    cloudJson = String();
    if (rc == 200) {
      if (answer.indexOf("\"tare\":true") >= 0) cloudTare = true;
      if (cloudJpg) cloudPost(http, tls, plain, "/photo", "image/jpeg", cloudJpg, cloudJpgLen, nullptr);
    } else {
      tls.stop();
      plain.stop();
      Serial.printf("[serveur] envoi refuse : %d\n", rc);
    }
    if (cloudJpg) { free(cloudJpg); cloudJpg = nullptr; }
    cloudLast = rc;
    cloudBusy = false;               // en dernier : loop() reprend la main sur les donnees
  }
}

// Seules les adresses simples sont acceptees (pas d'espace, de guillemet, ni de balise)
bool cloudUrlValid(const String& u) {
  if (!u.startsWith("https://") && !u.startsWith("http://")) return false;
  if (u.length() < 11 || u.length() > 120) return false;
  for (size_t i = 0; i < u.length(); i++) {
    char ch = u[i];
    if (!isalnum((unsigned char)ch) && !strchr(":/.-_", ch)) return false;
  }
  return true;
}

// A appeler apres wifiStart() : le hasard de l'ESP32 est de bonne qualite quand la radio est allumee
void cloudBegin() {
  prefs.begin("vetpulse", false);
  cloudCode = prefs.getString("code", "");
  cloudKey  = prefs.getString("key", "");
  if (cloudCode.length() != 11 || cloudKey.length() != 32) {
    const char* AB = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // 32 signes, sans I, O, 0, 1
    cloudCode = "VP-";
    cloudKey = "";
    for (int i = 0; i < 8; i++)  cloudCode += AB[esp_random() & 31];
    for (int i = 0; i < 32; i++) cloudKey  += AB[esp_random() & 31];
    prefs.putString("code", cloudCode);
    prefs.putString("key", cloudKey);
  }
  // Une adresse ecrite dans secrets.h apres coup remplace celle qui etait en memoire
  String built = SECRET_SERVER_URL;
  if (prefs.getString("built", "") != built) {
    prefs.putString("built", built);
    prefs.putString("url", built);
  }
  cloudUrl = prefs.getString("url", built);
  while (cloudUrl.endsWith("/")) cloudUrl.remove(cloudUrl.length() - 1);
  if (!cloudUrlValid(cloudUrl)) cloudUrl = "";
  Serial.println("Code de la station : " + cloudCode);
  Serial.println("Serveur : " + (cloudUrl.length() ? cloudUrl : String("aucun (voir /config)")));
  cloudGo = xSemaphoreCreateBinary();
  xTaskCreate(cloudTask, "cloud", 10240, NULL, 1, NULL);
}

// Appelee a chaque tour de loop()
void cloudService() {
  if (cloudTare) { cloudTare = false; tareFsr(); }
  if (cloudBusy) return;

  if (cloudNewUrl.length()) {
    cloudUrl = cloudNewUrl;
    cloudNewUrl = "";
    prefs.putString("url", cloudUrl);
    cloudFails = 0;
    cloudLast = 0;
    cloudNextMs = millis();
  }
  if (!cloudUrl.length() || WiFi.status() != WL_CONNECTED) return;
  if ((int32_t)(millis() - cloudNextMs) < 0) return;

  // En cas d'echecs repetes on espace les essais : 2, 4, 8, 16 puis 30 s
  if (cloudLast == 200 || cloudLast == 0) cloudFails = 0;
  else if (cloudFails < 5) cloudFails++;
  uint32_t every = CLOUD_EVERY_MS << cloudFails;
  cloudNextMs = millis() + (every > 30000 ? 30000 : every);

  cloudJson = jsonHead(false) + "\n  }\n}";
  bool jpegOk = imgLen > 4 && imgBuf[0] == 0xFF && imgBuf[1] == 0xD8 &&
                imgBuf[imgLen - 2] == 0xFF && imgBuf[imgLen - 1] == 0xD9;
  if (jpegOk && nbImages != cloudPhotoSent && millis() - cloudPhotoMs >= CLOUD_PHOTO_MS) {
    cloudJpg = (uint8_t*)malloc(imgLen);          // pas assez de memoire : la photo attendra
    if (cloudJpg) {
      memcpy(cloudJpg, imgBuf, imgLen);
      cloudJpgLen = imgLen;
      cloudPhotoSent = nbImages;
      cloudPhotoMs = millis();
    }
  }
  cloudBusy = true;
  xSemaphoreGive(cloudGo);
}

// ---------- Page /config : adresse du serveur ----------
String urlDecode(const String& s) {
  String o;
  for (size_t i = 0; i < s.length(); i++) {
    if (s[i] == '%' && i + 2 < s.length()) {
      char h[3] = {s[i + 1], s[i + 2], 0};
      o += (char)strtol(h, nullptr, 16);
      i += 2;
    } else o += (s[i] == '+') ? ' ' : s[i];
  }
  return o;
}

void sendConfig(WiFiClient& c, const char* note) {
  String st;
  if (!cloudUrl.length())     st = "aucun serveur";
  else if (cloudLast == 200)  st = "les donnees arrivent";
  else if (cloudLast == 0)    st = "premier envoi en cours";
  else { st = "erreur "; st += String((int)cloudLast); }
  String h = "<!DOCTYPE html><html lang='fr'><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
             "<title>VetPulse</title><body style='font:16px sans-serif;max-width:480px;margin:24px auto;padding:0 16px'>"
             "<h2>Station VetPulse</h2><p>Code a taper dans l'application :</p><p style='font-size:28px;font-weight:bold'>" + cloudCode + "</p>"
             "<form method='post' action='/config'><label>Adresse du serveur<br>"
             "<input name='url' value='" + cloudUrl + "' placeholder='https://...' style='width:100%;font-size:16px;padding:10px;box-sizing:border-box'></label>"
             "<p><button style='font-size:16px;padding:10px 18px'>Enregistrer</button></p></form>"
             "<p>Etat : " + st + "</p><p><b>" + note + "</b></p><p><a href='/report'>Voir les mesures</a></p></body></html>";
  c.printf("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: %u\r\nConnection: close\r\n\r\n", (unsigned)h.length());
  c.print(h);
}

void receiveConfig(WiFiClient& c, int contentLen) {
  String body;
  unsigned long t0 = millis();
  while ((int)body.length() < contentLen && contentLen <= 400 && millis() - t0 < 3000) {
    if (c.available()) body += (char)c.read();
    else { feedGps(); delay(1); }
  }
  String u = body.startsWith("url=") ? urlDecode(body.substring(4)) : String();
  u.trim();
  while (u.endsWith("/")) u.remove(u.length() - 1);
  if (cloudUrlValid(u)) {
    cloudNewUrl = u;                 // applique par cloudService() quand aucun envoi n'est en cours
    sendConfig(c, "Adresse enregistree. Rechargez la page dans quelques secondes.");
  } else sendConfig(c, "Adresse refusee : elle doit commencer par https://");
}

// ---------- Page de rapport ----------
// Cette page HTML est servie sur /report. Elle interroge /info toutes les
// secondes et affiche un mini-rapport ECG (courbe + indicateurs).
const char REPORT_HTML[] = R"HTML(<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Rapport ECG</title>
<style>
body{font-family:system-ui,sans-serif;margin:16px;color:#111}
h1{font-size:20px;margin:0 0 4px}
.sub{color:#555;font-size:13px;margin-bottom:12px}
.cards{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.card{border:1px solid #ccc;border-radius:8px;padding:8px 12px;min-width:150px}
.card b{display:block;font-size:22px}
.card span{font-size:12px;color:#555}
canvas{width:100%;border:1px solid #ccc;background:#fff}
.note{font-size:12px;color:#555;margin-top:8px}
button{padding:6px 12px}
@media print{button{display:none}}
</style></head><body>
<h1>Enregistrement ECG - une dérivation</h1>
<div class="sub" id="ts">Chargement...</div>
<div class="cards">
<div class="card"><b id="hr">-</b><span>Fréquence cardiaque (bpm)</span></div>
<div class="card"><b id="hrr">-</b><span>Min - max (bpm)</span></div>
<div class="card"><b id="rhy">-</b><span>Régularité du rythme (indicatif)</span></div>
<div class="card"><b id="sdnn">-</b><span>SDNN (ms)</span></div>
<div class="card"><b id="rmssd">-</b><span>RMSSD (ms)</span></div>
<div class="card"><b id="q">-</b><span>Qualité du signal</span></div>
<div class="card"><b id="tp">-</b><span>Température de peau IR (°C)</span></div>
<div class="card"><b id="fsr">-</b><span>Pression de l'animal (kPa)</span></div>
<div class="card"><b id="gps">-</b><span>Position GPS (lat, lon)</span></div>
<div class="card"><b id="bat">-</b><span>Batterie</span></div>
<div class="card"><b id="alert">-</b><span>Alerte BPM</span></div>
</div>
<canvas id="c" width="1250" height="250"></canvas>
<div class="note">Vitesse 25 mm/s, amplitude 10 mm/mV (papier ECG standard). Triangles rouges : ondes R détectées. Intervalles RR (ms) : <span id="rr">-</span></div>
<p><button onclick="window.print()">Imprimer / enregistrer en PDF</button> <button onclick="fetch('/tare').then(()=>alert('Tare effectuée'))">Tare (support vide)</button></p>
<div class="note">Enregistrement indicatif réalisé avec un module AD8232 (1 dérivation), non certifié médical. Ne remplace pas un ECG 12 dérivations ni un avis médical. Pression estimée à partir de 4 capteurs FSR : valeur indicative.</div>
<script>
// Parametres du trace ECG (25 mm/s, 10 mm/mV = papier standard)
const FS=250,MAX=FS*10,PXS=125,PXMV=50;
const cv=document.getElementById('c'),g=cv.getContext('2d'),W=cv.width,H=cv.height;
let buf=[],bufStart=0,lastIdx=null,peaks=new Set();
const RH={regular:'Régulier',irregular:'Irrégulier',undetermined:'Indéterminé'};
const QL={good:'Bon',no_contact:'Électrodes non en contact',low_signal:'Signal faible',saturated:'Signal saturé',starting:'Démarrage'};
const $=id=>document.getElementById(id);
const f=v=>(v==null?'-':v);
function grid(){
g.clearRect(0,0,W,H);g.lineWidth=.6;
for(let x=0;x<=W;x+=5){g.strokeStyle=(x%25)?'#f8d9d9':'#eaa0a0';g.beginPath();g.moveTo(x,0);g.lineTo(x,H);g.stroke();}
for(let y=0;y<=H;y+=5){g.strokeStyle=(y%25)?'#f8d9d9':'#eaa0a0';g.beginPath();g.moveTo(0,y);g.lineTo(W,y);g.stroke();}
}
function draw(){
grid();const mid=H/2;
g.strokeStyle='#000';g.lineWidth=1.4;g.beginPath();
buf.forEach((v,i)=>{const x=i*PXS/FS,y=mid-v*PXMV;if(i)g.lineTo(x,y);else g.moveTo(x,y);});
g.stroke();g.fillStyle='#d00';
peaks.forEach(p=>{const i=p-bufStart;if(i>=0&&i<buf.length){const x=i*PXS/FS;g.beginPath();g.moveTo(x,9);g.lineTo(x-5,0);g.lineTo(x+5,0);g.fill();}});
}
async function tick(){
try{
const d=await(await fetch('/info',{cache:'no-store'})).json();
const e=d.sensors.ad8232,m=d.sensors.mlx90614,r=e.recording,h=e.rhythm;
const fs=d.sensors.fsr,b=d.sensors.battery,al=d.alert;
const arr=r.ecg_mv,last=r.ecg_last_index;
if(lastIdx===null||last<lastIdx||last-lastIdx>=arr.length){buf=arr.slice();bufStart=last-arr.length;}
else if(last>lastIdx){buf=buf.concat(arr.slice(arr.length-(last-lastIdx)));}
lastIdx=last;
if(buf.length>MAX){const c=buf.length-MAX;buf=buf.slice(c);bufStart+=c;}
r.r_peaks_ms.forEach(t=>peaks.add(Math.round(t*FS/1000)));
$('ts').textContent=d.recorded_at?('Enregistré le '+d.recorded_at.replace('T',' à ').slice(0,22)):'Heure non synchronisée';
$('hr').textContent=f(h.heart_rate_bpm);
$('hrr').textContent=(h.heart_rate_min_bpm==null)?'-':h.heart_rate_min_bpm+' - '+h.heart_rate_max_bpm;
$('rhy').textContent=RH[h.regularity]||'-';
$('sdnn').textContent=f(h.sdnn_ms);
$('rmssd').textContent=f(h.rmssd_ms);
$('q').textContent=QL[e.signal_quality]||e.signal_quality;
$('tp').textContent=f(m.object_c);
$('fsr').textContent = fs&&fs.pressure_kpa!=null ? fs.pressure_kpa.toFixed(1) : '-';
const gp=d.sensors.gps;
$('gps').textContent = gp&&gp.valid&&gp.latitude!=null ? gp.latitude.toFixed(5)+', '+gp.longitude.toFixed(5) : (gp ? 'Pas de fix ('+gp.status+')' : '-');
$('bat').textContent = b ? (b.percent!=null ? b.percent+'% ('+b.voltage_v.toFixed(2)+'V)' : '-') : '-';
if(al){
  $('alert').textContent = al.bpm_alert ? '⚠ ALERTE' : 'OK';
  $('alert').style.color = al.bpm_alert ? '#d00' : '#080';
}
$('rr').textContent=h.rr_intervals_ms.length?h.rr_intervals_ms.join(', '):'-';
draw();
}catch(err){$('ts').textContent='Connexion perdue...';}
}
setInterval(tick,1000);tick();
</script></body></html>)HTML";

// Envoie la page HTML ci-dessus au client
void sendReport(WiFiClient& c) {
  size_t len = strlen(REPORT_HTML);
  c.printf("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n"
           "Content-Length: %u\r\nConnection: close\r\n\r\n", (unsigned)len);
  for (size_t i = 0; i < len; i += 1024)
    c.write((const uint8_t*)REPORT_HTML + i, min((size_t)1024, len - i));
}

// ---------- Reception de l'image ----------
// Lit "contentLen" octets dans imgBuf, avec un timeout de 5 s.
// Retourne true si toute l'image a ete recue.
bool receiveBody(WiFiClient& c, int contentLen) {
  if (contentLen <= 0 || contentLen > (int)MAX_IMG) {
    Serial.printf("Taille invalide : %d\n", contentLen);
    return false;
  }
  size_t got = 0;
  unsigned long t0 = millis();
  while (got < (size_t)contentLen && millis() - t0 < 5000) {
    int a = c.available();
    if (a > 0) {
      got += c.read(imgBuf + got, min((size_t)a, (size_t)contentLen - got));
      t0 = millis();   // reset du timeout a chaque octet recu
    } else if (!c.connected()) break;
    else { feedGps(); delay(1); }   // on en profite pour nourrir le GPS
  }
  if (got != (size_t)contentLen) return false;
  imgLen = got;
  imgTimeMs = millis();
  nbImages++;
  return true;
}

// ---------- Traitement d'une requete HTTP ----------
// Parse la premiere ligne (methode + chemin), lit les en-tetes, puis route
// vers la bonne fonction selon le chemin.
void handleClient(WiFiClient& c) {
  unsigned long t0 = millis();
  // Attend qu'une requete arrive (max 3 s)
  while (c.connected() && !c.available() && millis() - t0 < 3000) { feedGps(); delay(1); }
  if (!c.available()) { c.stop(); return; }

  // Ligne de requete : "GET /chemin HTTP/1.1"
  String req = c.readStringUntil('\n');
  req.trim();
  int sp1 = req.indexOf(' ');
  int sp2 = req.indexOf(' ', sp1 + 1);
  if (sp1 < 0 || sp2 < 0) { c.stop(); return; }
  String method = req.substring(0, sp1);
  String path   = req.substring(sp1 + 1, sp2);
  int q = path.indexOf('?');
  if (q >= 0) path = path.substring(0, q);   // on ignore les parametres d'URL

  // Lecture des en-tetes jusqu'a la ligne vide
  int contentLen = -1;
  t0 = millis();
  while (c.connected() && millis() - t0 < 3000) {
    if (!c.available()) { feedGps(); delay(1); continue; }
    String line = c.readStringUntil('\n');
    line.trim();
    if (line.length() == 0) break;
    String low = line;
    low.toLowerCase();
    if (low.startsWith("content-length:")) contentLen = low.substring(15).toInt();
  }

  // Routage
  if (method == "POST" && path == "/image") {
    // Un autre ESP32 nous envoie une photo JPEG
    if (receiveBody(c, contentLen)) {
      c.print("HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
      // Verification des marqueurs JPEG (0xFFD8 = debut, 0xFFD9 = fin)
      bool ok = imgLen > 4 && imgBuf[0] == 0xFF && imgBuf[1] == 0xD8 &&
                imgBuf[imgLen - 2] == 0xFF && imgBuf[imgLen - 1] == 0xD9;
      Serial.printf("Image #%lu : %u octets, JPEG %s\n",
                    nbImages, (unsigned)imgLen, ok ? "VALIDE" : "INVALIDE");
    } else {
      c.print("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
      Serial.println("Reception image echouee");
    }
  }
  else if (method == "GET" && (path == "/" || path == "/data")) sendJson(c, true);
  else if (method == "GET" && path == "/info")                  sendJson(c, false);
  else if (method == "GET" && path == "/report")                sendReport(c);
  else if (method == "GET" && path == "/photo")                 sendPhoto(c);
  else if (method == "GET" && path == "/config")                sendConfig(c, "");
  else if (method == "POST" && path == "/config")               receiveConfig(c, contentLen);
  else if (method == "GET" && path == "/tare") {
    // Tare FSR a la demande (support vide !)
    tareFsr();
    c.print("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n"
            "Access-Control-Allow-Origin: *\r\n"
            "Content-Length: 11\r\nConnection: close\r\n\r\n{\"ok\":true}");
  }
  else c.print("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");

  c.flush();
  c.stop();
}

// ---------- Affichage OLED ----------
// Dessine un mini-tableau de bord sur l'ecran :
//   Ligne 1 : IP + batterie
//   Ligne 2 : alerte BPM ou uptime + pression/image
//   Lignes suivantes : HR en gros, etat ECG, temperature/pression/batterie
void updateOLED() {
  if (!healthDue(hOled)) return;   // ecran en panne : saute

  // Re-essai d'initialisation si besoin
  if (!oledOk) {
    oledOk = oledTryInit();
    if (!oledOk) { healthBad(hOled); return; }
    healthGood(hOled);
  } else if (!i2cPresent(OLED_ADDR)) {
    // Ecran debranche en cours de route
    oledOk = false;
    healthBad(hOled);
    return;
  }

  // Calcul du HR courant (courte moyenne des RR)
  int rrN;
  float hrNow = NAN;
  portENTER_CRITICAL(&ecgMux);
  rrN = rrCount;
  if (rrN >= 1) {
    float sum = 0;
    for (int i = 0; i < rrN; i++) sum += rrBuf[i];
    hrNow = 60000.0f / (sum / rrN);
  }
  portEXIT_CRITICAL(&ecgMux);

  bool off = loPlusOff || loMinusOff;
  bool lp  = loPlusOff;
  bool lm  = loMinusOff;

  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  // ===== Ligne 1 : IP | separateur | batterie =====
  display.setCursor(0, 0);
  if (WiFi.status() == WL_CONNECTED) {
    display.print(WiFi.localIP().toString());
  } else {
    display.print("WiFi...");
  }
  display.drawLine(94, 0, 94, 8, SSD1306_WHITE);
  display.setCursor(98, 0);
  if (isnan(batPercent)) display.print("--%");
  else {
    display.print((int)batPercent);
    display.print("%");
  }

  // ===== Ligne 2 : une fois sur deux le code a taper dans l'application =====
  // (meme pendant une alerte : sans lui, on ne peut pas ajouter la station)
  display.setCursor(0, 9);
  if (cloudCode.length() && (millis() / 3000) % 2) {
    display.print(cloudCode);
    display.print(cloudLast == 200 ? " NET:OK" : " NET:--");
  } else if (bpmAlert) {
    display.print("!ALERTE BPM!");
  } else {
    display.print("t:");
    display.print(millis() / 1000);
    display.print("s ");
    if (fsrPressed && !isnan(fsrPressureKpa)) {
      display.print("P:");
      display.print(fsrPressureKpa, 1);
      display.print("kPa");
    } else {
      display.print("img:");
      display.print(nbImages);
    }
  }

  display.drawLine(0, 19, 127, 19, SSD1306_WHITE);

  // ===== HR en grand =====
  display.setTextSize(2);
  display.setCursor(0, 22);
  if (isnan(hrNow)) display.print("--");
  else               display.print((int)hrNow);
  display.setTextSize(1);
  display.setCursor(52, 24);
  display.print("bpm");
  display.setCursor(52, 34);
  display.print("RR:");
  display.print(rrN);

  // ===== Etat ECG =====
  display.setCursor(0, 42);
  display.print("ECG:");
  if (off) {
    display.print("OFF");
    if (lp) display.print(" L+");
    if (lm) display.print(" L-");
  } else {
    display.print("OK");
  }
  display.print(" GPS:");
  display.print(gpsValid ? "OK" : "--");

  // ===== Ligne 6 : temperature + pression + batterie =====
  display.setCursor(0, 51);
  display.print("O:");
  if (isnan(tObject)) display.print("--");
  else display.print(tObject, 1);
  display.print(" P:");
  if (isnan(fsrPressureKpa)) display.print("--");
  else display.print(fsrPressureKpa, 1);
  display.print("k");
  display.print(" B:");
  if (isnan(batVoltage)) display.print("--");
  else display.print(batVoltage, 1);
  display.print("V");

  display.display();
}

// ---------- setup / loop ----------
// Scan I2C pour lister les peripheriques connectes sur le bus (debug cable)
void i2cScan() {
  Serial.print("Scan I2C :");
  bool found = false;
  for (uint8_t a = 1; a < 127; a++) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0) { Serial.printf(" 0x%02X", a); found = true; }
  }
  Serial.println(found ? "  (GY-906 = 0x5A, OLED = 0x3C)" : " aucun appareil");
}

void setup() {
  Serial.begin(115200);
  delay(1500);   // Laisse le temps d'ouvrir le moniteur serie

  // Bus I2C : OLED + MLX90614
  Wire.begin(I2C_SDA, I2C_SCL);
  Wire.setTimeOut(50);   // Un peripherique I2C bloque ne gele pas la carte
  i2cScan();

  // ---- OLED ----
  if (display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR)) {
    oledOk = true;
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0, 0);
    display.println("ECG Monitor");
    display.println("Demarrage...");
    display.display();
    Serial.println("OLED OK");
  } else {
    oledOk = false;
    healthBad(hOled);
    Serial.println("OLED introuvable : saute, nouvel essai en arriere-plan");
  }

  // ---- LED ----
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);

  // ---- GPS (UART1 : RX = GPIO20, TX = GPIO21) ----
  gpsSerial.setRxBufferSize(1024);
  gpsSerial.begin(GPS_BAUD, SERIAL_8N1, GPS_RX_PIN, GPS_TX_PIN);
  gpsLastDataMs = millis();

  // ---- Premiere lecture du capteur de temperature ----
  readTemperature();

  // ---- Configuration ADC ----
  pinMode(LO_PLUS, INPUT);    // LO+ est maintenant sur GPIO10 (digital)
  pinMode(LO_MINUS, INPUT);
  analogReadResolution(12);   // 12 bits = valeurs 0..4095
  analogSetPinAttenuation(ECG_PIN, ADC_11db);   // Plage 0..3.3 V environ
  for (int i = 0; i < N_FSR; i++) {
    pinMode(FSR_PINS[i], INPUT);
    analogSetPinAttenuation(FSR_PINS[i], ADC_11db);
  }

  // ---- Verification que BAT_PIN a bien un ADC ----
  // digitalPinToAnalogChannel retourne un numero de canal ADC, ou -1 si la
  // broche n'a pas d'ADC. C'est notre garde-fou contre une erreur de cablage.
  batAdcSupported = (digitalPinToAnalogChannel(BAT_PIN) >= 0);
  if (batAdcSupported) {
    analogSetPinAttenuation(BAT_PIN, ADC_11db);
  } else {
    Serial.printf("[battery] GPIO%d n'a pas d'entree analogique : mesure sautee.\n", BAT_PIN);
    Serial.println("          (Verifiez le pont diviseur sur GPIO5.)");
  }

  // ---- Premieres lectures FSR + tare ----
  readFsr();
  if (TARE_AT_BOOT) tareFsr();
  readBattery();

  // ---- Lancement de la tache ECG ----
  // Elle tournera a 250 Hz en parallele de loop() (coeur FreeRTOS).
  xTaskCreate(ecgTask, "ecg", 4096, NULL, 2, NULL);

  // ---- WiFi : non bloquant, le serveur demarre des que la connexion est la ----
  wifiStart();

  // ---- Envoi au serveur VetPulse ----
  cloudBegin();

  updateOLED();
}

// ---------- loop() ----------
// Boucle principale : ordonnance les lectures et le serveur HTTP.
// Aucune fonction bloquante : chaque tache est appelee a intervalle regulier.
unsigned long lastPrintMs = 0;
unsigned long lastOledMs  = 0;

void loop() {
  // GPS : a chaque tour (caractere par caractere)
  feedGps();
  updateGps();
  gpsWatchdog();

  // WiFi : gestion connexion / reconnexion
  wifiService();

  // Serveur VetPulse : un envoi toutes les 2 s
  cloudService();

  // Temperature : toutes les 1 s
  if (millis() - lastSensorMs >= 1000) {
    lastSensorMs = millis();
    readTemperature();
  }

  // FSR : toutes les 100 ms
  if (millis() - lastFsrMs >= 100) {
    lastFsrMs = millis();
    readFsr();
  }

  // Batterie : toutes les 2 s
  if (millis() - lastBatMs >= 2000) {
    lastBatMs = millis();
    readBattery();
  }

  // Log serie : toutes les 2 s
  if (millis() - lastPrintMs >= 2000) {
    lastPrintMs = millis();
    String pannes = faultList(false);
    if (!pannes.length()) pannes = "aucune";
    Serial.printf("T=%.1fC | P=%.2fkPa (total %.0fg ; F[g]=%.0f/%.0f/%.0f/%.0f ; %d/4 OK) | Bat %.2fV | ECG %s | Alert %s | GPS %s sat=%d %.6f,%.6f | PANNES: %s\n",
                  tObject, fsrPressureKpa, fsrTotalG,
                  fsr[0].netG, fsr[1].netG, fsr[2].netG, fsr[3].netG, fsrValidCount,
                  batVoltage,
                  (loPlusOff || loMinusOff) ? "OFF" : "OK",
                  bpmAlert ? "ON" : "off",
                  gpsStatusText(), gpsSats, gpsLat, gpsLon,
                  pannes.c_str());
  }

  // OLED + alerte BPM : toutes les 300 ms
  if (millis() - lastOledMs >= 300) {
    lastOledMs = millis();
    updateOLED();

    // Recuperer le HR courant et mettre a jour LED
    float hrCur = NAN;
    portENTER_CRITICAL(&ecgMux);
    int rrN = rrCount;
    if (rrN >= 1) {
      float sum = 0;
      for (int i = 0; i < rrN; i++) sum += rrBuf[i];
      hrCur = 60000.0f / (sum / rrN);
    }
    portEXIT_CRITICAL(&ecgMux);
    updateAlert(hrCur);
  }

  // Serveur HTTP : traite une requete si un client est connecte
  if (wifiWasUp && serverStarted) {
    WiFiClient c = server.available();
    if (c) handleClient(c);
  }
}