# Changelog

## 0.2.0

Brings the package in line with the Flutter `credential_manager` 5.1 plugin and adds iOS.

### New
- **Web support (`react-native-web`):** passkeys (WebAuthn, including `allowCredentials` and conditional UI),
  Google Sign-In (Google Identity Services, backed by FedCM where available) and password saving. Ported from the
  Flutter `credential_manager_web` package as TypeScript, selected automatically through a `.web` platform module, so
  there is no script tag to add and no new dependency.
- **iOS support (iOS 16+):** passkey creation and sign-in through `ASAuthorizationController`. Password save/retrieve
  and Google Sign-In reject with code `103` on iOS (use the system AutoFill for passwords).
- **`allowCredentials`:** restrict which passkey the OS offers (`PasskeyLoginOptions.allowCredentials`).
- **`prepareCredentials`:** prefetch a credential request on Android 14+ so the next `getCredentials` is faster
  (resolves `false` elsewhere).
- **`signInWithGoogle(buttonFlow, nonce?)`:** optional `nonce` for replay protection.
- **`isGmsAvailable()`** and error code `209` when Google Play Services is missing; code `207` when no Google account
  is present (Android opens the "Add account" settings).
- **`CredentialException`** (with numeric `code`) is now thrown by every call, with the same codes as the Flutter
  plugin on both platforms. `isCredentialException` is exported as a type guard.
- `passKeyOptions` and `createPasskey` accept either a JSON string (as before) or a typed options object.

### Changed
- `androidx.credentials` 1.2.2 → 1.3.0 (adds `prepareGetCredential`), overridable with `ext.credentialsVersion` (for
  example `1.6.0`, which needs `compileSdk` 35+, AGP 8.6+ and Kotlin 2.0+). Java/JVM 17, minimum Android API 23.
- `getCredentials` now returns real nested objects for `passwordCredentials`, `googleCredentials` and
  `publicKeyCredentials` (previously these were Kotlin `toString()` output and could not be parsed).
- `CredentialType` enum values now match the strings the native layer returns (`'PasswordCredentials'`, ...).
  Previously they were lowercase-first and never matched.
- The unified `getCredentials` Google option no longer uses a time-based nonce.
- `isSupported()` returns `true` on Android, iOS and web.

### Fixed
- The native module's initializer is now exported as `initialize` on every platform (the JavaScript `init()` is
  unchanged). `init` is kept as an alias on Android and web; iOS cannot export it because ARC reserves `init`-prefixed
  selectors.
- Native methods are now public so the React Native bridge can always find them.
- Package metadata (repository, issues, homepage, podspec source) pointed at a non-existent repository.

### Notes
- On the web, `getCredentials` returns passkeys and Google only (as in the Flutter web plugin); password-only requests
  reject with code `103`.
- The iOS, Android and web code in this release was ported from the Flutter plugins. The web logic is covered by unit
  tests with mocked browser APIs; none of it has been run in a real browser, on a device or in a native build from the
  environment it was written in. Please run the example app on each platform before publishing.

## 0.1.0
- Initial release (Android only).
