/// <reference lib="dom" />
import { CredentialException } from '../models/errors';
import { cancelGoogleSignIn, signInWithGoogle } from './google';
import {
  assertionToJson,
  mapWebAuthnError,
  registrationToJson,
  toCreationOptions,
  toRequestOptions,
} from './webauthn';

let googleClientId: string | null = null;
let preferImmediatelyAvailableCredentials = false;

function parseJson(json: string, what: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(json);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  throw new CredentialException(
    502,
    'Invalid request',
    `${what} is not a valid JSON object`
  );
}

function ensureWebAuthn(): void {
  if (
    typeof window === 'undefined' ||
    !window.PublicKeyCredential ||
    !navigator.credentials
  ) {
    throw new CredentialException(
      603,
      'Passkey is not supported on this device',
      'WebAuthn is not available in this browser'
    );
  }
}

async function createPasskey(requestJson: string): Promise<string> {
  ensureWebAuthn();
  const options = toCreationOptions(
    parseJson(requestJson, 'Passkey registration request')
  );
  try {
    const credential = await navigator.credentials.create({
      publicKey: options,
    });
    if (!credential) {
      throw new CredentialException(
        602,
        'Failed to create passkey credentials',
        'The browser returned no credential'
      );
    }
    return JSON.stringify(
      registrationToJson(credential as PublicKeyCredential)
    );
  } catch (error) {
    throw mapWebAuthnError(error, true);
  }
}

async function getPasskey(
  optionsJson: string
): Promise<Record<string, unknown>> {
  ensureWebAuthn();
  const json = parseJson(optionsJson, 'Passkey options');
  const publicKey = toRequestOptions(json);
  try {
    const credential = await navigator.credentials.get({
      publicKey,
      // Shows passkeys in the browser's autofill UI instead of a modal, when requested.
      ...(json.conditionalUI === true
        ? { mediation: 'conditional' as CredentialMediationRequirement }
        : {}),
    });
    if (!credential) {
      throw new CredentialException(
        202,
        'No credentials found',
        'The browser returned no credential'
      );
    }
    return assertionToJson(credential as PublicKeyCredential);
  } catch (error) {
    throw mapWebAuthnError(error, false);
  }
}

/**
 * Web implementation of the native-module surface used by the Android and iOS builds, so the
 * shared TypeScript API works unchanged under `react-native-web`.
 *
 * `getCredentials` mirrors the Flutter web plugin: it tries a passkey first, then Google Sign-In.
 * Password retrieval is not part of the unified call on the web.
 */
const WebCredentialManager = {
  async initialize(prefer: boolean, clientId: string | null): Promise<string> {
    if (typeof navigator === 'undefined' || !navigator.credentials) {
      throw new CredentialException(
        101,
        'Initialization failure',
        'The Credential Management API is not supported in this browser'
      );
    }
    preferImmediatelyAvailableCredentials = prefer;
    googleClientId = clientId;
    return 'Initialization successful';
  },

  /** Alias of `initialize`, matching the Android module. */
  init(prefer: boolean, clientId: string | null): Promise<string> {
    return WebCredentialManager.initialize(prefer, clientId);
  },

  async isGmsAvailable(): Promise<boolean> {
    return true;
  },

  async handleSignInWithGoogle(
    useButtonFlow: boolean,
    nonce: string | null
  ): Promise<string> {
    return JSON.stringify(
      await signInWithGoogle(googleClientId, useButtonFlow, nonce)
    );
  },

  getPasskeyCredential(requestJson: string): Promise<string> {
    return createPasskey(requestJson);
  },

  async savePasswordBasedCredential(
    username: string,
    password: string
  ): Promise<string> {
    const PasswordCredentialCtor = (
      window as unknown as {
        PasswordCredential?: new (data: object) => Credential;
      }
    ).PasswordCredential;
    if (!PasswordCredentialCtor || !navigator.credentials) {
      throw new CredentialException(
        103,
        'Not implemented',
        'Saving password credentials needs the Credential Management API (Chromium-based browsers)'
      );
    }
    try {
      const credential = new PasswordCredentialCtor({
        id: username,
        password,
        name: username,
      });
      await navigator.credentials.store(credential);
      return 'Credentials saved';
    } catch (error) {
      throw new CredentialException(
        302,
        'Create Credentials failed',
        error instanceof Error ? error.message : String(error)
      );
    }
  },

  async getCredentials(
    passKeyOptions: string | null,
    passKeyEnabled: boolean,
    passwordBasedCredentialEnabled: boolean,
    googleCredentialsEnabled: boolean
  ): Promise<string> {
    if (
      !(
        passKeyEnabled ||
        passwordBasedCredentialEnabled ||
        googleCredentialsEnabled
      )
    ) {
      throw new CredentialException(
        206,
        'Credential fetch options are not enabled',
        'Enable at least one credential fetch option (passkey, Google, or password).'
      );
    }
    if (!passKeyEnabled && !googleCredentialsEnabled) {
      throw new CredentialException(
        103,
        'Not implemented',
        'Fetching password credentials is not supported on the web; enable passkeys or Google'
      );
    }
    if (
      passKeyEnabled &&
      passKeyOptions === null &&
      !googleCredentialsEnabled
    ) {
      throw new CredentialException(
        208,
        'RequestJson is required',
        'Provide requestJson for passkey.'
      );
    }

    let firstError: unknown;
    if (passKeyEnabled && passKeyOptions !== null) {
      try {
        return JSON.stringify({
          type: 'PublicKeyCredentials',
          publicKeyCredentials: await getPasskey(passKeyOptions),
        });
      } catch (error) {
        firstError = error;
        if (!googleCredentialsEnabled) {
          throw error;
        }
        // Fall back to Google Sign-In, like the Flutter web plugin.
      }
    }

    try {
      const google = await signInWithGoogle(googleClientId, false, null);
      return JSON.stringify({
        type: 'GoogleCredentials',
        googleCredentials: google,
      });
    } catch (error) {
      throw firstError ?? error;
    }
  },

  /** Prefetching is an Android 14 feature; resolves `false` so callers can use one code path. */
  async prepareCredentials(): Promise<boolean> {
    return false;
  },

  async logout(): Promise<string> {
    cancelGoogleSignIn();
    return 'Logout successful';
  },

  /** Exposed for tests and diagnostics. */
  get preferImmediatelyAvailableCredentials(): boolean {
    return preferImmediatelyAvailableCredentials;
  },
};

export default WebCredentialManager;
