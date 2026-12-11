require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

Pod::Spec.new do |s|
  s.name         = "FaceVerification"
  s.version      = package["version"]
  s.summary      = package["description"]
  s.homepage     = package["homepage"]
  s.license      = package["license"]
  s.authors      = package["author"]

  s.platforms    = { :ios => min_ios_version_supported }
  s.source       = { :git => "https://github.com/justdice/react-native-face-verification.git", :tag => "#{s.version}" }

  s.source_files = "ios/**/*.{h,m,mm,swift,cpp}"
  s.private_header_files = "ios/**/*.h"

  # amplify-ui-swift-liveness (and the amplify-swift SDK it depends on) publish
  # Swift Package Manager manifests only, with no CocoaPods podspec, so they
  # can't be declared via s.dependency. `spm_dependency` (react_native_pods.rb,
  # RN >= 0.75) is RN's own CocoaPods/SPM bridge: it wires these SPM products
  # directly onto *this pod's own* target inside the generated Pods.xcodeproj
  # during `pod install`'s post_install hook (every standard RN Podfile already
  # calls react_native_post_install, which calls this). Without it,
  # FaceVerificationImpl.swift's `import Amplify` etc. fail to compile with
  # "no such module 'Amplify'" — this pod target has no SPM visibility of its
  # own otherwise, even if the *consuming app* adds the same packages to its
  # own target.
  #
  # AWSCognitoAuthPlugin must be declared explicitly and separately from
  # Amplify: they are two independent products in amplify-swift's
  # Package.swift (Amplify's target has no dependency on
  # AWSCognitoAuthPlugin), and SPM does not grant a target transitive import
  # access to a dependency's own dependencies.
  #
  # Consuming apps *also* still need to add these same packages/products to
  # their own app target in Xcode (see README) — this podspec-level wiring
  # only fixes compilation of this pod's own Swift file; it does not
  # guarantee the resulting dynamic frameworks are embedded into the app
  # bundle at runtime.
  #
  # Pinned to exact versions, not a floor: amplify-swift/aws-sdk-swift/
  # smithy-swift releases past this point ship a build-tool plugin
  # (SmithyCodegenCLI) that Xcode builds for the wrong platform, breaking the
  # whole dependency tree before this pod's own Swift file ever compiles —
  # see https://github.com/smithy-lang/smithy-swift/issues/1146 (open,
  # unfixed as of this writing). `upToNextMajorVersion` with a lowered floor
  # would still float to the newest, broken release; only an exact pin avoids
  # it. Bump these only after confirming a newer combination both builds and
  # keeps whatever fix motivated the previous pin (see git history on this
  # file/README for what each version bump was for).
  spm_dependency(
    s,
    url: 'https://github.com/aws-amplify/amplify-swift',
    requirement: { kind: 'exactVersion', version: '2.58.3' },
    products: ['Amplify', 'AWSCognitoAuthPlugin']
  )
  spm_dependency(
    s,
    url: 'https://github.com/aws-amplify/amplify-ui-swift-liveness',
    requirement: { kind: 'exactVersion', version: '1.4.4' },
    products: ['FaceLiveness']
  )

  install_modules_dependencies(s)
end
