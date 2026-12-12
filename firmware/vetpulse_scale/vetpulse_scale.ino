/*
  VetPulse — water-bowl scale, firmware 1.0.0
  Load cell -> HX711 -> ESP32 -> Wi-Fi -> POST <API_URL>/scales/ingest (JSON) -> VetPulse app.

  Before compiling:
    1. copy config.example.h  -> config.h   and set the HX711 pins of YOUR board (no default on purpose);
    2. copy secrets.example.h -> secrets.h  (or run tools/provision_scale.py, which writes it for you).
    Both files are git-ignored: never commit the device secret.
  Libraries (Arduino Library Manager): "HX711 Arduino Library" (bogde), "ArduinoJson" (v7).

  Serial monitor (115200 baud, line ending "Newline"):
    tare          empty the scale (bowl removed), then type this: sets the zero
    cal <grams>   put a known weight (e.g. "cal 500") on the scale: computes the calibration factor
    read          prints the current weight
    info          prints calibration, Wi-Fi, queue and last server reply
  Calibration is saved in flash (NVS). Until it is done, nothing is sent.

  Smoothing: ~10 raw samples/s; each second keeps the median of those samples; each measurement sent
  is the median of the last SEND_EVERY_S one-second values. The server does the bowl analysis.

  Delivery: measurements wait in a bounded queue (QUEUE_MAX). Each has a unique id "b<boot>-<seq>"
  (boot counter kept in NVS), so a measurement resent after a lost reply is stored once by the server.
  The server answers with the accepted / duplicate / rejected ids, which are then dropped from the queue.
  Network errors: exponential back-off from 5 s to 5 min. Wi-Fi drops: automatic reconnection.
*/
#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include <HX711.h>
#include <time.h>
#include "config.h"
#include "secrets.h"

#if !defined(HX711_DOUT_PIN) || !defined(HX711_SCK_PIN)
#error "Set HX711_DOUT_PIN and HX711_SCK_PIN in config.h to the GPIOs you actually wired (see README)."
#endif
#ifndef SEND_EVERY_S
#define SEND_EVERY_S 15
#endif
#ifndef QUEUE_MAX
#define QUEUE_MAX 240          // 1 hour at 15 s; when full, the oldest unsent measurement is dropped
#endif
#ifndef BATCH_MAX
#define BATCH_MAX 20
#endif

static const char *FW = "scale-1.0.0";

HX711 hx;
Preferences prefs;

struct Meas { uint32_t seq; float grams; uint32_t atMs; };
Meas queue_[QUEUE_MAX];
int qHead = 0, qLen = 0;
uint32_t bootNo = 0, seqNo = 0, dropped = 0;

long offset_ = 0;
float factor_ = 0;            // raw units per gram; 0 = not calibrated

float secBuf[60]; int secLen = 0;           // one-second medians since the last measurement
long rawBuf[16]; int rawLen = 0;            // raw samples of the current second
uint32_t lastSecond = 0, lastMeasure = 0;

uint32_t backoffMs = 5000, nextSendAt = 0, lastWifiTry = 0;
int lastHttp = 0; bool authRefused = false;

// ---------- helpers ----------
template <typename T> T medianOf(T *v, int n) {
  T tmp[64]; n = min(n, 64);
  for (int i = 0; i < n; i++) tmp[i] = v[i];
  for (int i = 1; i < n; i++) { T x = tmp[i]; int j = i - 1; while (j >= 0 && tmp[j] > x) { tmp[j + 1] = tmp[j]; j--; } tmp[j + 1] = x; }
  return n % 2 ? tmp[n / 2] : (tmp[n / 2 - 1] + tmp[n / 2]) / 2;
}

long rawMedian(int n) {
  long v[32]; int k = 0;
  for (int i = 0; i < n && i < 32; i++) if (hx.wait_ready_timeout(300)) v[k++] = hx.read();
  return k ? medianOf(v, k) : 0;
}

float toGrams(long raw) { return factor_ ? (raw - offset_) / factor_ : NAN; }

void push(float g) {
  if (qLen == QUEUE_MAX) { qHead = (qHead + 1) % QUEUE_MAX; qLen--; dropped++; }
  queue_[(qHead + qLen) % QUEUE_MAX] = { ++seqNo, g, millis() };
  qLen++;
}

void removeIds(JsonArrayConst ids) {
  for (JsonVariantConst v : ids) {
    const char *id = v.is<const char *>() ? v.as<const char *>() : (v["measurement_id"] | "");
    uint32_t b = 0, s = 0;
    if (sscanf(id, "b%u-%u", &b, &s) != 2 || b != bootNo) continue;
    for (int i = 0; i < qLen; i++) {
      Meas &m = queue_[(qHead + i) % QUEUE_MAX];
      if (m.seq == s) { m.seq = 0; break; }   // mark sent
    }
  }
  while (qLen && queue_[qHead].seq == 0) { qHead = (qHead + 1) % QUEUE_MAX; qLen--; }
  // compact holes left in the middle
  int w = 0;
  for (int i = 0; i < qLen; i++) { Meas m = queue_[(qHead + i) % QUEUE_MAX]; if (m.seq) queue_[(qHead + w++) % QUEUE_MAX] = m; }
  qLen = w;
}

bool clockSynced() { return time(nullptr) > 1700000000; }

// ---------- network ----------
void ensureWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  if (millis() - lastWifiTry < 15000) return;
  lastWifiTry = millis();
  Serial.println("[wifi] reconnecting...");
  WiFi.disconnect();
  WiFi.begin(WIFI_SSID, WIFI_PASS);
}

void sendBatch() {
  if (!qLen || millis() < nextSendAt || WiFi.status() != WL_CONNECTED) return;
  JsonDocument doc;
  doc["device_id"] = DEVICE_ID;
  doc["fw"] = FW;
  JsonArray arr = doc["measurements"].to<JsonArray>();
  uint32_t now = millis();
  bool synced = clockSynced();
  for (int i = 0; i < qLen && i < BATCH_MAX; i++) {
    Meas &m = queue_[(qHead + i) % QUEUE_MAX];
    JsonObject o = arr.add<JsonObject>();
    char id[24]; snprintf(id, sizeof id, "b%u-%u", (unsigned)bootNo, (unsigned)m.seq);
    o["measurement_id"] = id;
    o["grams"] = roundf(m.grams * 10) / 10;
    o["age_ms"] = now - m.atMs;
    if (synced) o["ts"] = (double)time(nullptr) * 1000.0 - (double)(now - m.atMs);
  }
  String body; serializeJson(doc, body);

  String url = String(API_URL) + "/scales/ingest";
  HTTPClient http;
  WiFiClientSecure tls;
  WiFiClient plain;
  bool begun;
  if (url.startsWith("https://")) {
#ifdef ROOT_CA
    tls.setCACert(ROOT_CA);
    begun = http.begin(tls, url);
#else
    Serial.println("[http] HTTPS needs ROOT_CA in secrets.h: not sending"); nextSendAt = millis() + 60000; return;
#endif
  } else {
#ifdef ALLOW_PLAIN_HTTP
    begun = http.begin(plain, url);   // local test server only
#else
    Serial.println("[http] plain HTTP refused: use HTTPS, or define ALLOW_PLAIN_HTTP for a local test server"); nextSendAt = millis() + 60000; return;
#endif
  }
  if (!begun) { nextSendAt = millis() + backoffMs; return; }
  http.setTimeout(8000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Id", DEVICE_ID);
  http.addHeader("X-Device-Secret", DEVICE_SECRET);
  lastHttp = http.POST(body);
  if (lastHttp == 200) {
    JsonDocument res;
    if (!deserializeJson(res, http.getString())) {
      removeIds(res["accepted"].as<JsonArrayConst>());
      removeIds(res["duplicate"].as<JsonArrayConst>());
      removeIds(res["rejected"].as<JsonArrayConst>());
    }
    authRefused = false; backoffMs = 5000; nextSendAt = millis() + 500;   // drain the backlog quickly
  } else if (lastHttp == 401) {
    authRefused = true; Serial.println("[http] 401: device id or secret refused by the server");
    nextSendAt = millis() + 300000;
  } else {
    Serial.printf("[http] error %d, retry in %u s\n", lastHttp, (unsigned)(backoffMs / 1000));
    nextSendAt = millis() + backoffMs; backoffMs = min<uint32_t>(backoffMs * 2, 300000);
  }
  http.end();
}

// ---------- serial commands ----------
void serialCommands() {
  if (!Serial.available()) return;
  String line = Serial.readStringUntil('\n'); line.trim();
  if (line == "tare") {
    offset_ = rawMedian(20); prefs.putLong("offset", offset_);
    Serial.printf("[cal] zero set (raw %ld). Now put a known weight and type: cal <grams>\n", offset_);
  } else if (line.startsWith("cal ")) {
    float ref = line.substring(4).toFloat();
    long raw = rawMedian(20);
    if (ref <= 0 || raw == offset_) { Serial.println("[cal] give a positive weight in grams, after 'tare'"); return; }
    factor_ = (raw - offset_) / ref; prefs.putFloat("factor", factor_);
    Serial.printf("[cal] factor %.4f raw/g saved. Check with: read\n", factor_);
  } else if (line == "read") {
    Serial.printf("[read] %.1f g (raw %ld)\n", toGrams(rawMedian(10)), rawMedian(1));
  } else if (line == "info") {
    Serial.printf("fw %s  device %s  boot %u\n", FW, DEVICE_ID, (unsigned)bootNo);
    Serial.printf("calibrated %s  offset %ld  factor %.4f\n", factor_ ? "yes" : "NO", offset_, factor_);
    Serial.printf("wifi %s  ip %s  clock %s\n", WiFi.status() == WL_CONNECTED ? "up" : "down", WiFi.localIP().toString().c_str(), clockSynced() ? "synced" : "not synced");
    Serial.printf("queue %d/%d  dropped %u  last http %d%s\n", qLen, QUEUE_MAX, (unsigned)dropped, lastHttp, authRefused ? " (secret refused)" : "");
  }
}

void setup() {
  Serial.begin(115200);
  delay(200);
  prefs.begin("vpscale", false);
  bootNo = prefs.getUInt("boot", 0) + 1; prefs.putUInt("boot", bootNo);
  offset_ = prefs.getLong("offset", 0); factor_ = prefs.getFloat("factor", 0);
  hx.begin(HX711_DOUT_PIN, HX711_SCK_PIN);
  WiFi.mode(WIFI_STA); WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS); lastWifiTry = millis();
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  Serial.printf("\nVetPulse scale %s, boot %u. Type 'info'.%s\n", FW, (unsigned)bootNo, factor_ ? "" : " NOT CALIBRATED: type 'tare' then 'cal <grams>'.");
  lastSecond = lastMeasure = millis();
}

void loop() {
  serialCommands();
  ensureWifi();
  if (hx.is_ready() && rawLen < 16) rawBuf[rawLen++] = hx.read();
  if (millis() - lastSecond >= 1000) {
    lastSecond = millis();
    if (rawLen && factor_) { if (secLen < 60) secBuf[secLen++] = toGrams(medianOf(rawBuf, rawLen)); }
    rawLen = 0;
  }
  if (millis() - lastMeasure >= SEND_EVERY_S * 1000UL) {
    lastMeasure = millis();
    if (secLen) push(medianOf(secBuf, secLen));
    else if (!factor_) Serial.println("[scale] not calibrated: nothing sent");
    else Serial.println("[scale] HX711 not responding: check wiring and pins");
    secLen = 0;
  }
  sendBatch();
  delay(20);
}
