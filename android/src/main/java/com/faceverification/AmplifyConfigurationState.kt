package com.faceverification

// Amplify keeps its own configured-state flag internal to the framework, on Android
// as on iOS, so each platform of this package tracks that state itself: this is the
// single source of truth configureFaceVerification marks and livenessCheck reads.
internal object AmplifyConfigurationState {
  @Volatile
  var isConfigured: Boolean = false
    private set

  fun markConfigured() {
    isConfigured = true
  }
}
