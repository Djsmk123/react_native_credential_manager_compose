// Picked up instead of channel.tsx by bundlers that resolve the `.web` platform extension
// (react-native-web with Metro, webpack or Vite).
import WebCredentialManager from '../web/credential_manager.web';

// Same loose typing as channel.tsx: the surface mirrors the Kotlin/Swift native module.

const RnCredentialManager: any = WebCredentialManager;

export default RnCredentialManager;
