import {
  runFaceVerificationCycle,
  type FaceVerificationCycleConfig,
  type NetworkClient,
} from '../faceVerificationCycle';
import { verifyFace } from '../verifyFace';

jest.mock('../faceVerificationCycle', () => ({
  runFaceVerificationCycle: jest.fn(),
}));

const config: FaceVerificationCycleConfig = {
  sessionUrl: 'https://api.example.com/fv-session',
  statusUrl: 'https://api.example.com/fv-session-status',
  region: 'eu-west-1',
  identityPoolId: 'eu-west-1:identity-pool',
};

// The cycle is mocked out here, so this client should only ever be handed over,
// never invoked — throwing makes a stray call by verifyFace itself fail loudly.
const networkClient: NetworkClient = async () => {
  throw new Error('unexpected network call');
};

describe('verifyFace', () => {
  it('delegates to runFaceVerificationCycle, supplying only the native call', async () => {
    const runCycle = jest.mocked(runFaceVerificationCycle);
    runCycle.mockResolvedValue({ success: true });

    const result = await verifyFace(config, networkClient);

    expect(result).toEqual({ success: true });
    expect(runCycle).toHaveBeenCalledTimes(1);
    const [deps, passedConfig] = runCycle.mock.calls[0]!;
    expect(passedConfig).toBe(config);
    expect(deps.networkClient).toBe(networkClient);
    expect(typeof deps.nativeLivenessCall).toBe('function');
  });
});
