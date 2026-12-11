# react-native-face-verification

Portable AWS Amplify Face Liveness (Amazon Rekognition) wrapper for React Native - no app-specific DI, network, or i18n assumptions.

It presents AWS's native Face Liveness UI on iOS and Android and runs one full verification
cycle against **your own backend**: fetch a liveness session, run the check on the device, report
the outcome. The package never makes an HTTP call itself; you pass in the function that does.

## Requirements

What this package is built and tested against:

| | Tested |
| --- | --- |
| React Native | 0.81 (the example app and CI) |
| Architecture | New Architecture on and off, both built in CI |
| iOS | 15.1 or later (React Native's minimum, used by the podspec) |
| Android | minSdk 24 or later |

Other versions may work, but are untested.

## Installation

```sh
npm install @justdice/react-native-face-verification
```

### iOS setup

The native liveness check presents AWS's `FaceLivenessDetectorView`
(`amplify-ui-swift-liveness`), which — like the `amplify-swift` SDK it depends
on — ships as a Swift Package Manager package only, with no CocoaPods
podspec.

This package's own podspec wires the required SPM products (`Amplify`,
`AWSCognitoAuthPlugin` from `amplify-swift`; `FaceLiveness` from
`amplify-ui-swift-liveness`) directly onto its own CocoaPods target, so a
plain `pod install` is enough for this package's own Swift code to compile —
no manual step needed for that part.

**These are pinned to exact versions** (`amplify-swift` `2.58.3`,
`amplify-ui-swift-liveness` `1.4.4`), not a `>=` floor — see
[Known issues](#known-issues) below for why. If you add these packages to
your own app target (step 1/2 below), pin them to the same exact versions
rather than "up to next major," or you'll end up with two different resolved
versions of the same dependency tree in one build.

However, for the resulting frameworks to be embedded into *your app's*
binary at runtime, you must also add the same packages/products directly to
your app target in Xcode:

1. File → Add Package Dependencies… → add
   `https://github.com/aws-amplify/amplify-swift`, exact version `2.58.3` →
   select the **Amplify** and **AWSCognitoAuthPlugin** products, linked to
   your app target.
2. File → Add Package Dependencies… → add
   `https://github.com/aws-amplify/amplify-ui-swift-liveness`, exact version
   `1.4.4` → select the **FaceLiveness** product, linked to your app target.
3. Run `pod install`.

Static linking (CocoaPods' default) works, but watch for **duplicate
symbols at link time**: if your app target ends up linking `Amplify`/
`AWSCognitoAuthPlugin`/`FaceLiveness` from more than one place — e.g. added
to the app target's Frameworks list more than once by accident via Xcode's
UI, or added directly to a target that already gets them transitively
through this pod — the whole AWS SDK tree gets linked twice and you'll see
a very large duplicate-symbol count at the final app link step, not a
one-or-two-symbol clash. If you hit this, check your app target's Build
Phases → Link Binary With Libraries / Frameworks, Libraries, and Embedded
Content for repeated entries. Dynamic linking (`use_frameworks! :linkage =>
:dynamic`) avoids this class of problem entirely, at the cost of the usual
dynamic-framework startup overhead — use it if you'd rather not think about
this.

Your app's `Info.plist` also needs `NSCameraUsageDescription`, since the
liveness check requests camera access.

### Known issues

Two toolchain-level bugs, unrelated to this package's own code, currently
constrain which Xcode/dependency versions work. Both were diagnosed the hard
way against a consumer iOS app; recorded here so the next integration doesn't
have to repeat that:

- **`amplify-swift`/`aws-sdk-swift`/`smithy-swift` past a certain version
  don't build on current Xcode (26.3 and 26.5 both confirmed affected).**
  Recent `smithy-swift` releases (`0.2xx`+) added a build-time code
  generation plugin (`SmithyCodegenCLI`) that Xcode builds for the wrong
  platform, so the tool the plugin needs never exists and the whole
  dependency tree fails before this package's own Swift file ever compiles
  — `error: Build input file cannot be found:
  '.../Build/Products/Debug/SmithyCodegenCLI'`. Tracked upstream at
  [smithy-lang/smithy-swift#1146](https://github.com/smithy-lang/smithy-swift/issues/1146)
  (open, unfixed as of this writing). The only known-good combination is
  `amplify-swift 2.58.3` / `amplify-ui-swift-liveness 1.4.4` (pulling
  `aws-sdk-swift 1.6.71` / `smithy-swift 0.191.0`, before the plugin
  existed) — this package's podspec pins exactly that. Downgrading Xcode
  does **not** help once your `Package.resolved` has already moved past
  this point; the bug is tied to the dependency versions, not the Xcode
  version.
- **Swift 6.2/6.3 (as shipped with Xcode 26.3/26.5) silently drops `@objc`
  declarations from the generated Objective-C header when compiling a
  static-library Swift target.** Xcode always passes `-parse-as-library`
  when compiling Swift code into a static library (which is what this pod
  is), and that flag combined with `-emit-objc-header-path` produces a
  header with zero declarations in it — no error, no warning, just an empty
  `FaceVerification-Swift.h`. This is why `FaceVerificationImpl.swift`
  exposes `configure`/`livenessCheck` as `@_cdecl` C functions rather than
  an `@objc class`: `@_cdecl` gives each function a fixed, well-known symbol
  name that `FaceVerification.mm` declares and calls directly
  (`extern "C"`), bypassing Swift's auto-generated header entirely. If
  you're extending this package's Swift side and something you add isn't
  visible from `FaceVerification.mm`, this is almost certainly why — add
  another `@_cdecl` function rather than an `@objc` method/class.

### Android setup

- Your app's `minSdkVersion` must be **24** or higher.
- The package's own manifest declares `android.permission.CAMERA`, so it merges into your app's
  manifest automatically; you don't need to add it yourself.
- The camera permission is requested at runtime, through your app's React Native activity, just
  before the liveness UI opens. If the user denies it, `verifyFace` resolves with
  `{ success: false, code: 'permission-denied' }`.

On iOS the same runtime check happens, and the same `permission-denied` code comes back.

## AWS prerequisites

The liveness check runs on [Amazon Rekognition Face Liveness](https://docs.aws.amazon.com/rekognition/latest/dg/face-liveness.html).
Before this package can do anything useful you need:

- [ ] A [Cognito identity pool](https://docs.aws.amazon.com/cognito/latest/developerguide/identity-pools.html)
      whose role allows `rekognition:StartFaceLivenessSession`. Its ID is the `identityPoolId` you pass to
      the package.
- [ ] A backend endpoint behind `sessionUrl` that calls
      [`CreateFaceLivenessSession`](https://docs.aws.amazon.com/rekognition/latest/APIReference/API_CreateFaceLivenessSession.html)
      and returns the session ID.
- [ ] A backend endpoint behind `statusUrl` that calls
      [`GetFaceLivenessSessionResults`](https://docs.aws.amazon.com/rekognition/latest/APIReference/API_GetFaceLivenessSessionResults.html)
      and decides the verdict from the returned confidence score.

This repo doesn't include a reference backend or infrastructure sample.

## Usage

Call `configureFaceVerification` once, at app startup, before any `verifyFace`
call — it drives the package's own `Amplify.configure()`. A second call is a
silent no-op. Because Amplify allows only one configurer per process, adopting
this package makes your app the sole Amplify configurer for that process; it
isn't safe to also call `Amplify.configure()` elsewhere in your app.

```ts
import {
  configureFaceVerification,
  verifyFace,
  type NetworkClient,
} from '@justdice/react-native-face-verification';

// once, at startup
await configureFaceVerification({ region, identityPoolId });

// your app's HTTP stack, normalized to { ok: true, data } | { ok: false, code }
const networkClient: NetworkClient = async ({ method, url, body }) => {
  /* ... */
};

const result = await verifyFace(
  {
    sessionUrl: 'https://api.example.com/fv-session',
    statusUrl: 'https://api.example.com/fv-session-status',
    region,
    identityPoolId,
  },
  networkClient
);

if (!result.success) {
  console.warn('Face verification failed:', result.code);
}
```

### Backend contract

`verifyFace` runs one cycle against two endpoints **your backend** exposes. The paths are yours
to choose (for example `GET /fv-session` and `POST /fv-session-status`):

1. **Get a session.** `GET sessionUrl`. Your backend calls `CreateFaceLivenessSession` and responds
   with `{ "sessionId": "<uuid>" }`. A session is only valid for a few minutes, so it's fetched
   right before the liveness UI opens.
2. **Run the check.** The package opens AWS's native liveness UI with that session ID.
3. **Report the status.** Once the check completes, `POST statusUrl` with an empty body. Your
   backend matches the session to the authenticated user, calls `GetFaceLivenessSessionResults`
   and decides the verdict.

`networkClient` is the function _you_ supply. It issues each request through your app's own HTTP
stack (so authentication stays yours) and normalizes the response to `{ ok: true, data }` on
success, or `{ ok: false, code }` on failure, where `code` is one of the `BackendErrorCode` values
below. `verifyFace` passes `code` straight through as the cycle's failure code.

### Result codes

`verifyFace` resolves with `{ success: true }` or `{ success: false, code }`. It doesn't reject.

Backend codes (`BackendErrorCode`), returned by your backend through `networkClient`:

| Code | Meaning | Endpoint |
| --- | --- | --- |
| `1120` | Liveness check failed | status |
| `1121` | Duplicate-face check failed (the face is already registered to another user) | status |
| `1122` | Too many retries | session |
| `1123` | Face already verified | session |
| `1303` | The backend's Rekognition face collection isn't set up | either |
| `1330` | The face service (Rekognition) is temporarily unavailable | either |

Native codes, from the liveness check on the device:

| Code | Meaning |
| --- | --- |
| `user-cancelled` | The user closed the liveness UI |
| `permission-denied` | The user denied camera access |
| `session-invalid` | AWS didn't find the session, or it timed out |
| `not-configured` | `configureFaceVerification` wasn't called first |
| `unknown-native-error` | Any other native failure |

Codes from the package itself:

| Code | Meaning |
| --- | --- |
| `native-call-failed` | The native module threw without a known code (for example, it isn't linked) |
| `network-client-failed` | Your `networkClient` threw instead of returning `{ ok: false, code }` |

## Example app

[`example/`](example/) is a React Native app wired to this package from source. See
[CONTRIBUTING](CONTRIBUTING.md#development-workflow) for how to run it.

## Support

This package is maintained by justdice for its own use. Issues and pull requests are reviewed on a
best-effort basis, with no response-time target.

- Bugs, questions and feature requests: [open an issue](https://github.com/justdice/react-native-face-verification/issues/new/choose).
- Security vulnerabilities: see [SECURITY.md](SECURITY.md). Please don't open a public issue.
- Contributing: [CONTRIBUTING.md](CONTRIBUTING.md).
- Code of conduct: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## License

MIT

---

Made with [create-react-native-library](https://github.com/callstack/react-native-builder-bob)
