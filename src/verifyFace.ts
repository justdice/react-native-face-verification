import { NativeModules } from 'react-native';
import {
  runFaceVerificationCycle,
  type FaceVerificationCycleConfig,
  type FaceVerificationCycleResult,
  type NativeLivenessCall,
  type NetworkClient,
} from './faceVerificationCycle';

// Deliberately unguarded: runFaceVerificationCycle inspects whatever this
// throws/rejects with — a recognized native failure code passes through as-is,
// and anything else (e.g. the native module or its liveness method is missing)
// becomes 'native-call-failed' — so a local try/catch here would only duplicate that.
const nativeLivenessCall: NativeLivenessCall = (params) =>
  NativeModules.FaceVerification.livenessCheck(params);

export function verifyFace(
  config: FaceVerificationCycleConfig,
  networkClient: NetworkClient
): Promise<FaceVerificationCycleResult> {
  return runFaceVerificationCycle(
    { networkClient, nativeLivenessCall },
    config
  );
}
