import AuthenticationServices
import Foundation

/// An error that maps onto the numeric codes the Android implementation and the Flutter
/// `credential_manager` plugin use, so JavaScript can handle both platforms the same way.
struct CredentialError: Error {
    let code: Int
    let message: String
    let details: String?

    // 103 Not implemented, 206 no fetch option, 208 requestJson missing, 502 invalid request,
    // 603 passkey unavailable.
    static func notImplemented(_ what: String) -> CredentialError {
        CredentialError(code: 103, message: "Not implemented", details: "\(what) is not supported on iOS")
    }

    static let noFetchOptionEnabled = CredentialError(
        code: 206,
        message: "Credential fetch options are not enabled",
        details: "Enable at least one credential fetch option (passkey, Google, or password)."
    )

    static let requestJsonRequired = CredentialError(
        code: 208,
        message: "RequestJson is required",
        details: "Provide requestJson for passkey."
    )

    static func invalidRequest(_ details: String) -> CredentialError {
        CredentialError(code: 502, message: "Invalid request", details: details)
    }

    static let passkeyUnsupported = CredentialError(
        code: 603,
        message: "Passkey is not supported on this device",
        details: "Passkeys require iOS 16 or newer"
    )

    /// Maps an `ASAuthorizationController` failure.
    /// - Parameter registering: `true` for passkey creation (601/602/603), `false` for sign-in (201/202/204).
    static func from(_ error: Error, registering: Bool) -> CredentialError {
        if let credentialError = error as? CredentialError {
            return credentialError
        }
        let description = error.localizedDescription
        guard let authError = error as? ASAuthorizationError else {
            return CredentialError(
                code: registering ? 603 : 204,
                message: registering ? "Failed to fetch passkey" : "Login failed",
                details: description
            )
        }
        switch authError.code {
        case .canceled:
            if !registering && description.contains("No credentials available for login") {
                return CredentialError(code: 202, message: "No credentials found", details: description)
            }
            return registering
                ? CredentialError(code: 601, message: "Save credentials operation was cancelled", details: description)
                : CredentialError(code: 201, message: "Login cancelled", details: description)
        default:
            if description.contains("is not associated with domain") {
                return CredentialError(
                    code: registering ? 602 : 204,
                    message: "Domain is not associated with this app",
                    details: "Check your Associated Domains and apple-app-site-association file. \(description)"
                )
            }
            return registering
                ? CredentialError(code: 602, message: "Failed to create passkey credentials", details: description)
                : CredentialError(code: 204, message: "Login failed", details: description)
        }
    }
}
