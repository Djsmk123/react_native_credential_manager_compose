package com.rncredentialmanager

import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential

/**
 * Data class representing password credentials.
 * @property username The username associated with the password.
 * @property password The password string.
 */
data class PasswordCredentials(
  val username: String,
  val password: String
)

/**
 * A response from the Credential Manager.
 * @property type The type of credential contained in the response.
 * @property passwordCredentials Set when [type] is [CredentialType.PasswordCredentials].
 * @property googleCredentials Set when [type] is [CredentialType.GoogleCredentials].
 * @property publicKeyCredentials Raw WebAuthn JSON, set when [type] is [CredentialType.PublicKeyCredentials].
 */
class CredentialManagerResponse(
  val type: CredentialType = CredentialType.PasswordCredentials,
  val passwordCredentials: PasswordCredentials? = null,
  val googleCredentials: GoogleIdTokenCredential? = null,
  val publicKeyCredentials: String? = null
)

/** The kinds of credential a [CredentialManagerResponse] can carry. */
enum class CredentialType {
  PasswordCredentials,
  GoogleCredentials,
  PublicKeyCredentials
}

/** Which credential types a `getCredentials` request should ask for. */
data class FetchOptions(
  val passKeyOption: Boolean = true,
  val googleCredential: Boolean = true,
  val passwordCredential: Boolean = true
)
