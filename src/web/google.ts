/// <reference lib="dom" />
import { CredentialException } from '../models/errors';

/**
 * Minimal typings for Google Identity Services (https://accounts.google.com/gsi/client), loaded lazily.
 * Reference: https://developers.google.com/identity/gsi/web/reference/js-reference
 */
interface GsiCredentialResponse {
  credential: string;
}

interface GsiPromptMomentNotification {
  isNotDisplayed: () => boolean;
  getNotDisplayedReason: () => string;
  isSkippedMoment: () => boolean;
  getSkippedReason: () => string;
}

interface GsiAccountsId {
  initialize: (config: Record<string, unknown>) => void;
  prompt: (
    callback?: (notification: GsiPromptMomentNotification) => void
  ) => void;
  renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
  cancel: () => void;
}

type GoogleWindow = Window & { google?: { accounts: { id: GsiAccountsId } } };

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const ONE_TAP_TIMEOUT_MS = 30000;

let scriptPromise: Promise<void> | null = null;
let buttonContainer: HTMLElement | null = null;

function gsi(): GsiAccountsId | undefined {
  return (window as GoogleWindow).google?.accounts?.id;
}

/** Lazily loads the Google Identity Services client library. */
function loadGoogleIdentityServices(): Promise<void> {
  if (typeof window !== 'undefined' && gsi()) {
    return Promise.resolve();
  }
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(
      new Error('Google Identity Services requires a browser environment')
    );
  }
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = GIS_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null; // allow a retry
        reject(new Error('Failed to load Google Identity Services script'));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

/** Off-screen container for GIS's real button. GIS only starts the flow from a genuine click on it. */
function getButtonContainer(): HTMLElement {
  if (!buttonContainer) {
    const container = document.createElement('div');
    container.style.position = 'fixed';
    container.style.top = '-9999px';
    container.style.left = '-9999px';
    container.setAttribute('aria-hidden', 'true');
    document.body.appendChild(container);
    buttonContainer = container;
  }
  buttonContainer.innerHTML = '';
  return buttonContainer;
}

function randomNonce(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Decodes a Google ID token (JWT) into the shape returned on Android. */
export function decodeGoogleIdToken(idToken: string): Record<string, unknown> {
  const parts = idToken.split('.');
  const payloadPart = parts[1];
  if (parts.length !== 3 || !payloadPart) {
    throw new CredentialException(
      501,
      'Received an invalid google id token response',
      'Invalid JWT format'
    );
  }
  let payload: Record<string, string | undefined>;
  try {
    let base64 = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) {
      base64 += '=';
    }
    // atob yields a binary string; re-decode as UTF-8 so non-ASCII names survive.
    const binary = atob(base64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) {
    throw new CredentialException(
      501,
      'Received an invalid google id token response',
      error instanceof Error ? error.message : String(error)
    );
  }
  return {
    email: payload.email ?? payload.sub,
    idToken,
    displayName: payload.name,
    givenName: payload.given_name,
    familyName: payload.family_name,
    phoneNumber: payload.phone_number,
    profilePictureUri: payload.picture,
  };
}

/**
 * Google Sign-In through Google Identity Services (backed by FedCM in supporting browsers).
 *
 * @param useButtonFlow `true`: forward a click to GIS's own button (call this from a user gesture).
 *   `false`: One Tap prompt.
 * @param nonce Optional replay-protection nonce; a random one is used when omitted.
 */
export async function signInWithGoogle(
  clientId: string | null,
  useButtonFlow: boolean,
  nonce?: string | null
): Promise<Record<string, unknown>> {
  if (!clientId) {
    throw new CredentialException(
      503,
      'Google client is not initialized yet',
      'Pass googleClientId (a Google Web OAuth client ID) to init()'
    );
  }
  try {
    await loadGoogleIdentityServices();
  } catch (error) {
    throw new CredentialException(
      204,
      'Failed to load Google Identity Services',
      error instanceof Error ? error.message : String(error)
    );
  }
  const accounts = gsi();
  if (!accounts) {
    throw new CredentialException(
      204,
      'Google Identity Services failed to initialize',
      null as never
    );
  }

  return new Promise<Record<string, unknown>>((resolve, reject) => {
    let settled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    accounts.initialize({
      client_id: clientId,
      nonce: nonce || randomNonce(),
      auto_select: false,
      use_fedcm_for_prompt: true,
      use_fedcm_for_button: true,
      itp_support: true,
      callback: (response: GsiCredentialResponse) => {
        if (settled) return;
        settled = true;
        if (timeoutId !== undefined) clearTimeout(timeoutId);
        try {
          resolve(decodeGoogleIdToken(response.credential));
        } catch (error) {
          reject(error);
        }
      },
    });

    if (useButtonFlow) {
      const container = getButtonContainer();
      accounts.renderButton(container, { type: 'standard' });
      // Forwarding the click relies on transient user activation from the app's own button press.
      const clickable =
        container.querySelector<HTMLElement>('div[role="button"]');
      if (!clickable) {
        settled = true;
        reject(
          new CredentialException(
            502,
            'Invalid request',
            'Failed to render the Google Sign-In button'
          )
        );
        return;
      }
      clickable.click();
      return;
    }

    // Under FedCM the browser, not this callback, controls prompt visibility, so a dismissed prompt
    // does not always notify us. A timeout keeps the promise from hanging forever.
    timeoutId = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(
        new CredentialException(
          204,
          'Login failed',
          'Google One Tap timed out waiting for a prompt response'
        )
      );
    }, ONE_TAP_TIMEOUT_MS);

    accounts.prompt((notification) => {
      if (settled) return;
      if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
        settled = true;
        if (timeoutId !== undefined) clearTimeout(timeoutId);
        const reason = notification.isNotDisplayed()
          ? notification.getNotDisplayedReason()
          : notification.getSkippedReason();
        reject(
          new CredentialException(
            201,
            'Login cancelled',
            `Google One Tap was not shown or was dismissed: ${reason}`
          )
        );
      }
    });
  });
}

/** Cancels any in-flight Google Identity Services prompt. */
export function cancelGoogleSignIn(): void {
  gsi()?.cancel();
}
