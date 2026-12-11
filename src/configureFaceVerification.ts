import NativeFaceVerification, {
  type ConfigureParams,
} from './NativeFaceVerification';

export function configureFaceVerification(
  params: ConfigureParams
): Promise<void> {
  return NativeFaceVerification.configure(params);
}
