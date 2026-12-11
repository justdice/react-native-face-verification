import type {
  FaceVerificationCycleConfig,
  NetworkClient,
  NetworkClientResponse,
} from '../faceVerificationCycle';
import { verifyFace } from '../verifyFace';

const config: FaceVerificationCycleConfig = {
  sessionUrl: 'https://api.example.com/fv-session',
  statusUrl: 'https://api.example.com/fv-session-status',
  region: 'eu-west-1',
  identityPoolId: 'eu-west-1:identity-pool',
};

// The cycle never gets past the native call here, so resolving the session is
// all this client has to do.
const networkClient: NetworkClient = async () =>
  ({
    ok: true,
    data: { sessionId: 'session-123' },
  }) as NetworkClientResponse<never>;

describe('verifyFace (real native call wiring)', () => {
  it('reports native-call-failed instead of throwing when the native module is unavailable', async () => {
    const result = await verifyFace(config, networkClient);

    expect(result).toEqual({ success: false, code: 'native-call-failed' });
  });
});
