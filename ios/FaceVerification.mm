#import "FaceVerification.h"

// See FaceVerificationImpl.swift for why these are @_cdecl C functions rather
// than an @objc class + Swift's auto-generated FaceVerification-Swift.h.
extern "C" void FaceVerification_configure(
    NSDictionary *params, RCTPromiseResolveBlock resolve, RCTPromiseRejectBlock reject);
extern "C" void FaceVerification_livenessCheck(
    NSDictionary *params, RCTPromiseResolveBlock resolve, RCTPromiseRejectBlock reject);

@implementation FaceVerification

// Registration stays outside the New Architecture guard so apps on the classic
// bridge resolve this module too.
RCT_EXPORT_MODULE()

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

#ifdef RCT_NEW_ARCH_ENABLED
// The codegen protocol hands each params object over as a typed C++ struct, not
// an NSDictionary, so the struct is turned back into the dictionary the Swift
// side reads. A nil field stays absent, which the Swift guards reject.
RCT_EXPORT_METHOD(configure:(JS::NativeFaceVerification::ConfigureParams &)params
                  resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  NSMutableDictionary *dictionary = [NSMutableDictionary dictionary];
  dictionary[@"region"] = params.region();
  dictionary[@"identityPoolId"] = params.identityPoolId();
  FaceVerification_configure(dictionary, resolve, reject);
}

RCT_EXPORT_METHOD(livenessCheck:(JS::NativeFaceVerification::LivenessCheckParams &)params
                  resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  NSMutableDictionary *dictionary = [NSMutableDictionary dictionary];
  dictionary[@"region"] = params.region();
  dictionary[@"identityPoolId"] = params.identityPoolId();
  dictionary[@"sessionId"] = params.sessionId();
  FaceVerification_livenessCheck(dictionary, resolve, reject);
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeFaceVerificationSpecJSI>(params);
}
#else
RCT_EXPORT_METHOD(configure:(NSDictionary *)params
                  resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  FaceVerification_configure(params, resolve, reject);
}

RCT_EXPORT_METHOD(livenessCheck:(NSDictionary *)params
                  resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  FaceVerification_livenessCheck(params, resolve, reject);
}
#endif

@end
