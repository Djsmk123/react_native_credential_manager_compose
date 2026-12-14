# Changelog

## 0.2.0

Brings the package in line with the Flutter `credential_manager` 5.1 plugin and adds iOS.

### New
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
- `androidx.credentials` 1.2.2 → 1.6.0, Kotlin 1.9, Java/JVM 17, `compileSdk` 36, minimum Android API 23.
- `getCredentials` now returns real nested objects for `passwordCredentials`, `googleCredentials` and
  `publicKeyCredentials` (previously these were Kotlin `toString()` output and could not be parsed).
- `CredentialType` enum values now match the strings the native layer returns (`'PasswordCredentials'`, ...).
  Previously they were lowercase-first and never matched.
- The unified `getCredentials` Google option no longer uses a time-based nonce.
- `isSupported()` returns `true` on Android and iOS.

### Fixed
- Native methods are now public so the React Native bridge can always find them.
- Package metadata (repository, issues, homepage, podspec source) pointed at a non-existent repository.

### Notes
- iOS and Android code in this release was ported from the Flutter plugin but has **not** been compiled or run on a
  device from the environment it was written in. Please run the example app on both platforms before publishing.

## 0.1.0
- Initial release (Android only).
