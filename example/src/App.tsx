import { useEffect, useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import {
  verifyFace,
  configureFaceVerification,
  type FaceVerificationCycleConfig,
  type FaceVerificationCycleResult,
  type NetworkClient,
  type NetworkClientResponse,
} from '@justdice/react-native-face-verification';

const config: FaceVerificationCycleConfig = {
  sessionUrl: 'https://example.com/fv-session',
  statusUrl: 'https://example.com/fv-session-status',
  region: 'eu-west-1',
  identityPoolId: 'eu-west-1:example-identity-pool',
};

// Stands in for the host app's HTTP layer: the library issues the two backend
// requests through a client the app supplies, so this example fakes them.
const stubNetworkClient: NetworkClient = async (request) => {
  const data =
    request.method === 'GET' ? { sessionId: 'example-session' } : undefined;
  return { ok: true, data } as NetworkClientResponse<never>;
};

export default function App() {
  const [result, setResult] = useState<FaceVerificationCycleResult | null>(
    null
  );

  useEffect(() => {
    configureFaceVerification({
      region: config.region,
      identityPoolId: config.identityPoolId,
    })
      .then(() => verifyFace(config, stubNetworkClient))
      .then(setResult);
  }, []);

  return (
    <View style={styles.container}>
      <Text>
        Result: {result === null ? 'pending...' : JSON.stringify(result)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
