#import <React/RCTBridgeModule.h>

#ifdef RCT_NEW_ARCH_ENABLED
#import <FaceVerificationSpec/FaceVerificationSpec.h>

@interface FaceVerification : NSObject <NativeFaceVerificationSpec>
@end
#else
@interface FaceVerification : NSObject <RCTBridgeModule>
@end
#endif
