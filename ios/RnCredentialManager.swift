import AuthenticationServices
import Foundation
import React

/// React Native bridge for passkeys on iOS.
///
/// Supported: passkey creation and sign-in (iOS 16+). Password save/retrieve is handled by the
/// system's AutoFill and Google Sign-In has no Credential Manager equivalent, so those reject with
/// code 103 ("Not implemented"), mirroring the Flutter plugin.
@objc(RnCredentialManager)
class RnCredentialManager: NSObject {
    private var preferImmediatelyAvailableCredentials = false
    // Keeps every in-flight operation alive until its own promise settles. ASAuthorizationController
    // only holds its delegate weakly, so without this the callback is dropped on deallocation.
    private var inFlight: [AnyObject] = []

    @objc var methodQueue: DispatchQueue { DispatchQueue.main }

    @objc static func requiresMainQueueSetup() -> Bool { true }

    @objc(initialize:googleClientId:resolver:rejecter:)
    func initialize(
        _ preferImmediatelyAvailableCredentials: Bool,
        googleClientId: String?,
        resolver resolve: RCTPromiseResolveBlock,
        rejecter reject: RCTPromiseRejectBlock
    ) {
        self.preferImmediatelyAvailableCredentials = preferImmediatelyAvailableCredentials
        resolve("Initialization successful")
    }

    /// Google Play Services is an Android concept; resolves `true` so shared code can gate on it.
    @objc(isGmsAvailable:rejecter:)
    func isGmsAvailable(resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        resolve(true)
    }

    @objc(savePasswordBasedCredential:password:resolver:rejecter:)
    func savePasswordBasedCredential(
        _ username: String,
        password: String,
        resolver resolve: RCTPromiseResolveBlock,
        rejecter reject: RCTPromiseRejectBlock
    ) {
        Self.reject(reject, CredentialError.notImplemented("Saving password credentials"))
    }

    @objc(getCredentials:passKeyEnabled:passwordBasedCredentialEnabled:googleCredentialsEnabled:resolver:rejecter:)
    func getCredentials(
        _ passKeyOptions: String?,
        passKeyEnabled: Bool,
        passwordBasedCredentialEnabled: Bool,
        googleCredentialsEnabled: Bool,
        resolver resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        if !(passKeyEnabled || passwordBasedCredentialEnabled || googleCredentialsEnabled) {
            Self.reject(reject, CredentialError.noFetchOptionEnabled)
            return
        }
        guard passKeyEnabled else {
            Self.reject(reject, CredentialError.notImplemented("Fetching password or Google credentials"))
            return
        }
        guard #available(iOS 16.0, *) else {
            Self.reject(reject, CredentialError.passkeyUnsupported)
            return
        }
        guard let passKeyOptions = passKeyOptions else {
            Self.reject(reject, CredentialError.requestJsonRequired)
            return
        }

        do {
            let (request, conditionalUI) = try PasskeyRequests.assertionRequest(from: try Self.parse(passKeyOptions))
            start(
                request,
                conditionalUI: conditionalUI,
                registering: false,
                resolve: resolve,
                reject: reject
            ) { authorization in
                guard let assertion = authorization.credential
                        as? ASAuthorizationPlatformPublicKeyCredentialAssertion else {
                    throw CredentialError(
                        code: 204,
                        message: "Login failed",
                        details: "Unexpected authorization response"
                    )
                }
                return try Self.jsonString([
                    "type": "PublicKeyCredentials",
                    "publicKeyCredentials": PasskeyRequests.assertionJson(assertion)
                ])
            }
        } catch {
            Self.reject(reject, CredentialError.from(error, registering: false))
        }
    }

    /// No prefetching API exists on iOS; resolves `false` so callers can use one code path.
    @objc(prepareCredentials:passKeyEnabled:passwordBasedCredentialEnabled:googleCredentialsEnabled:resolver:rejecter:)
    func prepareCredentials(
        _ passKeyOptions: String?,
        passKeyEnabled: Bool,
        passwordBasedCredentialEnabled: Bool,
        googleCredentialsEnabled: Bool,
        resolver resolve: RCTPromiseResolveBlock,
        rejecter reject: RCTPromiseRejectBlock
    ) {
        resolve(false)
    }

    @objc(handleSignInWithGoogle:nonce:resolver:rejecter:)
    func handleSignInWithGoogle(
        _ useButtonFlow: Bool,
        nonce: String?,
        resolver resolve: RCTPromiseResolveBlock,
        rejecter reject: RCTPromiseRejectBlock
    ) {
        Self.reject(reject, CredentialError.notImplemented("Google Sign-In through Credential Manager"))
    }

    @objc(getPasskeyCredential:resolver:rejecter:)
    func getPasskeyCredential(
        _ passKeyOptions: String,
        resolver resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        guard #available(iOS 16.0, *) else {
            Self.reject(reject, CredentialError.passkeyUnsupported)
            return
        }
        do {
            let request = try PasskeyRequests.registrationRequest(from: try Self.parse(passKeyOptions))
            start(request, conditionalUI: false, registering: true, resolve: resolve, reject: reject) { authorization in
                guard let registration = authorization.credential
                        as? ASAuthorizationPlatformPublicKeyCredentialRegistration else {
                    throw CredentialError(
                        code: 602,
                        message: "Failed to create passkey credentials",
                        details: "Unexpected authorization response"
                    )
                }
                return try Self.jsonString(try PasskeyRequests.registrationJson(registration))
            }
        } catch {
            Self.reject(reject, CredentialError.from(error, registering: true))
        }
    }

    /// There is no session state to clear on iOS; resolves so cross-platform code can call it freely.
    @objc(logout:rejecter:)
    func logout(resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        resolve("Logout successful")
    }

    // MARK: Internals

    @available(iOS 16.0, *)
    private func start(
        _ request: ASAuthorizationRequest,
        conditionalUI: Bool,
        registering: Bool,
        resolve: @escaping RCTPromiseResolveBlock,
        reject: @escaping RCTPromiseRejectBlock,
        transform: @escaping (ASAuthorization) throws -> String
    ) {
        var operation: PasskeyOperation?
        operation = PasskeyOperation { [weak self] result in
            if let finished = operation {
                self?.inFlight.removeAll { $0 === finished }
            }
            operation = nil
            switch result {
            case .success(let authorization):
                do {
                    resolve(try transform(authorization))
                } catch {
                    Self.reject(reject, CredentialError.from(error, registering: registering))
                }
            case .failure(let error):
                Self.reject(reject, CredentialError.from(error, registering: registering))
            }
        }
        if let operation = operation {
            inFlight.append(operation)
            operation.run(
                request,
                conditionalUI: conditionalUI,
                preferImmediatelyAvailableCredentials: preferImmediatelyAvailableCredentials
            )
        }
    }

    private static func parse(_ json: String) throws -> [String: Any] {
        guard let data = json.data(using: .utf8),
              let object = try? JSONSerialization.jsonObject(with: data),
              let dictionary = object as? [String: Any] else {
            throw CredentialError.invalidRequest("Request is not a valid JSON object")
        }
        return dictionary
    }

    private static func jsonString(_ object: [String: Any]) throws -> String {
        let data = try JSONSerialization.data(withJSONObject: object)
        guard let string = String(data: data, encoding: .utf8) else {
            throw CredentialError.invalidRequest("Could not encode response as JSON")
        }
        return string
    }

    private static func reject(_ reject: RCTPromiseRejectBlock, _ error: CredentialError) {
        reject(String(error.code), error.message, NSError(
            domain: "RnCredentialManager",
            code: error.code,
            userInfo: [NSLocalizedDescriptionKey: error.details ?? error.message]
        ))
    }
}
