/// <reference lib="dom" />
import { CredentialException } from '../models/errors';

/** Decodes Base64URL (with or without padding) into an ArrayBuffer. */
export function base64urlToBuffer(value: string): ArrayBuffer {
  const padding = '=='.slice(0, (4 - (value.length % 4)) % 4);
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + padding;
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    view[i] = binary.charCodeAt(i);
  }
  return buffer;
}

/** Encodes bytes as unpadded Base64URL. */
export function bufferToBase64url(
  buffer: ArrayBuffer | ArrayBufferView
): string {
  const bytes =
    buffer instanceof ArrayBuffer
      ? new Uint8Array(buffer)
      : new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/[=]+$/, '');
}

type Json = Record<string, unknown>;

function decodeField(json: Json, key: string, where: string): ArrayBuffer {
  const value = json[key];
  if (typeof value !== 'string') {
    throw new CredentialException(
      502,
      'Invalid request',
      `${where}.${key} must be a Base64URL string`
    );
  }
  try {
    return base64urlToBuffer(value);
  } catch {
    throw new CredentialException(
      502,
      'Invalid request',
      `${where}.${key} is not valid Base64URL`
    );
  }
}

function decodeDescriptors(
  list: unknown
): PublicKeyCredentialDescriptor[] | undefined {
  if (!Array.isArray(list)) {
    return undefined;
  }
  const descriptors: PublicKeyCredentialDescriptor[] = [];
  for (const entry of list as Json[]) {
    // Skip entries without a usable id, like the native implementations do.
    if (typeof entry?.id !== 'string') {
      continue;
    }
    try {
      descriptors.push({
        ...(entry as object),
        id: base64urlToBuffer(entry.id),
      } as PublicKeyCredentialDescriptor);
    } catch {
      // ignore an undecodable id
    }
  }
  return descriptors;
}

/** Turns WebAuthn creation-options JSON (Base64URL strings) into browser options (ArrayBuffers). */
export function toCreationOptions(
  json: Json
): PublicKeyCredentialCreationOptions {
  const user = (json.user ?? {}) as Json;
  const decodedUser = { ...user, id: decodeField(user, 'id', 'user') };
  const excluded = decodeDescriptors(json.excludeCredentials);
  return {
    ...(json as object),
    challenge: decodeField(json, 'challenge', 'options'),
    user: decodedUser,
    ...(excluded ? { excludeCredentials: excluded } : {}),
  } as unknown as PublicKeyCredentialCreationOptions;
}

/** Turns WebAuthn request-options JSON into browser options. Drops the non-standard `conditionalUI` flag. */
export function toRequestOptions(
  json: Json
): PublicKeyCredentialRequestOptions {
  const rest: Json = { ...json };
  delete rest.conditionalUI;
  const allowed = decodeDescriptors(json.allowCredentials);
  return {
    ...(rest as object),
    challenge: decodeField(json, 'challenge', 'options'),
    ...(allowed ? { allowCredentials: allowed } : {}),
  } as unknown as PublicKeyCredentialRequestOptions;
}

/** WebAuthn JSON for a newly created credential. */
export function registrationToJson(credential: PublicKeyCredential): Json {
  const response = credential.response as AuthenticatorAttestationResponse;
  const publicKey = response.getPublicKey?.();
  const authenticatorData = response.getAuthenticatorData?.();
  return {
    id: credential.id,
    rawId: bufferToBase64url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    response: {
      clientDataJSON: bufferToBase64url(response.clientDataJSON),
      attestationObject: bufferToBase64url(response.attestationObject),
      transports: response.getTransports?.() ?? [],
      publicKeyAlgorithm: response.getPublicKeyAlgorithm?.(),
      publicKey: publicKey ? bufferToBase64url(publicKey) : undefined,
      authenticatorData: authenticatorData
        ? bufferToBase64url(authenticatorData)
        : undefined,
    },
    clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
  };
}

/** WebAuthn JSON for a sign-in assertion. */
export function assertionToJson(credential: PublicKeyCredential): Json {
  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    id: credential.id,
    rawId: bufferToBase64url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    response: {
      clientDataJSON: bufferToBase64url(response.clientDataJSON),
      authenticatorData: bufferToBase64url(response.authenticatorData),
      signature: bufferToBase64url(response.signature),
      userHandle: response.userHandle
        ? bufferToBase64url(response.userHandle)
        : null,
    },
    clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
  };
}

/**
 * Maps a browser WebAuthn failure to the numeric codes the Android and iOS implementations use.
 * Browsers deliberately do not tell a cancelled prompt from "no matching passkey" (both are
 * `NotAllowedError`), so that case is reported as a cancellation.
 */
export function mapWebAuthnError(
  error: unknown,
  registering: boolean
): CredentialException {
  if (error instanceof CredentialException) {
    return error;
  }
  const name = (error as { name?: string } | null)?.name ?? '';
  const detail = error instanceof Error ? error.message : String(error);
  switch (name) {
    case 'NotAllowedError':
    case 'AbortError':
      return registering
        ? new CredentialException(
            601,
            'Save credentials operation was cancelled',
            detail
          )
        : new CredentialException(201, 'Login cancelled', detail);
    case 'InvalidStateError':
      return new CredentialException(
        registering ? 602 : 204,
        registering
          ? 'A passkey for this account already exists on this authenticator'
          : 'Login failed',
        detail
      );
    case 'SecurityError':
      return new CredentialException(
        registering ? 602 : 204,
        'The relying party ID is not valid for this origin',
        `Use your site's domain (or localhost in development) as rpId, over HTTPS. ${detail}`
      );
    case 'NotSupportedError':
      return new CredentialException(
        registering ? 603 : 204,
        'Passkeys are not supported in this browser',
        detail
      );
    default:
      return registering
        ? new CredentialException(603, 'Failed to fetch passkey', detail)
        : new CredentialException(204, 'Login failed', detail);
  }
}
