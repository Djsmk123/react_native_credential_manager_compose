import AuthenticationServices
import UIKit

/// One in-flight passkey registration or assertion.
///
/// `ASAuthorizationController` holds its delegate and presentation provider weakly, so the module
/// must keep each operation alive until `completion` fires (see `RnCredentialManager.inFlight`);
/// otherwise the callback is silently dropped and the JavaScript promise never settles.
@available(iOS 16.0, *)
final class PasskeyOperation: NSObject, ASAuthorizationControllerDelegate,
                              ASAuthorizationControllerPresentationContextProviding {
    private let completion: (Result<ASAuthorization, Error>) -> Void
    private var controller: ASAuthorizationController?

    init(completion: @escaping (Result<ASAuthorization, Error>) -> Void) {
        self.completion = completion
    }

    /// Starts the request. `conditionalUI` shows passkeys in the keyboard's AutoFill bar instead of a sheet.
    func run(
        _ request: ASAuthorizationRequest,
        conditionalUI: Bool = false,
        preferImmediatelyAvailableCredentials: Bool = false
    ) {
        let controller = ASAuthorizationController(authorizationRequests: [request])
        controller.delegate = self
        controller.presentationContextProvider = self
        self.controller = controller

        if conditionalUI {
            controller.performAutoFillAssistedRequests()
        } else if preferImmediatelyAvailableCredentials {
            controller.performRequests(options: .preferImmediatelyAvailableCredentials)
        } else {
            controller.performRequests()
        }
    }

    func authorizationController(
        controller: ASAuthorizationController,
        didCompleteWithAuthorization authorization: ASAuthorization
    ) {
        completion(.success(authorization))
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        completion(.failure(error))
    }

    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        for scene in scenes {
            if let window = scene.windows.first(where: { $0.isKeyWindow }) {
                return window
            }
        }
        return scenes.first?.windows.first ?? ASPresentationAnchor()
    }
}
