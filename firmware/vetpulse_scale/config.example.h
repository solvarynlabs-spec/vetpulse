// Copy to config.h (git-ignored) and adapt to YOUR board. There is no default pin on purpose:
// boards differ (ESP32 DevKit, ESP32-S3, ESP32-C3...). Check the pinout of the exact board you use.
//
// Constraints on a classic ESP32 (check yours):
//  - do not use GPIO 6-11 (internal flash);
//  - avoid strapping pins 0, 2, 12, 15 (they change how the chip boots);
//  - GPIO 34-39 are input-only: fine for DOUT, NOT for SCK.

// #define HX711_DOUT_PIN  <gpio wired to HX711 DT/DOUT>
// #define HX711_SCK_PIN   <gpio wired to HX711 SCK/PD_SCK>

#define SEND_EVERY_S 15     // one smoothed measurement every 15 s
#define QUEUE_MAX    240    // unsent measurements kept while offline (1 h at 15 s)
#define BATCH_MAX    20     // measurements per HTTP request (server accepts up to 60)
