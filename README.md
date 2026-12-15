# react-native-rn-credential-manager

Passkeys, passwords and Google Sign-In for React Native on Android, iOS and the web, built on the platform credential APIs:

| | Android | iOS | Web (`react-native-web`) |
| --- | --- | --- | --- |
| Passkeys (create + sign in) | ✅ Android 11+ (API 30) ¹ | ✅ iOS 16+ | ✅ WebAuthn |
| `allowCredentials` filtering | ✅ | ✅ | ✅ |
| Password credentials | ✅ | ➖ system AutoFill (calls reject with `103`) | save only, Chromium ² |
| Google Sign-In | ✅ | ➖ rejects with `103` | ✅ Google Identity Services / FedCM |
| `prepareCredentials` prefetch | ✅ Android 14+ | resolves `false` | resolves `false` |

¹ The native code rejects passkey creation on API 29 (Android 10) and below with code `603`.
² Saving uses the Credential Management API (Chromium-based browsers). `getCredentials` on the web returns passkeys
and Google only, like the Flutter web plugin.

This package shares its design, error codes and request format with the Flutter plugin
[`credential_manager`](https://pub.dev/packages/credential_manager)
([docs](https://djsmk123.github.io/flutter_credential_manager_compose/)), so a backend that works for one works for
the other.

## Requirements

- React Native with autolinking (the example app uses 0.75)
- Android: API 23+ (Android 6.0), Java 17 and Kotlin 1.9+. The default `androidx.credentials` 1.3.0 builds with the
  toolchain React Native 0.75 ships (`compileSdk` 34, AGP 8.x). To compile against a newer version (for example
  because another library in your app depends on `androidx.credentials` 1.5+), add to your root `android/build.gradle`:

  ```gradle
  ext {
    credentialsVersion = "1.6.0" // needs compileSdk 35+, AGP 8.6+ and Kotlin 2.0+
  }
  ```
- iOS: whatever your React Native version requires to build; passkeys need iOS 16+ at runtime

## Install

```sh
npm install react-native-rn-credential-manager
# or
yarn add react-native-rn-credential-manager
```

iOS: `cd ios && pod install`.

## Android setup

1. Add ProGuard rules in `android/app/proguard-rules.pro`:

   ```
   -if class androidx.credentials.CredentialManager
   -keep class androidx.credentials.playservices.** {
     *;
   }
   ```

2. Reference them in `android/app/build.gradle`:

   ```gradle
   android {
     buildTypes {
       release {
         minifyEnabled true
         proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
       }
     }
   }
   ```

3. **Digital Asset Links** (needed for passkeys). Host `https://yourdomain.com/.well-known/assetlinks.json`:

   ```json
   [
     {
       "relation": ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"],
       "target": {
         "namespace": "android_app",
         "package_name": "your.package.name",
         "sha256_cert_fingerprints": ["YOUR_APP_SIGNATURE_SHA256_HASH"]
       }
     }
   ]
   ```

4. **Google Sign-In** (optional). In the Google Cloud Console create an OAuth client of type **Android** (package
   name + SHA-1) and a separate **Web application** client. Pass the *web* client ID as `googleClientId` to `init`.

## iOS setup

1. In Xcode: *Signing & Capabilities* → **+ Capability** → **Associated Domains**, and add
   `webcredentials:yourdomain.com` (and `applinks:yourdomain.com` if you also use universal links).
2. Host `https://yourdomain.com/.well-known/apple-app-site-association`:

   ```json
   {
     "webcredentials": { "apps": ["TEAMID.your.bundle.identifier"] }
   }
   ```

3. Passkeys need iCloud Keychain enabled on the device or simulator, and a passcode set.

The pod links `AuthenticationServices` automatically. Only CocoaPods integration is provided (no Swift Package
Manager manifest).

## Web setup

Nothing to install or add to `index.html`: the web implementation is TypeScript in this package and loads Google
Identity Services itself when you use Google Sign-In. It is selected automatically by bundlers that resolve the
`.web` platform extension (`react-native-web` with Metro, webpack, Vite or Expo web).

- Serve the app over **HTTPS** (or `http://localhost` in development); WebAuthn requires a secure context.
- Use your site's domain (or `localhost`) as `rpId`.
- **Google Sign-In:** create a Google **Web application** OAuth client, add every origin you run from (for example
  `http://localhost:8081` and `https://yourdomain.com`) under *Authorized JavaScript origins*, and pass the client ID
  as `googleClientId` to `init`. The origin must match exactly, with no trailing slash. The button flow
  (`signInWithGoogle(true)`) must be called directly from a user gesture such as a button press.
- Browser support follows the underlying APIs: passkeys in current Chrome, Edge, Safari and Firefox; the full
  FedCM-backed Google experience on Chromium (Chrome/Edge 108+), with Google's standard flow elsewhere.
- On the web, the `conditionalUI: true` passkey option shows passkeys in the browser's autofill UI.

### Try it in a browser

The repo includes a small web test page (Vite + `react-native-web`) that runs the real library source:

```sh
yarn install
yarn workspace react-native-rn-credential-manager-example web      # dev server, http://localhost:5173
yarn workspace react-native-rn-credential-manager-example build:web # static build in example/web/dist
```

Open `http://localhost:5173` (WebAuthn works on `localhost` over plain HTTP; any other host needs HTTPS and
`rpId` must match the page's domain). The page lets you run `init`, register a passkey, sign in with any passkey or
only the one just created (`allowCredentials`), save a password, and try Google Sign-In once you paste a Web client ID
with `http://localhost:5173` added as an authorized JavaScript origin. Results and errors (with their numeric codes)
are listed on the page. No server is needed; challenges are generated in the browser, so this checks the browser
flow, not server-side verification.

## Usage

```ts
import credentialManager, { isCredentialException } from 'react-native-rn-credential-manager';

const cm = credentialManager.instance;

if (cm.isSupported()) {
  await cm.init(
    true, // preferImmediatelyAvailableCredentials
    GOOGLE_WEB_CLIENT_ID // optional, Android Google Sign-In
  );
}
```

### Passkeys

Both platforms take the same WebAuthn JSON your server produces. `challenge` and `user.id` must be Base64URL.

```ts
// Register
const registrationJson = await cm.createPasskey({
  challenge: serverChallenge,
  rp: { id: 'yourdomain.com', name: 'Your App' },
  user: { id: base64UrlUserId, name: 'jane@example.com', displayName: 'Jane' },
  pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
});
// send registrationJson to your server

// Sign in
const credential = await cm.getCredentials(
  { challenge: serverChallenge, rpId: 'yourdomain.com', userVerification: 'required' },
  { passKeyEnabled: true, passwordBasedCredentialEnabled: false, googleCredentialsEnabled: false }
);
console.log(credential?.publicKeyCredential);
```

You can also pass the options as a JSON string, e.g. straight from your API response.

### Offer only a specific passkey (`allowCredentials`)

By default the OS lists every passkey registered for your `rpId`. If your backend knows which one belongs to the
account, restrict the picker:

```ts
await cm.getCredentials({
  challenge: serverChallenge,
  rpId: 'yourdomain.com',
  allowCredentials: [{ id: base64UrlCredentialId, type: 'public-key', transports: ['internal', 'hybrid'] }],
});
```

### Prepare credentials (Android 14+)

```ts
// early, e.g. when the login screen mounts
const prepared = await cm.prepareCredentials(options, fetchOptions);

// later, with the same arguments, e.g. on button press
const credential = await cm.getCredentials(options, fetchOptions);
```

`prepareCredentials` resolves `false` where it is unsupported; `getCredentials` then runs as normal.

### Passwords (Android)

```ts
await cm.savePasswordBasedCredential('jane@example.com', 'hunter2');

const credential = await cm.getCredentials(null, {
  passKeyEnabled: false,
  passwordBasedCredentialEnabled: true,
  googleCredentialsEnabled: false,
});
console.log(credential?.passwordBasedCredential); // { username, password }
```

On iOS use the system AutoFill: give your `TextInput`s `textContentType="username"` / `"password"` (and
`autoComplete`) and iOS offers to save and fill them.

### Google Sign-In (Android and web)

```ts
// isGmsAvailable() is always true on the web
if (await cm.isGmsAvailable()) {
  const google = await cm.signInWithGoogle(
    true, // true: "Sign in with Google" button flow, false: One Tap
    nonceFromYourBackend // optional but recommended: lets your server verify the token's nonce
  );
}
```

### Logout

```ts
await cm.logout(); // clears credential state on Android; no-op on iOS
```

## API

The Web column of the support table above applies to every method below; web behaves like Android except where
noted there.

| Method | Android | iOS | Description |
| --- | --- | --- | --- |
| `isSupported()` | ✅ | ✅ | `true` on Android, iOS and web |
| `init(prefer, googleClientId?)` | ✅ | ✅ | Must be called first |
| `isGmsAvailable()` | ✅ | `true` | Google Play Services present |
| `createPasskey(options)` | ✅ | ✅ | Returns the WebAuthn registration response (JSON string) |
| `getCredentials(passKeyOptions, fetchOptions?)` | ✅ | passkeys only | Returns a `CredentialModel` or `null` |
| `prepareCredentials(passKeyOptions, fetchOptions?)` | Android 14+ | `false` | Prefetch for a faster `getCredentials` |
| `savePasswordBasedCredential(user, pass)` | ✅ | `103` | |
| `signInWithGoogle(buttonFlow, nonce?)` | ✅ | `103` | |
| `logout()` | ✅ | no-op | |

## Error handling

Every call rejects with a `CredentialException` that has a numeric `code`, `message` and optional `details`. The
codes are identical on Android and iOS and match the Flutter plugin:

```ts
try {
  await cm.getCredentials(options);
} catch (e) {
  if (isCredentialException(e)) {
    if (e.code === 201) return; // user cancelled
    if (e.code === 202) return startSignUp(); // no credentials
    console.warn(e.code, e.message, e.details);
  }
}
```

| Code | Meaning |
| --- | --- |
| 101 | Initialization failure |
| 103 | Not implemented on this platform |
| 201 | Login cancelled |
| 202 | No credentials found |
| 204 | Login failed (iOS also uses this when the app is not associated with your domain) |
| 206 | No credential fetch option enabled |
| 207 | No Google account present (Android opens account settings) |
| 208 | `passKeyOptions` is required for passkeys |
| 209 | Google Play Services not available |
| 301 / 302 | Saving credentials cancelled / failed |
| 501 / 502 / 503 | Invalid Google token / invalid request / Google client not initialized |
| 601 / 602 / 603 | Passkey cancelled / creation failed / unavailable |
| 701 | Logout failed |

## Migrating from 0.1.x

- Failures are now `CredentialException` instances (still `Error` subclasses) with a numeric `code`.
- `CredentialType` enum values changed to match what `getCredentials` actually returns
  (`'PasswordCredentials'`, `'GoogleCredentials'`, `'PublicKeyCredentials'`).
- `getCredentials` results are real objects now; if you worked around the old string output, remove that code.
- `isSupported()` is `true` on iOS and web as well. Check the capability you need (passkeys vs passwords) per platform.
- Raise your app's `minSdkVersion` to 23. `androidx.credentials` is 1.3.0 by default (see Requirements to change it).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The repository's example app exercises each flow.

## License

MIT
