import instance from './services/credential_manager';
import {
  CredentialModel,
  PasswordBasedCredentialModel,
  GoogleIdTokenCredential,
  PublicKeyCredential,
  CredentialType,
  type AllowCredential,
  type FetchOptions,
  type PasskeyCreationOptions,
  type PasskeyLoginOptions,
} from './models/credentials';
import { CredentialException, isCredentialException } from './models/errors';

const credentialManager = {
  CredentialModel,
  PasswordBasedCredentialModel,
  GoogleIdTokenCredential,
  PublicKeyCredential,
  CredentialType,
  CredentialException,
  isCredentialException,
  instance,
};

export {
  CredentialException,
  isCredentialException,
  type AllowCredential,
  type FetchOptions,
  type PasskeyCreationOptions,
  type PasskeyLoginOptions,
};
export default credentialManager;
