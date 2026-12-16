import { CredentialException } from '../models/errors';
import webModule from '../web/credential_manager.web';
import { decodeGoogleIdToken } from '../web/google';
import {
  base64urlToBuffer,
  bufferToBase64url,
  mapWebAuthnError,
  toCreationOptions,
  toRequestOptions,
} from '../web/webauthn';

const g = globalThis as unknown as Record<string, unknown>;

function bytes(...values: number[]): ArrayBuffer {
  return new Uint8Array(values).buffer;
}

function fakeAssertion() {
  return {
    id: 'AQID',
    rawId: bytes(1, 2, 3),
    type: 'public-key',
    authenticatorAttachment: 'platform',
    response: {
      clientDataJSON: bytes(4),
      authenticatorData: bytes(5),
      signature: bytes(6),
      userHandle: bytes(7),
    },
    getClientExtensionResults: () => ({}),
  };
}

function jwt(payload: object): string {
  const encode = (o: object) =>
    bufferToBase64url(new TextEncoder().encode(JSON.stringify(o)));
  return `${encode({ alg: 'none' })}.${encode(payload)}.sig`;
}

const credentials = { get: jest.fn(), create: jest.fn(), store: jest.fn() };
let originalNavigator: PropertyDescriptor | undefined;

beforeAll(() => {
  // Browsers (and Node 20+) expose a global `crypto`; Node 18, which CI uses, does not.
  if (!g.crypto) {
    g.crypto = require('crypto').webcrypto;
  }
  originalNavigator = Object.getOwnPropertyDescriptor(g, 'navigator');
});

afterAll(() => {
  if (originalNavigator) {
    Object.defineProperty(g, 'navigator', originalNavigator);
  }
});

beforeEach(() => {
  jest.resetAllMocks();
  Object.defineProperty(g, 'navigator', {
    value: { credentials },
    configurable: true,
    writable: true,
  });
  g.window = g;
  g.PublicKeyCredential = function PublicKeyCredential() {};
  delete g.google;
});

describe('base64url', () => {
  it('round-trips and tolerates missing padding', () => {
    const encoded = bufferToBase64url(bytes(251, 255, 254, 1));
    expect(encoded).toBe('-__-AQ');
    expect(new Uint8Array(base64urlToBuffer(encoded))).toEqual(
      new Uint8Array([251, 255, 254, 1])
    );
  });
});

describe('option conversion', () => {
  it('decodes challenge, user.id and exclude/allow descriptors', () => {
    const creation = toCreationOptions({
      challenge: 'AQID',
      rp: { id: 'example.com', name: 'Example' },
      user: { id: 'BAUG', name: 'u', displayName: 'U' },
      excludeCredentials: [{ id: 'Bw', type: 'public-key' }, { type: 'x' }],
    });
    expect(new Uint8Array(creation.challenge as ArrayBuffer)).toEqual(
      new Uint8Array([1, 2, 3])
    );
    expect(new Uint8Array(creation.user.id as ArrayBuffer)).toEqual(
      new Uint8Array([4, 5, 6])
    );
    expect(creation.excludeCredentials).toHaveLength(1);

    const request = toRequestOptions({
      challenge: 'AQID',
      rpId: 'example.com',
      conditionalUI: true,
      allowCredentials: [{ id: 'Bw', type: 'public-key' }],
    });
    expect(request.allowCredentials).toHaveLength(1);
    expect((request as unknown as Record<string, unknown>).conditionalUI).toBe(
      undefined
    );
  });

  it('rejects a non-string challenge with code 502', () => {
    expect(() => toRequestOptions({ rpId: 'example.com' })).toThrow(
      CredentialException
    );
    try {
      toRequestOptions({ challenge: 5 });
    } catch (e) {
      expect((e as CredentialException).code).toBe(502);
    }
  });
});

describe('error mapping', () => {
  it('maps NotAllowedError by operation', () => {
    const error = { name: 'NotAllowedError', message: 'denied' };
    expect(mapWebAuthnError(error, false).code).toBe(201);
    expect(mapWebAuthnError(error, true).code).toBe(601);
  });

  it('maps an existing credential during registration to 602', () => {
    expect(mapWebAuthnError({ name: 'InvalidStateError' }, true).code).toBe(
      602
    );
  });

  it('maps a bad rpId (SecurityError) to 204 for sign-in', () => {
    expect(mapWebAuthnError({ name: 'SecurityError' }, false).code).toBe(204);
  });
});

describe('web getCredentials', () => {
  const options = JSON.stringify({
    challenge: 'AQID',
    rpId: 'example.com',
    allowCredentials: [{ id: 'Bw', type: 'public-key' }],
  });

  it('returns a passkey assertion as WebAuthn JSON', async () => {
    credentials.get.mockResolvedValue(fakeAssertion());
    const result = JSON.parse(
      await webModule.getCredentials(options, true, false, false)
    );
    expect(result.type).toBe('PublicKeyCredentials');
    expect(result.publicKeyCredentials.id).toBe('AQID');
    expect(result.publicKeyCredentials.response.signature).toBe('Bg');
    const sent = credentials.get.mock.calls[0][0].publicKey;
    expect(sent.challenge).toBeInstanceOf(ArrayBuffer);
    expect(sent.allowCredentials).toHaveLength(1);
    expect(credentials.get.mock.calls[0][0].mediation).toBeUndefined();
  });

  it('asks for conditional mediation when conditionalUI is set', async () => {
    credentials.get.mockResolvedValue(fakeAssertion());
    await webModule.getCredentials(
      JSON.stringify({ challenge: 'AQID', rpId: 'x.com', conditionalUI: true }),
      true,
      false,
      false
    );
    expect(credentials.get.mock.calls[0][0].mediation).toBe('conditional');
  });

  it('rejects with 201 when the user dismisses the prompt', async () => {
    credentials.get.mockRejectedValue({ name: 'NotAllowedError' });
    await expect(
      webModule.getCredentials(options, true, false, false)
    ).rejects.toMatchObject({ code: 201 });
  });

  it('validates fetch options', async () => {
    await expect(
      webModule.getCredentials(null, false, false, false)
    ).rejects.toMatchObject({ code: 206 });
    await expect(
      webModule.getCredentials(null, true, false, false)
    ).rejects.toMatchObject({ code: 208 });
    await expect(
      webModule.getCredentials(null, false, true, false)
    ).rejects.toMatchObject({ code: 103 });
  });

  it('falls back to Google Sign-In when the passkey fails', async () => {
    credentials.get.mockRejectedValue({ name: 'NotAllowedError' });
    const token = jwt({ email: 'a@b.c', name: 'Zoë' });
    g.google = {
      accounts: {
        id: {
          initialize: (config: { callback: (r: object) => void }) => {
            (g.google as { cb?: unknown }).cb = config.callback;
          },
          prompt: () =>
            (g.google as { cb: (r: object) => void }).cb({ credential: token }),
          renderButton: jest.fn(),
          cancel: jest.fn(),
        },
      },
    };
    await webModule.initialize(false, 'client-id');
    const result = JSON.parse(
      await webModule.getCredentials(options, true, false, true)
    );
    expect(result.type).toBe('GoogleCredentials');
    expect(result.googleCredentials.email).toBe('a@b.c');
    expect(result.googleCredentials.displayName).toBe('Zoë');
  });

  it('reports the passkey error if Google also fails', async () => {
    credentials.get.mockRejectedValue({ name: 'NotAllowedError' });
    g.google = {
      accounts: {
        id: {
          initialize: jest.fn(),
          prompt: (cb: (n: object) => void) =>
            cb({
              isNotDisplayed: () => true,
              getNotDisplayedReason: () => 'suppressed',
              isSkippedMoment: () => false,
              getSkippedReason: () => '',
            }),
          renderButton: jest.fn(),
          cancel: jest.fn(),
        },
      },
    };
    await webModule.initialize(false, 'client-id');
    await expect(
      webModule.getCredentials(options, true, false, true)
    ).rejects.toMatchObject({ code: 201 });
  });
});

describe('web misc', () => {
  it('createPasskey returns registration JSON', async () => {
    credentials.create.mockResolvedValue({
      id: 'AQID',
      rawId: bytes(1, 2, 3),
      type: 'public-key',
      response: {
        clientDataJSON: bytes(1),
        attestationObject: bytes(2),
        getTransports: () => ['internal'],
      },
      getClientExtensionResults: () => ({}),
    });
    const json = JSON.parse(
      await webModule.getPasskeyCredential(
        JSON.stringify({
          challenge: 'AQID',
          rp: { id: 'example.com', name: 'E' },
          user: { id: 'BAUG', name: 'u', displayName: 'U' },
        })
      )
    );
    expect(json.response.attestationObject).toBe('Ag');
    expect(json.response.transports).toEqual(['internal']);
  });

  it('prepareCredentials resolves false and GMS is reported available', async () => {
    expect(await webModule.prepareCredentials()).toBe(false);
    expect(await webModule.isGmsAvailable()).toBe(true);
  });

  it('Google sign-in without a client id rejects with 503', async () => {
    await webModule.initialize(false, null);
    await expect(
      webModule.handleSignInWithGoogle(false, null)
    ).rejects.toMatchObject({ code: 503 });
  });

  it('decodes UTF-8 names and rejects malformed tokens', () => {
    const decoded = decodeGoogleIdToken(jwt({ sub: '42', name: 'Zoë 山' }));
    expect(decoded.email).toBe('42');
    expect(decoded.displayName).toBe('Zoë 山');
    expect(() => decodeGoogleIdToken('nope')).toThrow(CredentialException);
  });
});
