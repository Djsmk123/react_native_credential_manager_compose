/**
 * Error thrown by every call into the native module.
 *
 * `code` uses the same numeric codes as the Flutter `credential_manager` plugin, on both Android
 * and iOS, so handling can be shared across platforms:
 *
 * | Code | Meaning |
 * | ---- | ------- |
 * | 101 | Initialization failure |
 * | 103 | Not implemented on this platform |
 * | 201 | Login cancelled |
 * | 202 | No credentials found |
 * | 204 | Login failed |
 * | 206 | No credential fetch option enabled |
 * | 207 | No Google account present (Android launches account settings) |
 * | 208 | `passKeyOptions` (request JSON) is required for passkeys |
 * | 209 | Google Play Services not available (Android) |
 * | 301 | Saving credentials cancelled |
 * | 302 | Creating credentials failed |
 * | 501 | Invalid Google ID token response |
 * | 502 | Invalid request |
 * | 503 | Google client not initialized (pass `googleClientId` to `init`) |
 * | 601 | Passkey operation cancelled |
 * | 602 | Passkey creation failed |
 * | 603 | Passkey unavailable or failed |
 * | 701 | Logout failed |
 */
export class CredentialException extends Error {
  /** Numeric error code, or `-1` when the native layer did not supply one. */
  code: number;
  /** Extra detail from the platform, when available. */
  details?: string;

  constructor(code: number, message: string, details?: string) {
    super(message);
    this.name = 'CredentialException';
    this.code = code;
    this.details = details;
    // Keep `instanceof` working when compiled to ES5.
    Object.setPrototypeOf(this, CredentialException.prototype);
  }
}

/** Type guard for [CredentialException]. */
export function isCredentialException(
  error: unknown
): error is CredentialException {
  return error instanceof CredentialException;
}

/**
 * Converts a rejection from the native module (`{code, message, userInfo/nativeStackAndroid, ...}`)
 * into a [CredentialException].
 */
export function toCredentialException(error: unknown): CredentialException {
  if (isCredentialException(error)) {
    return error;
  }
  const e = (error ?? {}) as {
    code?: unknown;
    message?: unknown;
    userInfo?: { NSLocalizedDescription?: unknown };
    nativeError?: { message?: unknown };
  };
  const parsed = Number(e.code);
  const code = Number.isFinite(parsed) ? parsed : -1;
  const message =
    typeof e.message === 'string' && e.message.length > 0
      ? e.message
      : 'Unknown credential manager error';
  const details =
    typeof e.userInfo?.NSLocalizedDescription === 'string'
      ? e.userInfo.NSLocalizedDescription
      : typeof e.nativeError?.message === 'string'
        ? e.nativeError.message
        : undefined;
  return new CredentialException(code, message, details);
}
