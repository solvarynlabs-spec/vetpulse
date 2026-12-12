// Copy to secrets.h (git-ignored), or let tools/provision_scale.py write it. NEVER commit secrets.h.
#define WIFI_SSID     "your-wifi"
#define WIFI_PASS     "your-wifi-password"
#define API_URL       "https://api.example.com"      // VetPulse server, no trailing slash
#define DEVICE_ID     "scale-xxxxxxxx"               // from provision_scale.py
#define DEVICE_SECRET "paste-the-secret-here"        // from provision_scale.py, shown once

// HTTPS: the root certificate of the server (PEM). Required when API_URL starts with https://.
// #define ROOT_CA "-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----\n"

// Local test server only (http://<PC IP>:8000 on your LAN). Never in production.
// #define ALLOW_PLAIN_HTTP
