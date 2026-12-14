package com.rncredentialmanager

import android.content.Context
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.gson.Gson
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * React Native bridge for the Jetpack Credential Manager.
 *
 * Every method resolves its [Promise] exactly once. Failures are rejected with the numeric
 * [CredentialManagerExceptions.code] (as a string) as the error code, matching the codes used by
 * the Flutter `credential_manager` plugin.
 */
class RnCredentialManagerModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private val utils = CredentialManagerUtils()
  private val mainScope = CoroutineScope(Dispatchers.Main)
  private val context: Context = reactApplicationContext
  private val gson = Gson()

  override fun getName(): String = NAME

  /**
   * Initializes the credential manager.
   *
   * @param preferImmediatelyAvailableCredentials Whether to prefer immediately available credentials.
   * @param googleClientId The Google **web** client ID, required for Google Sign-In (optional).
   */
  @ReactMethod
  fun initialize(
    preferImmediatelyAvailableCredentials: Boolean,
    googleClientId: String?,
    promise: Promise
  ) {
    try {
      val (exception, message) = utils.initialize(preferImmediatelyAvailableCredentials, googleClientId, context)
      exception?.let { promise.rejectWith(it) } ?: promise.resolve(message)
    } catch (e: Exception) {
      promise.reject("INIT_ERROR", "Failed to initialize: ${e.message}", e)
    }
  }

  /** Alias of [initialize], kept for apps that call the native module directly. */
  @ReactMethod
  fun init(
    preferImmediatelyAvailableCredentials: Boolean,
    googleClientId: String?,
    promise: Promise
  ) = initialize(preferImmediatelyAvailableCredentials, googleClientId, promise)

  /** Whether Google Play Services was available when [initialize] ran. */
  @ReactMethod
  fun isGmsAvailable(promise: Promise) {
    promise.resolve(utils.getIsGmsAvailable())
  }

  /** Saves a username/password pair. */
  @ReactMethod
  fun savePasswordBasedCredential(username: String, password: String, promise: Promise) {
    launchWithActivity(promise, "SAVE_CREDENTIAL_ERROR") { activity ->
      val (exception, message) = utils.savePasswordCredentials(username, password, activity)
      exception?.let { promise.rejectWith(it) } ?: promise.resolve(message)
    }
  }

  /**
   * Retrieves credentials.
   *
   * @param passKeyOptions WebAuthn request JSON (`challenge`, `rpId`, optional `allowCredentials`, ...).
   */
  @ReactMethod
  fun getCredentials(
    passKeyOptions: String?,
    passKeyEnabled: Boolean,
    passwordBasedCredentialEnabled: Boolean,
    googleCredentialsEnabled: Boolean,
    promise: Promise
  ) {
    launchWithActivity(promise, "GET_CREDENTIALS_ERROR") { activity ->
      val (exception, credentials) = utils.getPasswordCredentials(
        activity,
        passKeyOptions,
        FetchOptions(
          passKeyOption = passKeyEnabled,
          googleCredential = googleCredentialsEnabled,
          passwordCredential = passwordBasedCredentialEnabled
        )
      )
      if (exception != null) {
        promise.rejectWith(exception)
      } else {
        promise.resolve(credentials?.let { credentialResponseJson(it) })
      }
    }
  }

  /**
   * Prefetches a credential request (Android 14+) so the next matching [getCredentials] is faster.
   * Resolves `false` on unsupported OS versions.
   */
  @ReactMethod
  fun prepareCredentials(
    passKeyOptions: String?,
    passKeyEnabled: Boolean,
    passwordBasedCredentialEnabled: Boolean,
    googleCredentialsEnabled: Boolean,
    promise: Promise
  ) {
    mainScope.launch {
      try {
        val (exception, prepared) = utils.prepareCredentials(
          passKeyOptions,
          FetchOptions(
            passKeyOption = passKeyEnabled,
            googleCredential = googleCredentialsEnabled,
            passwordCredential = passwordBasedCredentialEnabled
          )
        )
        exception?.let { promise.rejectWith(it) } ?: promise.resolve(prepared)
      } catch (e: Exception) {
        promise.reject("PREPARE_CREDENTIALS_ERROR", "Failed to prepare credentials: ${e.message}", e)
      }
    }
  }

  /**
   * Google Sign-In.
   *
   * @param useButtonFlow `true` for the "Sign in with Google" button flow, `false` for One Tap.
   * @param nonce Optional caller-supplied nonce for replay protection; a random one is used if null.
   */
  @ReactMethod
  fun handleSignInWithGoogle(useButtonFlow: Boolean, nonce: String?, promise: Promise) {
    launchWithActivity(promise, "SIGN_IN_WITH_GOOGLE_ERROR") { activity ->
      val (exception, credential) = utils.saveGoogleCredentials(
        useButtonFlow = useButtonFlow,
        nonce = nonce,
        context = activity
      )
      exception?.let { promise.rejectWith(it) } ?: promise.resolve(gson.toJson(googleResponse(credential)))
    }
  }

  /** Creates a passkey from a WebAuthn registration request JSON. */
  @ReactMethod
  fun getPasskeyCredential(passKeyOptions: String, promise: Promise) {
    launchWithActivity(promise, "CREATE_PASSKEY_ERROR") { activity ->
      val (exception, credentials) = utils.savePasskeyCredentials(context = activity, requestJson = passKeyOptions)
      exception?.let { promise.rejectWith(it) } ?: promise.resolve(credentials)
    }
  }

  /** Clears the credential state held by the provider. */
  @ReactMethod
  fun logout(promise: Promise) {
    mainScope.launch {
      try {
        val (exception, message) = utils.logout()
        exception?.let { promise.rejectWith(it) } ?: promise.resolve(message)
      } catch (e: Exception) {
        promise.reject("LOGOUT_ERROR", "Failed to logout: ${e.message}", e)
      }
    }
  }

  /** Runs [block] on the main thread with the current Activity, rejecting the promise on any failure. */
  private fun launchWithActivity(
    promise: Promise,
    fallbackCode: String,
    block: suspend (android.app.Activity) -> Unit
  ) {
    mainScope.launch {
      try {
        val activity = currentActivity ?: throw IllegalStateException("Current activity is null")
        block(activity)
      } catch (e: Exception) {
        promise.reject(fallbackCode, "$fallbackCode: ${e.message}", e)
      }
    }
  }

  private fun Promise.rejectWith(exception: CredentialManagerExceptions) {
    reject(exception.code.toString(), exception.message, Exception(exception.details))
  }

  private fun googleResponse(credential: GoogleIdTokenCredential?): Map<String, String?> = mapOf(
    "email" to credential?.id,
    "idToken" to credential?.idToken,
    "displayName" to credential?.displayName,
    "familyName" to credential?.familyName,
    "givenName" to credential?.givenName,
    "profilePictureUri" to credential?.profilePictureUri?.toString(),
    "phoneNumber" to credential?.phoneNumber,
    "type" to credential?.type
  )

  /** Builds `{type, passwordCredentials?, googleCredentials?, publicKeyCredentials?}` as real nested JSON. */
  private fun credentialResponseJson(response: CredentialManagerResponse): String {
    val json = JsonObject()
    json.addProperty("type", response.type.toString())
    response.passwordCredentials?.let { json.add("passwordCredentials", gson.toJsonTree(it)) }
    response.googleCredentials?.let { json.add("googleCredentials", gson.toJsonTree(googleResponse(it))) }
    response.publicKeyCredentials?.let { json.add("publicKeyCredentials", JsonParser.parseString(it)) }
    return gson.toJson(json)
  }

  companion object {
    const val NAME = "RnCredentialManager"
  }
}
