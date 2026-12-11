import AVFoundation
import Amplify
import AWSCognitoAuthPlugin
import FaceLiveness
import SwiftUI
import UIKit

// Amplify keeps its own configured-state flag internal to the Amplify module, so
// this is the package's own single source of truth: configureFaceVerification
// marks it, livenessCheck reads it. It is process-wide rather than per-module-
// instance because Amplify.configure() is a once-per-process singleton, while the
// native module is re-created on every bridge reload.
enum AmplifyConfigurationState {
  private static let lock = NSLock()
  private static var configured = false

  static var isConfigured: Bool {
    lock.lock()
    defer { lock.unlock() }
    return configured
  }

  static func markConfigured() {
    lock.lock()
    defer { lock.unlock() }
    configured = true
  }
}

// Exposed to FaceVerification.mm as plain C functions via @_cdecl rather than an
// @objc class + Swift's auto-generated -Swift.h: on the Xcode 26.3/26.5 Swift
// 6.2/6.3 toolchains available at the time of writing, compiling this target's
// Swift sources with -parse-as-library (which Xcode always passes for a static
// library product) combined with -emit-objc-header-path silently emits an empty
// header -- every @objc class disappears with no error or warning. @_cdecl gives
// each function a fixed, well-known C symbol that FaceVerification.mm can declare
// and call directly (extern "C"), sidestepping that broken code path entirely.
// Revisit once upstream fixes it.
//
// Block-convention closures can only use C/Objective-C-representable types, which
// rules out Swift's Any?/Error -- hence AnyObject? and NSError? here, matching
// RCTPromiseResolveBlock (void (^)(id)) and RCTPromiseRejectBlock
// (void (^)(NSString *, NSString *, NSError *)) exactly.
typealias ResolveBlock = @convention(block) (AnyObject?) -> Void
typealias RejectBlock = @convention(block) (NSString?, NSString?, NSError?) -> Void

@_cdecl("FaceVerification_configure")
func faceVerificationConfigure(
  _ params: NSDictionary,
  _ resolve: @escaping ResolveBlock,
  _ reject: @escaping RejectBlock
) {
  // Amplify.configure() is a once-per-process singleton that throws on a second
  // call, so a repeat configureFaceVerification call resolves as a silent no-op
  // instead of surfacing that throw to JS.
  guard !AmplifyConfigurationState.isConfigured else {
    resolve(nil)
    return
  }

  guard
    let region = params["region"] as? String,
    let identityPoolId = params["identityPoolId"] as? String
  else {
    reject("unknown-native-error", "configure received invalid params", nil)
    return
  }

  do {
    try Amplify.add(plugin: AWSCognitoAuthPlugin())
    try Amplify.configure(amplifyConfiguration(region: region, identityPoolId: identityPoolId))
    AmplifyConfigurationState.markConfigured()
    resolve(nil)
  } catch {
    reject("unknown-native-error", error.localizedDescription as NSString, error as NSError)
  }
}

@_cdecl("FaceVerification_livenessCheck")
func faceVerificationLivenessCheck(
  _ params: NSDictionary,
  _ resolve: @escaping ResolveBlock,
  _ reject: @escaping RejectBlock
) {
  guard AmplifyConfigurationState.isConfigured else {
    reject("not-configured", "configureFaceVerification must be called before livenessCheck", nil)
    return
  }

  guard
    let region = params["region"] as? String,
    let sessionId = params["sessionId"] as? String
  else {
    reject("unknown-native-error", "livenessCheck received invalid params", nil)
    return
  }

  // Like Android, the camera permission is settled before AWS's view is shown: its own
  // permission-denied screen only links to Settings and never completes, which would
  // leave the full-screen liveness modal with no way out.
  withCameraPermission { granted in
    guard granted else {
      reject("permission-denied", "Camera permission was denied", nil)
      return
    }
    presentLivenessCheck(region: region, sessionId: sessionId, resolve: resolve, reject: reject)
  }
}

private func presentLivenessCheck(
  region: String,
  sessionId: String,
  resolve: @escaping ResolveBlock,
  reject: @escaping RejectBlock
) {
  DispatchQueue.main.async {
    guard let presenter = keyWindowRootViewController() else {
      reject("unknown-native-error", "No view controller available to present the liveness check", nil)
      return
    }

    // Dismissing through the presenter rather than the hosting controller keeps
    // the completion handler free of a reference back to the controller that
    // owns it, which would otherwise retain the whole liveness view hierarchy
    // (and its camera session) past dismissal.
    func finish(_ result: Result<Void, FaceLivenessDetectionError>) {
      presenter.dismiss(animated: true) {
        switch result {
        case .success:
          resolve(nil)
        case .failure(let error):
          reject(
            failureCode(for: error) as NSString,
            error.localizedDescription as NSString,
            error as NSError
          )
        }
      }
    }

    // AWS's view can complete more than once for one failure (its stream error and its
    // unrecoverable-state handler both report it), while a promise settles only once, so
    // only the first completion counts. It is read and set on the main queue only.
    var hasFinished = false
    let containerView = LivenessContainerView(region: region, sessionId: sessionId) { result in
      DispatchQueue.main.async {
        guard !hasFinished else { return }
        hasFinished = true
        finish(result)
      }
    }

    let controller = UIHostingController(rootView: containerView)
    controller.modalPresentationStyle = .fullScreen
    presenter.present(controller, animated: true)
  }
}

private func withCameraPermission(_ completion: @escaping (Bool) -> Void) {
  switch AVCaptureDevice.authorizationStatus(for: .video) {
  case .authorized:
    completion(true)
  case .notDetermined:
    AVCaptureDevice.requestAccess(for: .video, completionHandler: completion)
  default:
    completion(false)
  }
}

// Mirrors the unauthenticated-Cognito-Identity-Pool plugin config AWS's
// amplifyconfiguration.json schema describes, built from runtime params so the
// package carries no checked-in, hardcoded-region file.
private func amplifyConfiguration(
  region: String,
  identityPoolId: String
) -> AmplifyConfiguration {
  let authConfiguration = AuthCategoryConfiguration(
    plugins: [
      "awsCognitoAuthPlugin": .object([
        "CredentialsProvider": .object([
          "CognitoIdentity": .object([
            "Default": .object([
              "PoolId": .string(identityPoolId),
              "Region": .string(region),
            ])
          ])
        ])
      ])
    ]
  )
  return AmplifyConfiguration(auth: authConfiguration)
}

// AWS's own enum covers many more failure modes than the package's public
// contract distinguishes; anything not explicitly mapped collapses to
// unknown-native-error rather than growing the public failure-code set.
private func failureCode(for error: FaceLivenessDetectionError) -> String {
  switch error {
  case .userCancelled:
    return "user-cancelled"
  case .cameraPermissionDenied:
    return "permission-denied"
  case .sessionNotFound, .sessionTimedOut:
    return "session-invalid"
  default:
    return "unknown-native-error"
  }
}

private func keyWindowRootViewController() -> UIViewController? {
  UIApplication.shared.connectedScenes
    .compactMap { $0 as? UIWindowScene }
    .flatMap { $0.windows }
    .first { $0.isKeyWindow }?
    .rootViewController
}

// isPresented starts true so the liveness view is already showing when this
// hosting controller is presented; onCompletion flips it false before
// forwarding the result, matching AWS's documented usage pattern.
private struct LivenessContainerView: View {
  let region: String
  let sessionId: String
  let onFinished: (Result<Void, FaceLivenessDetectionError>) -> Void

  @State private var isPresented = true

  var body: some View {
    FaceLivenessDetectorView(
      sessionID: sessionId,
      region: region,
      isPresented: $isPresented,
      onCompletion: { result in
        isPresented = false
        onFinished(result)
      }
    )
  }
}
