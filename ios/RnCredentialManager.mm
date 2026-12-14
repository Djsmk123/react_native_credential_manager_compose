#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(RnCredentialManager, NSObject)

// Named `initialize` (not `init`): `init`-prefixed selectors are reserved by ARC.
RCT_EXTERN_METHOD(initialize:(BOOL)preferImmediatelyAvailableCredentials
                  googleClientId:(NSString *)googleClientId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(isGmsAvailable:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(savePasswordBasedCredential:(NSString *)username
                  password:(NSString *)password
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(getCredentials:(NSString *)passKeyOptions
                  passKeyEnabled:(BOOL)passKeyEnabled
                  passwordBasedCredentialEnabled:(BOOL)passwordBasedCredentialEnabled
                  googleCredentialsEnabled:(BOOL)googleCredentialsEnabled
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(prepareCredentials:(NSString *)passKeyOptions
                  passKeyEnabled:(BOOL)passKeyEnabled
                  passwordBasedCredentialEnabled:(BOOL)passwordBasedCredentialEnabled
                  googleCredentialsEnabled:(BOOL)googleCredentialsEnabled
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(handleSignInWithGoogle:(BOOL)useButtonFlow
                  nonce:(NSString *)nonce
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(getPasskeyCredential:(NSString *)passKeyOptions
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(logout:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

+ (BOOL)requiresMainQueueSetup
{
  return YES;
}

@end
