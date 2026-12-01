// Configuration dynamique : reprend app.json et n'autorise le HTTP non chiffré (API de démo sur le réseau local)
// QUE pour le profil de test « preview-demo ». Les versions de production restent en HTTPS uniquement.
module.exports = ({ config }) => {
  if (process.env.EAS_BUILD_PROFILE !== 'preview-demo') return config;
  const plugins = (config.plugins ?? []).filter((p) => (Array.isArray(p) ? p[0] : p) !== 'expo-build-properties');
  return { ...config, plugins: [...plugins, ['expo-build-properties', { android: { usesCleartextTraffic: true } }]] };
};
