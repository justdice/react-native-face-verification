import { TurboModuleRegistry, type TurboModule } from 'react-native';

export interface LivenessCheckParams {
  region: string;
  identityPoolId: string;
  sessionId: string;
}

export interface ConfigureParams {
  region: string;
  identityPoolId: string;
}

export interface Spec extends TurboModule {
  livenessCheck(params: LivenessCheckParams): Promise<void>;
  configure(params: ConfigureParams): Promise<void>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('FaceVerification');
