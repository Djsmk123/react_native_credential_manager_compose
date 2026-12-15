/* eslint-disable react-native/no-inline-styles -- this page renders DOM elements, not React Native views */
import { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import credentialManager, {
  isCredentialException,
} from 'react-native-rn-credential-manager';

const cm = credentialManager.instance;

const toBase64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/[=]+$/, '');

// A real server would issue and verify these; random values are enough to exercise the browser flow.
const randomChallenge = (): string =>
  toBase64Url(crypto.getRandomValues(new Uint8Array(32)));

type LogEntry = { title: string; ok: boolean; body: string };

function App() {
  const [rpId, setRpId] = useState(window.location.hostname);
  const [username, setUsername] = useState('test@example.com');
  const [googleClientId, setGoogleClientId] = useState('');
  const [password, setPassword] = useState('hunter2hunter2');
  const [credentialId, setCredentialId] = useState('');
  const [log, setLog] = useState<LogEntry[]>([]);

  const supported = useMemo(() => cm.isSupported(), []);

  async function run(title: string, action: () => Promise<unknown>) {
    try {
      const result = await action();
      setLog((l) => [
        {
          title,
          ok: true,
          body:
            typeof result === 'string'
              ? result
              : JSON.stringify(result, null, 2),
        },
        ...l,
      ]);
      return result;
    } catch (error) {
      const body = isCredentialException(error)
        ? `code ${error.code}: ${error.message}${error.details ? `\n${error.details}` : ''}`
        : String(error);
      setLog((l) => [{ title, ok: false, body }, ...l]);
      return undefined;
    }
  }

  const init = () =>
    run('init', () => cm.init(false, googleClientId || undefined));

  const register = () =>
    run('createPasskey', async () => {
      const json = await cm.createPasskey({
        challenge: randomChallenge(),
        rp: { id: rpId, name: 'RN Credential Manager web test' },
        user: {
          id: toBase64Url(crypto.getRandomValues(new Uint8Array(16))),
          name: username,
          displayName: username,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          residentKey: 'required',
          userVerification: 'preferred',
        },
        attestation: 'none',
        timeout: 60000,
      });
      setCredentialId(JSON.parse(json).id);
      return json;
    });

  const signIn = (restrict: boolean) =>
    run(restrict ? 'getCredentials (allowCredentials)' : 'getCredentials', () =>
      cm.getCredentials(
        {
          challenge: randomChallenge(),
          rpId,
          userVerification: 'preferred',
          ...(restrict && credentialId
            ? {
                allowCredentials: [{ id: credentialId, type: 'public-key' }],
              }
            : {}),
        },
        {
          passKeyEnabled: true,
          passwordBasedCredentialEnabled: false,
          googleCredentialsEnabled: false,
        }
      )
    );

  const google = () => run('signInWithGoogle', () => cm.signInWithGoogle(true));

  const savePassword = () =>
    run('savePasswordBasedCredential', async () => {
      await cm.savePasswordBasedCredential(username, password);
      return 'saved';
    });

  return (
    <main
      style={{
        fontFamily: 'system-ui',
        maxWidth: 760,
        margin: '2rem auto',
        padding: '0 1rem',
      }}
    >
      <h1>RN Credential Manager: web test</h1>
      <p>
        <b>isSupported():</b> {String(supported)} · <b>origin:</b>{' '}
        {window.location.origin} · <b>secure context:</b>{' '}
        {String(window.isSecureContext)}
      </p>

      <fieldset style={{ marginBottom: 16 }}>
        <legend>Settings</legend>
        <label>
          rpId{' '}
          <input
            value={rpId}
            onChange={(e) => setRpId(e.target.value)}
            style={{ width: 260 }}
          />
        </label>{' '}
        <label>
          username{' '}
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <br />
        <label>
          Google web client ID (optional){' '}
          <input
            value={googleClientId}
            onChange={(e) => setGoogleClientId(e.target.value)}
            style={{ width: 360 }}
          />
        </label>
        <br />
        <label>
          password (save test){' '}
          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <p style={{ margin: '8px 0 0' }}>
          last credential id:{' '}
          <code>{credentialId || '(register a passkey first)'}</code>
        </p>
      </fieldset>

      <div
        style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}
      >
        <button id="init" onClick={init}>
          1. init
        </button>
        <button id="register" onClick={register}>
          2. Register passkey
        </button>
        <button id="signin" onClick={() => signIn(false)}>
          3. Sign in (any passkey)
        </button>
        <button id="signin-allow" onClick={() => signIn(true)}>
          4. Sign in (allowCredentials)
        </button>
        <button id="google" onClick={google}>
          Google Sign-In
        </button>
        <button id="password" onClick={savePassword}>
          Save password
        </button>
        <button
          id="prepare"
          onClick={() =>
            run('prepareCredentials', () => cm.prepareCredentials(null))
          }
        >
          prepareCredentials
        </button>
        <button onClick={() => setLog([])}>Clear log</button>
      </div>

      <section id="log">
        {log.map((entry, i) => (
          <div
            key={i}
            style={{
              marginBottom: 12,
              borderLeft: `4px solid ${entry.ok ? '#2e7d32' : '#c62828'}`,
              paddingLeft: 12,
            }}
          >
            <b>
              {entry.ok ? 'OK' : 'ERROR'} · {entry.title}
            </b>
            <pre
              style={{
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
                margin: '4px 0 0',
              }}
            >
              {entry.body}
            </pre>
          </div>
        ))}
      </section>
    </main>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(<App />);
