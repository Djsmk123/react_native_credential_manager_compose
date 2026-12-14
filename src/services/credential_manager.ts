import RnCredentialManager from '../channel/channel';
import {
  CredentialModel,
  CredentialType,
  type FetchOptions,
  type GoogleIdTokenCredential,
  type PasskeyCreationOptions,
  type PasskeyLoginOptions,
} from '../models/credentials';
import { toCredentialException } from '../models/errors';
import { Platform } from 'react-native';

const DEFAULT_FETCH_OPTIONS: FetchOptions = {
  passKeyEnabled: true,
  passwordBasedCredentialEnabled: true,
  googleCredentialsEnabled: true,
};

/** Accepts either a ready-made JSON string or an options object. */
function toRequestJson(
  options: string | PasskeyLoginOptions | PasskeyCreationOptions | null
): string | null {
  if (options === null || options === undefined) {
    return null;
  }
  return typeof options === 'string' ? options : JSON.stringify(options);
}

/** Runs a native call and rethrows any failure as a `CredentialException`. */
async function call<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw toCredentialException(error);
  }
}

/**
 * Whether the credential manager is available on this platform (Android, iOS and web).
 */
function isSupported(): boolean {
  return (
    Platform.OS === 'android' || Platform.OS === 'ios' || Platform.OS === 'web'
  );
}

function assertSupported(): void {
  if (!isSupported()) {
    throw toCredentialException({
      code: '103',
      message: 'Platform not supported',
    });
  }
}

/**
 * Initializes the credential manager. Call this once before anything else.
 *
 * @param preferImmediatelyAvailableCredentials Prefer credentials that are available on the device
 *   without extra prompts.
 * @param googleClientId Google **web** OAuth client ID, required for Google Sign-In (Android).
 * @throws {CredentialException} 103 on unsupported platforms, 101 if native initialization fails.
 */
async function init(
  preferImmediatelyAvailableCredentials: boolean,
  googleClientId?: string
): Promise<string> {
  assertSupported();
  return call<string>(() =>
    RnCredentialManager.initialize(
      preferImmediatelyAvailableCredentials,
      googleClientId ?? null
    )
  );
}

/**
 * Whether Google Play Services is available (Android). Always `true` on iOS. Call after `init`.
 */
async function isGmsAvailable(): Promise<boolean> {
  assertSupported();
  return call<boolean>(() => RnCredentialManager.isGmsAvailable());
}

/**
 * Signs in with Google (Android only; rejects with code 103 on iOS).
 *
 * @param buttonFlow `true` for the "Sign in with Google" button flow, `false` for One Tap.
 * @param nonce Optional nonce, e.g. one issued by your backend, for replay protection. A random
 *   nonce is generated when omitted, but then you cannot verify it server-side.
 * @throws {CredentialException} e.g. 503 (no `googleClientId`), 209 (no Play Services), 207
 *   (no Google account).
 */
async function signInWithGoogle(
  buttonFlow: boolean,
  nonce?: string
): Promise<GoogleIdTokenCredential | null> {
  assertSupported();
  const credential = await call<string>(() =>
    RnCredentialManager.handleSignInWithGoogle(buttonFlow, nonce ?? null)
  );
  return JSON.parse(credential);
}

/**
 * Creates a passkey from a WebAuthn registration request.
 *
 * @param requestJson The registration options as a JSON string or object. `challenge` and
 *   `user.id` must be Base64URL encoded.
 * @returns The registration response as a WebAuthn JSON string to send to your server.
 * @throws {CredentialException} 601 cancelled, 602 failed, 603 unavailable.
 */
async function createPasskey(
  requestJson: string | PasskeyCreationOptions
): Promise<string> {
  assertSupported();
  return call<string>(() =>
    RnCredentialManager.getPasskeyCredential(toRequestJson(requestJson))
  );
}

/**
 * Saves a username and password (Android only; rejects with code 103 on iOS, where the system
 * AutoFill handles passwords).
 */
async function savePasswordBasedCredential(
  username: string,
  password: string
): Promise<void> {
  assertSupported();
  return call<void>(() =>
    RnCredentialManager.savePasswordBasedCredential(username, password)
  );
}

/**
 * Retrieves credentials.
 *
 * @param passKeyOptions WebAuthn request options (object or JSON string) with `challenge`, `rpId`
 *   and optionally `allowCredentials`. Required when `fetchOptions.passKeyEnabled` is set.
 * @param fetchOptions Which credential types to request. iOS supports passkeys only.
 * @returns The credential the user picked, or `null` if the platform returned nothing.
 * @throws {CredentialException} e.g. 201 cancelled, 202 none found, 206 nothing enabled, 208
 *   missing options.
 */
async function getCredentials(
  passKeyOptions: string | PasskeyLoginOptions | null,
  fetchOptions: FetchOptions = DEFAULT_FETCH_OPTIONS
): Promise<CredentialModel | null> {
  assertSupported();
  const res = await call<string | null>(() =>
    RnCredentialManager.getCredentials(
      toRequestJson(passKeyOptions),
      fetchOptions.passKeyEnabled,
      fetchOptions.passwordBasedCredentialEnabled,
      fetchOptions.googleCredentialsEnabled
    )
  );
  if (res === null || res === undefined) {
    return null;
  }
  const resJson = JSON.parse(res);
  return new CredentialModel(
    resJson.type as CredentialType,
    resJson.type === CredentialType.PasswordCredentials
      ? resJson.passwordCredentials
      : null,
    resJson.type === CredentialType.GoogleCredentials
      ? resJson.googleCredentials
      : null,
    resJson.type === CredentialType.PublicKeyCredentials
      ? resJson.publicKeyCredentials
      : null
  );
}

/**
 * Prefetches a credential request so the next matching `getCredentials` call resolves faster.
 * Works on Android 14+; resolves `false` elsewhere (older Android, iOS) and the normal flow is used.
 * Call `getCredentials` afterwards with the same arguments.
 */
async function prepareCredentials(
  passKeyOptions: string | PasskeyLoginOptions | null,
  fetchOptions: FetchOptions = DEFAULT_FETCH_OPTIONS
): Promise<boolean> {
  assertSupported();
  return call<boolean>(() =>
    RnCredentialManager.prepareCredentials(
      toRequestJson(passKeyOptions),
      fetchOptions.passKeyEnabled,
      fetchOptions.passwordBasedCredentialEnabled,
      fetchOptions.googleCredentialsEnabled
    )
  );
}

/** Clears the credential state held by the provider (Android). A no-op on iOS. */
async function logout(): Promise<string> {
  assertSupported();
  return call<string>(() => RnCredentialManager.logout());
}

// Exporting the CredentialManager object containing all the functions for external use.
const instance = {
  init,
  isGmsAvailable,
  signInWithGoogle,
  createPasskey,
  savePasswordBasedCredential,
  getCredentials,
  prepareCredentials,
  isSupported,
  logout,
};
export default instance;
