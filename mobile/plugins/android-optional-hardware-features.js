const { withAndroidManifest } = require('expo/config-plugins')

// Android implies these as required (Wi-Fi, camera/mic permissions, ML Kit's portrait scanner),
// so Play hides the app from devices without them (e.g. tablets/Chromebooks). Users can paste codes and type without them.
const OPTIONAL_FEATURES = [
  'android.hardware.wifi',
  'android.hardware.screen.portrait',
  'android.hardware.camera',
  'android.hardware.camera.autofocus',
  'android.hardware.microphone'
]

module.exports = function withAndroidOptionalHardwareFeatures(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest
    const features = (manifest['uses-feature'] ??= [])
    for (const name of OPTIONAL_FEATURES) {
      const existing = features.find((feature) => feature.$['android:name'] === name)
      if (existing) {
        existing.$['android:required'] = 'false'
      } else {
        features.push({ $: { 'android:name': name, 'android:required': 'false' } })
      }
    }
    return cfg
  })
}
