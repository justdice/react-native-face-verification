# Native module: TurboModule spec, dual-mode native registration, Swift on iOS

We build `react-native-face-verification`'s native bridge as a TurboModule (codegen'd JS spec), but
register it for **both** the classic bridge and the New Architecture on each platform, rather than
requiring consumers to be on New Architecture. React Native's own `TurboModuleRegistry` falls back
to the classic bridge when New Arch is off; Android's scaffold (`BaseReactPackage`) already supports
this, iOS's didn't (no `RCT_EXPORT_MODULE()`) and needs one added. This matters because the
package's first real consumer, a consumer app, runs New Architecture off today — requiring
it on would block adoption on a dependency outside this package's control.
iOS native code moves from Objective-C++ to Swift
(`create-react-native-library`'s `kotlin-swift` scaffold), since AWS's Face Liveness iOS SDK is a
Swift Package and needs a Swift caller regardless.

## Considered Options

- **New-Architecture-only**, treating "consumer enables New Arch" as an accepted precondition.
  Rejected: the actual first consumer doesn't meet that precondition today, with no committed
  timeline to change it.

## Consequences

- Requires an empirical smoke test (add the scaffold as a local dependency into
  the first consumer app, confirm the native call resolves with New Arch off) before the
  upcoming native-module build ticket is considered done — this decision was reasoned from source,
  not yet run.

Full reasoning: ticket 05: Decide native module architecture.
