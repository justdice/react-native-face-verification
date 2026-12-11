import {
  runFaceVerificationCycle,
  type BackendErrorCode,
  type FaceVerificationCycleConfig,
  type LivenessOutcome,
  type NativeLivenessCall,
  type NativeLivenessCallParams,
  type NativeLivenessFailureCode,
  type NetworkClient,
  type NetworkClientRequest,
  type NetworkClientResponse,
} from '../faceVerificationCycle';

const config: FaceVerificationCycleConfig = {
  sessionUrl: 'https://api.example.com/fv-session',
  statusUrl: 'https://api.example.com/fv-session-status',
  region: 'eu-west-1',
  identityPoolId: 'eu-west-1:identity-pool',
};

const sessionId = 'session-123';

const sessionResolved: NetworkClientResponse<unknown> = {
  ok: true,
  data: { sessionId },
};

const statusAccepted: NetworkClientResponse<unknown> = {
  ok: true,
  data: undefined,
};

const livenessOutcome: LivenessOutcome = { status: 'Success' };

const sessionRequest: NetworkClientRequest = {
  method: 'GET',
  url: config.sessionUrl,
};

function fakeNetworkClient(
  responses: Partial<
    Record<
      NetworkClientRequest['method'],
      NetworkClientResponse<unknown> | Error
    >
  >
): { client: NetworkClient; requests: NetworkClientRequest[] } {
  const requests: NetworkClientRequest[] = [];
  const client: NetworkClient = async (request) => {
    requests.push(request);
    const response = responses[request.method];
    if (response instanceof Error) {
      throw response;
    }
    return response as NetworkClientResponse<never>;
  };
  return { client, requests };
}

function fakeNativeCall(outcome: LivenessOutcome | Error): {
  call: NativeLivenessCall;
  invocations: NativeLivenessCallParams[];
} {
  const invocations: NativeLivenessCallParams[] = [];
  const call: NativeLivenessCall = async (params) => {
    invocations.push(params);
    if (outcome instanceof Error) {
      throw outcome;
    }
    return outcome;
  };
  return { call, invocations };
}

function runCycle(client: NetworkClient, call: NativeLivenessCall) {
  return runFaceVerificationCycle(
    { networkClient: client, nativeLivenessCall: call },
    config
  );
}

describe('runFaceVerificationCycle', () => {
  it('resolves session, invokes the native call, and submits the outcome on success', async () => {
    const { client, requests } = fakeNetworkClient({
      GET: sessionResolved,
      POST: statusAccepted,
    });
    const { call, invocations } = fakeNativeCall(livenessOutcome);

    const result = await runCycle(client, call);

    expect(result).toEqual({ success: true });
    expect(invocations).toEqual([
      {
        region: config.region,
        identityPoolId: config.identityPoolId,
        sessionId,
      },
    ]);
    expect(requests).toEqual([
      sessionRequest,
      {
        method: 'POST',
        url: config.statusUrl,
        body: livenessOutcome,
      },
    ]);
  });

  it.each<BackendErrorCode>([1122, 1123, 1303, 1330])(
    'passes through BE code %d unchanged when returned by the session fetch',
    async (code) => {
      const { client, requests } = fakeNetworkClient({
        GET: { ok: false, code },
        POST: statusAccepted,
      });
      const { call, invocations } = fakeNativeCall(livenessOutcome);

      const result = await runCycle(client, call);

      expect(result).toEqual({ success: false, code });
      expect(invocations).toHaveLength(0);
      expect(requests).toEqual([sessionRequest]);
    }
  );

  it.each<BackendErrorCode>([1120, 1121])(
    'passes through BE code %d unchanged when returned by the status submit',
    async (code) => {
      const { client, requests } = fakeNetworkClient({
        GET: sessionResolved,
        POST: { ok: false, code },
      });
      const { call } = fakeNativeCall(livenessOutcome);

      const result = await runCycle(client, call);

      expect(result).toEqual({ success: false, code });
      expect(requests).toHaveLength(2);
    }
  );

  it('short-circuits on a session-fetch client failure without invoking the native call or posting status', async () => {
    const { client, requests } = fakeNetworkClient({
      GET: new Error('network down'),
    });
    const { call, invocations } = fakeNativeCall(livenessOutcome);

    const result = await runCycle(client, call);

    expect(result).toEqual({ success: false, code: 'network-client-failed' });
    expect(invocations).toHaveLength(0);
    expect(requests).toEqual([sessionRequest]);
  });

  it('returns the native-call-failure code without submitting a status when the native call throws without a recognized code', async () => {
    const { client, requests } = fakeNetworkClient({
      GET: sessionResolved,
    });
    const { call } = fakeNativeCall(new Error('liveness SDK crashed'));

    const result = await runCycle(client, call);

    expect(result).toEqual({ success: false, code: 'native-call-failed' });
    expect(requests).toEqual([sessionRequest]);
  });

  it.each<NativeLivenessFailureCode>([
    'user-cancelled',
    'permission-denied',
    'session-invalid',
    'not-configured',
    'unknown-native-error',
  ])(
    'passes through the native failure code %s instead of collapsing it to native-call-failed',
    async (code) => {
      const { client, requests } = fakeNetworkClient({
        GET: sessionResolved,
      });
      const { call } = fakeNativeCall(
        Object.assign(new Error('native rejection'), { code })
      );

      const result = await runCycle(client, call);

      expect(result).toEqual({ success: false, code });
      expect(requests).toEqual([sessionRequest]);
    }
  );

  it('returns the network-client-failure code when the status-submit call fails', async () => {
    const { client, requests } = fakeNetworkClient({
      GET: sessionResolved,
      POST: new Error('network down'),
    });
    const { call } = fakeNativeCall(livenessOutcome);

    const result = await runCycle(client, call);

    expect(result).toEqual({ success: false, code: 'network-client-failed' });
    expect(requests).toHaveLength(2);
  });
});
