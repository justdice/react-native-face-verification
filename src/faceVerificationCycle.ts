export type BackendErrorCode = 1120 | 1121 | 1122 | 1123 | 1303 | 1330;

// The codes the native modules actually reject with (see failureCode() in
// FaceVerificationModule.kt / FaceVerificationImpl.swift) — kept in sync by hand,
// since there's no shared source of truth across the JS/Kotlin/Swift boundary.
const NATIVE_LIVENESS_FAILURE_CODES = [
  'user-cancelled',
  'permission-denied',
  'session-invalid',
  'not-configured',
  'unknown-native-error',
] as const;

export type NativeLivenessFailureCode =
  (typeof NATIVE_LIVENESS_FAILURE_CODES)[number];

export type FaceVerificationCycleFailureCode =
  | BackendErrorCode
  | NativeLivenessFailureCode
  | 'native-call-failed'
  | 'network-client-failed';

export type FaceVerificationCycleResult =
  | { success: true }
  | { success: false; code: FaceVerificationCycleFailureCode };

export interface FaceVerificationCycleConfig {
  sessionUrl: string;
  statusUrl: string;
  region: string;
  identityPoolId: string;
}

export interface NetworkClientRequest {
  method: 'GET' | 'POST';
  url: string;
  body?: unknown;
}

export type NetworkClientResponse<T> =
  { ok: true; data: T } | { ok: false; code: BackendErrorCode };

export type NetworkClient = <T>(
  request: NetworkClientRequest
) => Promise<NetworkClientResponse<T>>;

export interface NativeLivenessCallParams {
  region: string;
  identityPoolId: string;
  sessionId: string;
}

export type LivenessOutcome = unknown;

export type NativeLivenessCall = (
  params: NativeLivenessCallParams
) => Promise<LivenessOutcome>;

export interface FaceVerificationCycleDeps {
  networkClient: NetworkClient;
  nativeLivenessCall: NativeLivenessCall;
}

interface SessionResponse {
  sessionId: string;
}

type NetworkAttempt<T> =
  { ok: true; data: T } | { ok: false; code: FaceVerificationCycleFailureCode };

function failure(
  code: FaceVerificationCycleFailureCode
): FaceVerificationCycleResult {
  return { success: false, code };
}

// Native rejections cross the RN bridge as an Error with a `.code` set to
// whatever the native side passed to promise.reject/reject. A thrown value with
// no such code (e.g. the native module isn't linked at all) isn't a native
// failure to report — it's 'native-call-failed'.
function nativeFailureCode(error: unknown): FaceVerificationCycleFailureCode {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? error.code
      : undefined;
  return NATIVE_LIVENESS_FAILURE_CODES.some((known) => known === code)
    ? (code as NativeLivenessFailureCode)
    : 'native-call-failed';
}

async function sendRequest<T>(
  networkClient: NetworkClient,
  request: NetworkClientRequest
): Promise<NetworkAttempt<T>> {
  try {
    return await networkClient<T>(request);
  } catch {
    return { ok: false, code: 'network-client-failed' };
  }
}

export async function runFaceVerificationCycle(
  deps: FaceVerificationCycleDeps,
  config: FaceVerificationCycleConfig
): Promise<FaceVerificationCycleResult> {
  const { networkClient, nativeLivenessCall } = deps;

  const session = await sendRequest<SessionResponse>(networkClient, {
    method: 'GET',
    url: config.sessionUrl,
  });
  if (!session.ok) {
    return failure(session.code);
  }

  let outcome: LivenessOutcome;
  try {
    outcome = await nativeLivenessCall({
      region: config.region,
      identityPoolId: config.identityPoolId,
      sessionId: session.data.sessionId,
    });
  } catch (error) {
    return failure(nativeFailureCode(error));
  }

  const status = await sendRequest(networkClient, {
    method: 'POST',
    url: config.statusUrl,
    body: outcome,
  });
  if (!status.ok) {
    return failure(status.code);
  }

  return { success: true };
}
