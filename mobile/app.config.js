const googleServices = require('./google-services.json')

// Bare expo-notifications defaults to sandbox entitlements while non-dev push-token.ts reports production, silently losing TestFlight/App Store pushes.
// Derive APNs mode from release workflow env; Expo still supplies app.json, including Fastlane version/buildNumber rewrites, for everything else.
const APS_ENVIRONMENT =
  process.env.CERUDEN_IOS_APS_ENVIRONMENT === 'production' ? 'production' : 'development'

// The Android build stops when this file has no entry for the package, so leave push out instead.
function googleServicesFile(android) {
  const covered = googleServices.client.some(
    ({ client_info }) => client_info.android_client_info.package_name === android?.package
  )
  return covered ? android.googleServicesFile : undefined
}

module.exports = ({ config }) => ({
  ...config,
  android: { ...config.android, googleServicesFile: googleServicesFile(config.android) },
  // `expo run` installs a dev-client build cached for the current native fingerprint instead of
  // rebuilding; scripts/native-client.mjs populates the cache.
  buildCacheProvider: { plugin: './scripts/native-build-cache.cjs' },
  ios: {
    ...config.ios,
    entitlements: { ...config.ios?.entitlements, 'aps-environment': APS_ENVIRONMENT }
  },
  plugins: (config.plugins ?? []).map((plugin) =>
    plugin === 'expo-notifications'
      ? [
          'expo-notifications',
          {
            enableBackgroundRemoteNotifications: true,
            mode: APS_ENVIRONMENT,
            icon: './assets/notification-icon.png'
          }
        ]
      : plugin
  )
})
