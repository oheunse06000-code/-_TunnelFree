const { getDefaultConfig } = require("expo/metro-config");
const { middleware } = require("./tools/speech-server.cjs");
const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push("tfz");
const current = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (base, server) =>
  middleware(current ? current(base, server) : base);
module.exports = config;
