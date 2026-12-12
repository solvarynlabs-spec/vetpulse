// The station answers in plain http://<ip> on the local Wi-Fi. Android blocks this by default in an installed app.
// Everything else (account, measurements, photos) goes to the server over https.
const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

module.exports = (config) => withAndroidManifest(config, (c) => {
  AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults).$['android:usesCleartextTraffic'] = 'true';
  return c;
});
