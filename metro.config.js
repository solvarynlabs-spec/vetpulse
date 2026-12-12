// Metro: keep the server-side folders (Python backend, ESP32 firmware, test tools) out of the app bundler.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const skip = /[\\/]vetpulse[\\/](backend|firmware|tools)[\\/].*/;
const prev = config.resolver.blockList;
config.resolver.blockList = prev ? [].concat(prev, skip) : skip;

module.exports = config;
