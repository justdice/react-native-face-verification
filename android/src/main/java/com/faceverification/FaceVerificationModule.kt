package com.faceverification

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import androidx.compose.ui.platform.ComposeView
import androidx.core.content.ContextCompat
import com.amplifyframework.AmplifyException
import com.amplifyframework.auth.cognito.AWSCognitoAuthPlugin
import com.amplifyframework.core.Amplify
import com.amplifyframework.core.AmplifyConfiguration
import com.amplifyframework.ui.liveness.model.FaceLivenessDetectionException
import com.amplifyframework.ui.liveness.ui.FaceLivenessDetector
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.modules.core.PermissionAwareActivity
import org.json.JSONObject

private const val CAMERA_PERMISSION_REQUEST_CODE = 6512

class FaceVerificationModule(reactContext: ReactApplicationContext) :
  NativeFaceVerificationSpec(reactContext) {

  override fun configure(params: ReadableMap, promise: Promise) {
    // Amplify.configure() is a once-per-process singleton that throws on a second
    // call, so a repeat configureFaceVerification call resolves as a silent no-op
    // instead of surfacing that throw to JS.
    if (AmplifyConfigurationState.isConfigured) {
      promise.resolve(null)
      return
    }

    val region = params.getString("region")
    val identityPoolId = params.getString("identityPoolId")
    if (region == null || identityPoolId == null) {
      promise.reject("unknown-native-error", "configure received invalid params")
      return
    }

    try {
      Amplify.addPlugin(AWSCognitoAuthPlugin())
      Amplify.configure(amplifyConfiguration(region, identityPoolId), reactApplicationContext)
      AmplifyConfigurationState.markConfigured()
      promise.resolve(null)
    } catch (error: AmplifyException) {
      promise.reject("unknown-native-error", error.message, error)
    }
  }

  override fun livenessCheck(params: ReadableMap, promise: Promise) {
    if (!AmplifyConfigurationState.isConfigured) {
      promise.reject(
        "not-configured",
        "configureFaceVerification must be called before livenessCheck"
      )
      return
    }

    val region = params.getString("region")
    val sessionId = params.getString("sessionId")
    if (region == null || sessionId == null) {
      promise.reject("unknown-native-error", "livenessCheck received invalid params")
      return
    }

    val activity = getCurrentActivity()
    val permissionAwareActivity = activity as? PermissionAwareActivity
    if (activity == null || permissionAwareActivity == null) {
      promise.reject(
        "unknown-native-error",
        "No activity available to present the liveness check"
      )
      return
    }

    activity.runOnUiThread {
      withCameraPermission(
        activity = activity,
        permissionAwareActivity = permissionAwareActivity,
        onGranted = { showLivenessDetector(activity, region, sessionId, promise) },
        onDenied = { promise.reject("permission-denied", "Camera permission was denied") }
      )
    }
  }

  // Mirrors the unauthenticated-Cognito-Identity-Pool plugin config AWS's
  // amplifyconfiguration.json schema describes, built from runtime params so the
  // package carries no checked-in, hardcoded-region file.
  private fun amplifyConfiguration(region: String, identityPoolId: String): AmplifyConfiguration {
    val defaultIdentityPool = JSONObject()
      .put("PoolId", identityPoolId)
      .put("Region", region)
    val credentialsProvider = JSONObject()
      .put("CognitoIdentity", JSONObject().put("Default", defaultIdentityPool))
    val authPlugins = JSONObject()
      .put("awsCognitoAuthPlugin", JSONObject().put("CredentialsProvider", credentialsProvider))
    val authCategory = JSONObject().put("plugins", authPlugins)

    return AmplifyConfiguration.fromJson(JSONObject().put("auth", authCategory))
  }

  // The module has no Activity of its own to receive onRequestPermissionsResult, so the
  // runtime prompt goes through the host Activity's PermissionAwareActivity contract.
  private fun withCameraPermission(
    activity: Activity,
    permissionAwareActivity: PermissionAwareActivity,
    onGranted: () -> Unit,
    onDenied: () -> Unit
  ) {
    if (hasCameraPermission(activity)) {
      onGranted()
      return
    }

    permissionAwareActivity.requestPermissions(
      arrayOf(Manifest.permission.CAMERA),
      CAMERA_PERMISSION_REQUEST_CODE
    ) { requestCode, _, grantResults ->
      if (requestCode != CAMERA_PERMISSION_REQUEST_CODE) {
        return@requestPermissions false
      }

      if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
        onGranted()
      } else {
        onDenied()
      }
      true
    }
  }

  private fun hasCameraPermission(activity: Activity): Boolean =
    ContextCompat.checkSelfPermission(activity, Manifest.permission.CAMERA) ==
      PackageManager.PERMISSION_GRANTED

  // Presented full-screen over the current activity's content view rather than from a
  // dedicated Activity, mirroring how iOS presents its UIHostingController over the key
  // window's root view controller.
  private fun showLivenessDetector(
    activity: Activity,
    region: String,
    sessionId: String,
    promise: Promise
  ) {
    val contentView = activity.findViewById<ViewGroup>(android.R.id.content)
    val composeView = ComposeView(activity)

    fun dismiss() {
      contentView.removeView(composeView)
    }

    composeView.setContent {
      FaceLivenessDetector(
        sessionId = sessionId,
        region = region,
        onComplete = {
          dismiss()
          promise.resolve(null)
        },
        onError = { error ->
          dismiss()
          promise.reject(failureCode(error), error.message, error.throwable)
        }
      )
    }

    contentView.addView(composeView, ViewGroup.LayoutParams(MATCH_PARENT, MATCH_PARENT))
  }

  // AWS's own exception hierarchy covers many more failure modes than the
  // package's public contract distinguishes; anything not explicitly mapped
  // collapses to unknown-native-error rather than growing the public failure-code set.
  private fun failureCode(error: FaceLivenessDetectionException): String = when (error) {
    is FaceLivenessDetectionException.UserCancelledException -> "user-cancelled"
    is FaceLivenessDetectionException.CameraPermissionDeniedException -> "permission-denied"
    is FaceLivenessDetectionException.SessionNotFoundException,
    is FaceLivenessDetectionException.SessionTimedOutException -> "session-invalid"
    else -> "unknown-native-error"
  }

  companion object {
    const val NAME = NativeFaceVerificationSpec.NAME
  }
}
