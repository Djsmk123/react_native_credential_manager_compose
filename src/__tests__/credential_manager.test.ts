import { Platform } from 'react-native';
import channel from '../channel/channel';
import credentialManager, {
  CredentialException,
  isCredentialException,
} from '../index';

jest.mock('../channel/channel', () => ({
  __esModule: true,
  default: {
    initialize: jest.fn(),
    isGmsAvailable: jest.fn(),
    handleSignInWithGoogle: jest.fn(),
    getPasskeyCredential: jest.fn(),
    savePasswordBasedCredential: jest.fn(),
    getCredentials: jest.fn(),
    prepareCredentials: jest.fn(),
    logout: jest.fn(),
  },
}));

type NativeMocks = Record<
  | 'initialize'
  | 'isGmsAvailable'
  | 'handleSignInWithGoogle'
  | 'getPasskeyCredential'
  | 'savePasswordBasedCredential'
  | 'getCredentials'
  | 'prepareCredentials'
  | 'logout',
  jest.Mock
>;

const native = channel as unknown as NativeMocks;

const { instance } = credentialManager;

beforeEach(() => {
  jest.resetAllMocks();
  Platform.OS = 'android';
});

describe('platform support', () => {
  it('supports android, ios and web only', () => {
    expect(instance.isSupported()).toBe(true);
    Platform.OS = 'ios';
    expect(instance.isSupported()).toBe(true);
    Platform.OS = 'web';
    expect(instance.isSupported()).toBe(true);
    Platform.OS = 'windows';
    expect(instance.isSupported()).toBe(false);
  });

  it('rejects with code 103 on unsupported platforms', async () => {
    Platform.OS = 'windows';
    await expect(instance.init(true)).rejects.toMatchObject({ code: 103 });
    expect(native.initialize).not.toHaveBeenCalled();
  });
});

describe('init', () => {
  it('forwards arguments, passing null for a missing client id', async () => {
    native.initialize.mockResolvedValue('Initialization successful');
    await instance.init(true);
    expect(native.initialize).toHaveBeenCalledWith(true, null);
    await instance.init(false, 'client-id');
    expect(native.initialize).toHaveBeenLastCalledWith(false, 'client-id');
  });
});

describe('errors', () => {
  it('wraps native rejections in CredentialException with a numeric code', async () => {
    native.getCredentials.mockRejectedValue({
      code: '201',
      message: 'Login canceled',
    });
    const error = await instance
      .getCredentials(null, {
        passKeyEnabled: false,
        passwordBasedCredentialEnabled: true,
        googleCredentialsEnabled: false,
      })
      .catch((e) => e);
    expect(isCredentialException(error)).toBe(true);
    expect(error).toBeInstanceOf(CredentialException);
    expect(error.code).toBe(201);
    expect(error.message).toBe('Login canceled');
  });

  it('uses -1 when the native error has no numeric code', async () => {
    native.logout.mockRejectedValue({ code: 'LOGOUT_ERROR', message: 'boom' });
    await expect(instance.logout()).rejects.toMatchObject({
      code: -1,
      message: 'boom',
    });
  });
});

describe('getCredentials', () => {
  const options = {
    challenge: 'Y2hhbGxlbmdl',
    rpId: 'example.com',
    allowCredentials: [{ id: 'abc123', type: 'public-key' as const }],
  };

  it('serialises an options object, keeping allowCredentials', async () => {
    native.getCredentials.mockResolvedValue(
      JSON.stringify({
        type: 'PublicKeyCredentials',
        publicKeyCredentials: { id: 'abc123' },
      })
    );
    const result = await instance.getCredentials(options);
    const sent = JSON.parse(native.getCredentials.mock.calls[0][0]);
    expect(sent.allowCredentials).toEqual(options.allowCredentials);
    expect(native.getCredentials.mock.calls[0].slice(1)).toEqual([
      true,
      true,
      true,
    ]);
    expect(result?.publicKeyCredential).toEqual({ id: 'abc123' });
    expect(result?.passwordBasedCredential).toBeNull();
  });

  it('passes JSON strings through unchanged', async () => {
    native.getCredentials.mockResolvedValue(
      JSON.stringify({
        type: 'PasswordCredentials',
        passwordCredentials: { username: 'u', password: 'p' },
      })
    );
    const json = JSON.stringify(options);
    const result = await instance.getCredentials(json);
    expect(native.getCredentials.mock.calls[0][0]).toBe(json);
    expect(result?.type).toBe(
      credentialManager.CredentialType.PasswordCredentials
    );
    expect(result?.passwordBasedCredential).toEqual({
      username: 'u',
      password: 'p',
    });
  });

  it('maps google credentials', async () => {
    native.getCredentials.mockResolvedValue(
      JSON.stringify({
        type: 'GoogleCredentials',
        googleCredentials: { email: 'a@b.c', idToken: 't' },
      })
    );
    const result = await instance.getCredentials(null);
    expect(result?.googleCredentials).toEqual({ email: 'a@b.c', idToken: 't' });
  });

  it('returns null when native resolves nothing', async () => {
    native.getCredentials.mockResolvedValue(null);
    expect(await instance.getCredentials(null)).toBeNull();
  });
});

describe('prepareCredentials', () => {
  it('forwards options and returns the native boolean', async () => {
    native.prepareCredentials.mockResolvedValue(true);
    const prepared = await instance.prepareCredentials(
      { challenge: 'c', rpId: 'example.com' },
      {
        passKeyEnabled: true,
        passwordBasedCredentialEnabled: false,
        googleCredentialsEnabled: false,
      }
    );
    expect(prepared).toBe(true);
    expect(native.prepareCredentials.mock.calls[0].slice(1)).toEqual([
      true,
      false,
      false,
    ]);
  });
});

describe('signInWithGoogle', () => {
  it('forwards the nonce and parses the credential', async () => {
    native.handleSignInWithGoogle.mockResolvedValue(
      JSON.stringify({ email: 'a@b.c', idToken: 't' })
    );
    const credential = await instance.signInWithGoogle(true, 'my-nonce');
    expect(native.handleSignInWithGoogle).toHaveBeenCalledWith(
      true,
      'my-nonce'
    );
    expect(credential).toEqual({ email: 'a@b.c', idToken: 't' });
  });

  it('sends null when no nonce is given', async () => {
    native.handleSignInWithGoogle.mockResolvedValue('{}');
    await instance.signInWithGoogle(false);
    expect(native.handleSignInWithGoogle).toHaveBeenCalledWith(false, null);
  });
});

describe('createPasskey', () => {
  it('serialises an options object', async () => {
    native.getPasskeyCredential.mockResolvedValue('{"id":"x"}');
    const request = {
      challenge: 'c',
      rp: { id: 'example.com', name: 'Example' },
      user: { id: 'dXNlcg', name: 'u', displayName: 'U' },
    };
    expect(await instance.createPasskey(request)).toBe('{"id":"x"}');
    expect(JSON.parse(native.getPasskeyCredential.mock.calls[0][0])).toEqual(
      request
    );
  });
});

describe('isGmsAvailable', () => {
  it('returns the native value', async () => {
    native.isGmsAvailable.mockResolvedValue(false);
    expect(await instance.isGmsAvailable()).toBe(false);
  });
});
