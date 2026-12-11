import NativeFaceVerification, {
  type ConfigureParams,
} from '../NativeFaceVerification';
import { configureFaceVerification } from '../configureFaceVerification';

jest.mock('../NativeFaceVerification', () => ({
  configure: jest.fn(),
}));

const mockedConfigure = jest.mocked(NativeFaceVerification.configure);

const params: ConfigureParams = {
  region: 'eu-west-1',
  identityPoolId: 'eu-west-1:identity-pool',
};

describe('configureFaceVerification', () => {
  beforeEach(() => {
    mockedConfigure.mockReset();
  });

  it('delegates to the native configure method with the given params and resolves', async () => {
    mockedConfigure.mockResolvedValue(undefined);

    await expect(configureFaceVerification(params)).resolves.toBeUndefined();

    expect(mockedConfigure).toHaveBeenCalledTimes(1);
    expect(mockedConfigure).toHaveBeenCalledWith(params);
  });

  it('propagates a native rejection unchanged', async () => {
    const error = new Error('not configured yet');
    mockedConfigure.mockRejectedValue(error);

    await expect(configureFaceVerification(params)).rejects.toThrow(error);
  });
});
