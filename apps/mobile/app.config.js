// This prefix is compiled into the router, assets and dynamic camera imports.
module.exports = ({ config }) => process.env.EXPO_PUBLIC_CAMPUS_WEB === '1'
  ? { ...config, experiments: { ...config.experiments, baseUrl: '/field' } }
  : config;
