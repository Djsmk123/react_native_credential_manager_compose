import AuthenticationServices
import Foundation

/// Builds `ASAuthorization` requests from the WebAuthn JSON the app passes to JavaScript
/// (the same `requestJson` the Android implementation consumes), and turns results back into
/// WebAuthn JSON.
@available(iOS 16.0, *)
enum PasskeyRequests {
    // MARK: Registration

    static func registrationRequest(
        from json: [String: Any]
    ) throws -> ASAuthorizationPlatformPublicKeyCredentialRegistrationRequest {
        guard let challengeString = json["challenge"] as? String,
              let rp = json["rp"] as? [String: Any],
              let rpId = rp["id"] as? String,
              let user = json["user"] as? [String: Any],
              let userId = user["id"] as? String,
              let userName = user["name"] as? String else {
            throw CredentialError.invalidRequest("Registration JSON needs challenge, rp.id, user.id and user.name")
        }
        guard let challenge = Data.fromBase64URL(challengeString) else {
            throw CredentialError.invalidRequest("challenge must be Base64URL encoded")
        }
        // WebAuthn JSON encodes user.id as Base64URL; fall back to the raw UTF-8 bytes for plain strings.
        let userIdData = Data.fromBase64URL(userId) ?? Data(userId.utf8)

        let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: rpId)
        let request = provider.createCredentialRegistrationRequest(
            challenge: challenge,
            name: userName,
            userID: userIdData
        )
        if let displayName = user["displayName"] as? String {
            request.displayName = displayName
        }
        if #available(iOS 17.4, *) {
            request.excludedCredentials = descriptors(from: json["excludeCredentials"])
        }
        return request
    }

    static func registrationJson(
        _ credential: ASAuthorizationPlatformPublicKeyCredentialRegistration
    ) throws -> [String: Any] {
        guard let attestation = credential.rawAttestationObject else {
            throw CredentialError(
                code: 602,
                message: "Failed to create passkey credentials",
                details: "Missing attestation object in registration response"
            )
        }
        let id = credential.credentialID.toBase64URL()
        return [
            "id": id,
            "rawId": id,
            "type": "public-key",
            "authenticatorAttachment": "platform",
            "response": [
                "clientDataJSON": credential.rawClientDataJSON.toBase64URL(),
                "attestationObject": attestation.toBase64URL()
            ],
            "clientExtensionResults": [String: Any]()
        ]
    }

    // MARK: Assertion

    static func assertionRequest(
        from json: [String: Any]
    ) throws -> (request: ASAuthorizationPlatformPublicKeyCredentialAssertionRequest, conditionalUI: Bool) {
        guard let challengeString = json["challenge"] as? String,
              let rpId = json["rpId"] as? String else {
            throw CredentialError.invalidRequest("Passkey options need challenge and rpId")
        }
        guard let challenge = Data.fromBase64URL(challengeString) else {
            throw CredentialError.invalidRequest("challenge must be Base64URL encoded")
        }

        let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: rpId)
        let request = provider.createCredentialAssertionRequest(challenge: challenge)

        // Restrict the picker to the credentials the relying party allows. An empty list keeps the
        // WebAuthn default of offering every credential registered for the rpId.
        let allowed = descriptors(from: json["allowCredentials"])
        if !allowed.isEmpty {
            request.allowedCredentials = allowed
        }
        if let verification = json["userVerification"] as? String, !verification.isEmpty {
            request.userVerificationPreference = ASAuthorizationPublicKeyCredentialUserVerificationPreference(
                rawValue: verification
            )
        }
        return (request, json["conditionalUI"] as? Bool ?? false)
    }

    static func assertionJson(_ credential: ASAuthorizationPlatformPublicKeyCredentialAssertion) -> [String: Any] {
        let id = credential.credentialID.toBase64URL()
        return [
            "id": id,
            "rawId": id,
            "type": "public-key",
            "authenticatorAttachment": "platform",
            "response": [
                "clientDataJSON": credential.rawClientDataJSON.toBase64URL(),
                "authenticatorData": credential.rawAuthenticatorData.toBase64URL(),
                "signature": credential.signature.toBase64URL(),
                "userHandle": credential.userID.toBase64URL()
            ],
            "clientExtensionResults": [String: Any]()
        ]
    }

    // MARK: Helpers

    /// Turns a WebAuthn descriptor list (`[{id, type, transports}]`) into platform descriptors,
    /// skipping entries whose `id` is missing or not valid Base64URL.
    private static func descriptors(from value: Any?) -> [ASAuthorizationPlatformPublicKeyCredentialDescriptor] {
        guard let list = value as? [[String: Any]] else { return [] }
        return list.compactMap { entry in
            guard let id = entry["id"] as? String, let data = Data.fromBase64URL(id) else { return nil }
            return ASAuthorizationPlatformPublicKeyCredentialDescriptor(credentialID: data)
        }
    }
}
