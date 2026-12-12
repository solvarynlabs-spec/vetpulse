/*
 * VetPulse collar firmware — ESP32 / ESP32-S3 (Arduino core 3.x + NimBLE-Arduino 2.x)
 *
 * Sensors:  AD8232 ECG (ADC)  ·  DS18B20 temperature (OneWire)  ·  MPU-6050 IMU (I2C)
 *           4 × FSR pressure (ADC, VP-Leg model)  ·  NEO-6M GPS (UART2)
 * Uplink:   Wi-Fi + HTTP. Every uploadSec the collar POSTs its readings as JSON to the VetPulse server:
 *             POST <server>/ingest/<collar name>      header X-Device-Key: <secret>
 *             {"hr","tp","ac","gy","fp","st","la","lo","bt","sm","ch","ok","fw"}
 *           and an 8-second ECG strip once a minute: {"ecg":{"fs":125,"samples":[µV…]}}
 *           Readings that cannot be sent (no network) are kept (last 40) and sent again later.
 *           GET http://<collar ip>/info returns the collar's identity as JSON (discovery on the farm network).
 * BLE:      only to pair the collar with the app and give it the farm Wi-Fi + server address:
 *   service    7a1e0001-5c3b-4c8e-9a51-1f6f3c0d7e01
 *   telemetry  7a1e0002-…  notify  same JSON (live view while the phone is next to the animal)
 *   ecg        7a1e0003-…  notify  int16 LE µV samples, 20 per packet
 *   config     7a1e0004-…  write   JSON {"cmd":"rate"|"calibrate"|"ota"|"wifi"|"reboot", …}
 *              {"cmd":"wifi","ssid":"…","pass":"…","server":"http://192.168.1.20:8000","key":"…"}
 *   info       7a1e0005-…  read    JSON {"fw","model"}
 *   battery    0x180F / 0x2A19 (standard)
 * Libraries: NimBLE-Arduino, OneWire, DallasTemperature, Adafruit MPU6050, TinyGPSPlus, ArduinoJson 7
 *            (HTTPClient, WebServer, WiFi, Preferences and ESPmDNS come with the ESP32 Arduino core)
 */
#include <NimBLEDevice.h>
#include <ArduinoJson.h>
#include <Wire.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Adafruit_MPU6050.h>
#include <TinyGPSPlus.h>
#include <HTTPUpdate.h>
#include <HTTPClient.h>
#include <WiFi.h>
#include <Preferences.h>
#include <WebServer.h>
#include <ESPmDNS.h>

#define FW_VERSION   "1.5.0"
#define MODEL        "VP-Collar"
#define PIN_ECG      34
#define PIN_ECG_LO1  32
#define PIN_ECG_LO2  33
#define PIN_ONEWIRE  4
#define PIN_BATT     35
#define PIN_SOLAR    36
static const int PIN_FSR[4] = {25, 26, 27, 39};

static const char* SVC  = "7a1e0001-5c3b-4c8e-9a51-1f6f3c0d7e01";
static const char* TEL  = "7a1e0002-5c3b-4c8e-9a51-1f6f3c0d7e01";
static const char* ECG  = "7a1e0003-5c3b-4c8e-9a51-1f6f3c0d7e01";
static const char* CFG  = "7a1e0004-5c3b-4c8e-9a51-1f6f3c0d7e01";
static const char* INFO = "7a1e0005-5c3b-4c8e-9a51-1f6f3c0d7e01";

OneWire oneWire(PIN_ONEWIRE);
DallasTemperature tempSensor(&oneWire);
Adafruit_MPU6050 mpu;
TinyGPSPlus gps;
Preferences prefs;

NimBLECharacteristic *chTel, *chEcg, *chBatt;
WebServer http(80);
bool wifiUp = false;
String server, deviceKey;               // e.g. "http://192.168.1.20:8000" and the collar's secret
#define ECG_STRIP 1000                  // 8 s at 125 Hz
int16_t strip[ECG_STRIP]; uint16_t stripN = 0; uint32_t nextStrip = 60000;
char devName[24];

// ---- store-and-forward: readings that could not be sent wait here (oldest dropped first)
#define BACKLOG 40
String backlog[BACKLOG]; uint8_t blHead = 0, blCount = 0;
void keep(const String& json) {
  backlog[(blHead + blCount) % BACKLOG] = json;
  if (blCount < BACKLOG) blCount++; else blHead = (blHead + 1) % BACKLOG;
}

// ---- Wi-Fi station: join the farm network with credentials provisioned over BLE
void startWifi() {
  String ssid = prefs.getString("ssid", "");
  server = prefs.getString("server", "");
  deviceKey = prefs.getString("key", "");
  if (!ssid.length()) return;
  WiFi.mode(WIFI_STA);
  WiFi.setHostname(devName);
  WiFi.begin(ssid.c_str(), prefs.getString("pass", "").c_str());
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) delay(250);
  wifiUp = WiFi.status() == WL_CONNECTED;
  if (!wifiUp) return;
  MDNS.begin(devName);  // reachable as <name>.local
  http.on("/info", []() {
    JsonDocument d; d["name"] = devName; d["mac"] = WiFi.macAddress(); d["model"] = MODEL; d["fw"] = FW_VERSION; d["rssi"] = WiFi.RSSI();
    d["server"] = server.length() > 0;
    String out; serializeJson(d, out);
    http.sendHeader("Access-Control-Allow-Origin", "*");
    http.send(200, "application/json", out);
  });
  http.begin();
}

// ---- HTTP POST of one JSON document to the VetPulse server; true when the server accepted it
bool postJson(const String& body) {
  if (WiFi.status() != WL_CONNECTED || !server.length()) return false;
  HTTPClient c;
  c.setTimeout(4000);
  if (!c.begin(server + "/ingest/" + devName)) return false;
  c.addHeader("Content-Type", "application/json");
  if (deviceKey.length()) c.addHeader("X-Device-Key", deviceKey);
  int code = c.POST(body);
  c.end();
  return code >= 200 && code < 300;
}

void upload(const String& json) {
  // send what is waiting first, in order; stop at the first failure
  while (blCount && postJson(backlog[blHead])) { backlog[blHead] = ""; blHead = (blHead + 1) % BACKLOG; blCount--; }
  if (blCount || !postJson(json)) keep(json);
}

volatile bool connected = false;

uint16_t sampleHz = 125;      // ECG sampling rate
uint16_t uploadSec = 10;      // telemetry interval
float tempOffset = 0, accOffset[3] = {0, 0, 0};
uint8_t sensorsOk = 0;        // bitmask ecg|temp|imu|pressure|gps

// ---- heart rate: simple R-peak detector on the ECG stream (Pan-Tompkins-like derivative threshold)
int16_t lastEcg = 0; uint32_t lastPeakMs = 0; float hrAvg = 0; int32_t thr = 400;
void onEcgSample(int16_t uv) {
  int32_t d = uv - lastEcg; lastEcg = uv;
  uint32_t now = millis();
  if (d > thr && now - lastPeakMs > 250) {
    if (lastPeakMs) { float bpm = 60000.0f / (now - lastPeakMs); if (bpm > 20 && bpm < 220) hrAvg = hrAvg ? hrAvg * 0.8f + bpm * 0.2f : bpm; }
    lastPeakMs = now;
  }
  thr = (thr * 63 + abs(d) * 4) / 64;   // adaptive threshold
}

// ---- activity / steps from IMU magnitude
float activity = 0; uint32_t steps = 0; bool stepHigh = false;

int batteryPct() {
  float v = analogReadMilliVolts(PIN_BATT) * 2 / 1000.0f;           // 1:2 divider
  return constrain((int)((v - 3.3f) / (4.2f - 3.3f) * 100), 0, 100);
}
int solarMw() { return analogReadMilliVolts(PIN_SOLAR) / 10; }      // INA219 in production

class ServerCb : public NimBLEServerCallbacks {
  void onConnect(NimBLEServer* s, NimBLEConnInfo& info) override { connected = true; s->updateConnParams(info.getConnHandle(), 12, 24, 0, 400); }
  void onDisconnect(NimBLEServer*, NimBLEConnInfo&, int) override { connected = false; NimBLEDevice::startAdvertising(); }
};

class ConfigCb : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic* c, NimBLEConnInfo&) override {
    JsonDocument doc;
    if (deserializeJson(doc, c->getValue().c_str())) return;
    String cmd = doc["cmd"] | "";
    if (cmd == "rate") {
      sampleHz = doc["hz"] | sampleHz; uploadSec = doc["upload"] | uploadSec;
      prefs.putUShort("hz", sampleHz); prefs.putUShort("up", uploadSec);
    } else if (cmd == "calibrate") {
      String s = doc["sensor"] | "";
      if (s == "imu") { sensors_event_t a, g, t; mpu.getEvent(&a, &g, &t); accOffset[0] = a.acceleration.x; accOffset[1] = a.acceleration.y; accOffset[2] = a.acceleration.z - 9.81f; }
      if (s == "temp" && doc["ref"].is<float>()) { tempSensor.requestTemperatures(); tempOffset = doc["ref"].as<float>() - tempSensor.getTempCByIndex(0); prefs.putFloat("toff", tempOffset); }
    } else if (cmd == "ota") {
      String url = doc["url"] | "";
      if (WiFi.status() == WL_CONNECTED && url.length()) { WiFiClient client; httpUpdate.update(client, url); }
    } else if (cmd == "wifi") {
      prefs.putString("ssid", doc["ssid"] | "");
      prefs.putString("pass", doc["pass"] | "");
      if (doc["server"].is<const char*>()) prefs.putString("server", doc["server"].as<const char*>());
      if (doc["key"].is<const char*>()) prefs.putString("key", doc["key"].as<const char*>());
      WiFi.disconnect(true);
      startWifi();
    } else if (cmd == "reboot") {
      ESP.restart();
    }
  }
};

void setupBle() {
  char name[24];
  uint8_t mac[6]; esp_read_mac(mac, ESP_MAC_BT);
  snprintf(name, sizeof name, "VetPulse-C%02X%02X", mac[4], mac[5]);
  strncpy(devName, name, sizeof devName);
  NimBLEDevice::init(name);
  NimBLEDevice::setMTU(247);
  NimBLEServer* srv = NimBLEDevice::createServer();
  srv->setCallbacks(new ServerCb());
  NimBLEService* svc = srv->createService(SVC);
  chTel = svc->createCharacteristic(TEL, NIMBLE_PROPERTY::NOTIFY | NIMBLE_PROPERTY::READ);
  chEcg = svc->createCharacteristic(ECG, NIMBLE_PROPERTY::NOTIFY);
  svc->createCharacteristic(CFG, NIMBLE_PROPERTY::WRITE)->setCallbacks(new ConfigCb());
  NimBLECharacteristic* info = svc->createCharacteristic(INFO, NIMBLE_PROPERTY::READ);
  info->setValue("{\"fw\":\"" FW_VERSION "\",\"model\":\"" MODEL "\"}");
  svc->start();
  NimBLEService* bat = srv->createService("180F");
  chBatt = bat->createCharacteristic("2A19", NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::NOTIFY);
  bat->start();
  NimBLEAdvertising* adv = NimBLEDevice::getAdvertising();
  adv->addServiceUUID(SVC);
  adv->setName(name);
  adv->start();
}

void setup() {
  Serial.begin(115200);
  prefs.begin("vetpulse", false);
  sampleHz = prefs.getUShort("hz", 125); uploadSec = prefs.getUShort("up", 10); tempOffset = prefs.getFloat("toff", 0);
  pinMode(PIN_ECG_LO1, INPUT); pinMode(PIN_ECG_LO2, INPUT);
  tempSensor.begin();
  if (tempSensor.getDeviceCount() > 0) sensorsOk |= 0b00010;
  Wire.begin();
  if (mpu.begin()) { sensorsOk |= 0b00100; mpu.setAccelerometerRange(MPU6050_RANGE_4_G); mpu.setGyroRange(MPU6050_RANGE_500_DEG); }
  Serial2.begin(9600, SERIAL_8N1, 16, 17);
  sensorsOk |= 0b00001 | 0b01000;  // ECG + FSR are passive analog inputs
  setupBle();
  startWifi();
}

int16_t ecgBuf[20]; uint8_t ecgN = 0;
uint32_t nextSample = 0, nextImu = 0, nextTel = 0, nextWifiTry = 0;

void loop() {
  uint32_t us = micros();
  if (wifiUp) http.handleClient();
  if (!wifiUp && prefs.isKey("ssid") && millis() > nextWifiTry) { nextWifiTry = millis() + 60000; startWifi(); }
  // ---- ECG at sampleHz
  if ((int32_t)(us - nextSample) >= 0) {
    nextSample = us + 1000000UL / sampleHz;
    bool leadOff = digitalRead(PIN_ECG_LO1) || digitalRead(PIN_ECG_LO2);
    int16_t uv = leadOff ? 0 : (int16_t)((analogReadMilliVolts(PIN_ECG) - 1650) * 1000 / 1100);
    if (!leadOff) onEcgSample(uv);
    if (stripN < ECG_STRIP) strip[stripN++] = uv;
    ecgBuf[ecgN++] = uv;
    if (ecgN == 20) { if (connected) { chEcg->setValue((uint8_t*)ecgBuf, sizeof ecgBuf); chEcg->notify(); } ecgN = 0; }
  }
  // ---- IMU at 50 Hz
  if (millis() >= nextImu && (sensorsOk & 0b00100)) {
    nextImu = millis() + 20;
    sensors_event_t a, g, t; mpu.getEvent(&a, &g, &t);
    float mag = sqrtf(sq(a.acceleration.x - accOffset[0]) + sq(a.acceleration.y - accOffset[1]) + sq(a.acceleration.z - accOffset[2])) / 9.81f;
    activity = activity * 0.995f + fabsf(mag - 1.0f) * 100 * 0.005f * 20;
    if (!stepHigh && mag > 1.25f) { stepHigh = true; steps++; } else if (stepHigh && mag < 1.05f) stepHigh = false;
  }
  while (Serial2.available()) gps.encode(Serial2.read());
  if (gps.location.isValid()) sensorsOk |= 0b10000;

  // ---- telemetry every uploadSec: JSON over HTTP to the server (and BLE notify when the phone is connected)
  if (millis() >= nextTel) {
    nextTel = millis() + uploadSec * 1000UL;
    tempSensor.requestTemperatures();
    float tc = tempSensor.getTempCByIndex(0) + tempOffset;
    sensors_event_t a, g, t; mpu.getEvent(&a, &g, &t);
    float fsr[4], sum = 0; for (int i = 0; i < 4; i++) { fsr[i] = analogRead(PIN_FSR[i]); sum += fsr[i]; }
    JsonDocument d;
    d["hr"] = (int)roundf(hrAvg);
    d["tp"] = roundf(tc * 100) / 100;
    JsonArray ac = d["ac"].to<JsonArray>(); ac.add(a.acceleration.x / 9.81f); ac.add(a.acceleration.y / 9.81f); ac.add(a.acceleration.z / 9.81f);
    JsonArray gy = d["gy"].to<JsonArray>(); gy.add(g.gyro.x * 57.3f); gy.add(g.gyro.y * 57.3f); gy.add(g.gyro.z * 57.3f);
    if (sum > 100) { JsonArray fp = d["fp"].to<JsonArray>(); for (int i = 0; i < 4; i++) fp.add(roundf(fsr[i] / sum * 1000) / 10); }
    d["st"] = steps;
    if (gps.location.isValid()) { d["la"] = gps.location.lat(); d["lo"] = gps.location.lng(); }
    int bt = batteryPct(); d["bt"] = bt; d["sm"] = solarMw(); d["ch"] = solarMw() > 20 ? 1 : 0; d["ok"] = sensorsOk; d["fw"] = FW_VERSION;
    String out; serializeJson(d, out);
    if (connected) { chTel->setValue((uint8_t*)out.c_str(), out.length()); chTel->notify(); uint8_t b = bt; chBatt->setValue(&b, 1); chBatt->notify(); }
    upload(out);
  }
  // ---- 8 s ECG strip to the server every 60 s (server-side Pan-Tompkins analysis)
  if (millis() >= nextStrip && stripN == ECG_STRIP) {
    nextStrip = millis() + 60000;
    String body; body.reserve(ECG_STRIP * 6 + 48);
    body = "{\"ecg\":{\"fs\":"; body += sampleHz; body += ",\"samples\":[";
    for (int i = 0; i < ECG_STRIP; i++) { if (i) body += ','; body += strip[i]; }
    body += "]}}";
    postJson(body);   // a lost strip is not resent (the next one comes a minute later)
    stripN = 0;
  }
}
