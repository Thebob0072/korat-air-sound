import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import {
  bootstrapAdmin,
  emergencyRestore,
  getAuthStatus,
  login,
  logout as logoutCommand,
  recoverAdminPassword,
  type AuthStatus,
  type AuthUser,
} from '@/lib/security';

interface DesktopAuthContextValue {
  isDesktop: boolean;
  user: AuthUser | null;
  permissions: string[];
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const EMPTY_CONTEXT: DesktopAuthContextValue = {
  isDesktop: false,
  user: null,
  permissions: [],
  logout: async () => {},
  refresh: async () => {},
};

const DesktopAuthContext = createContext<DesktopAuthContextValue>(EMPTY_CONTEXT);

type Screen = 'login' | 'recovery' | 'recovery-key';
type RecoveryKeyPurpose = 'bootstrap' | 'password-reset';

const isTauriRuntime =
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

function messageFrom(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-[#F3F1ED] px-5 py-10 text-[#252421]">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-[500px] flex-col justify-center">
        <div className="mb-7 border-b border-[#D8D5CF] pb-5">
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A2925]">
            KORAT AIR &amp; SOUND
          </p>
          <h1 className="mt-2 text-[25px] font-semibold tracking-tight">
            Precision Workshop Management
          </h1>
          <p className="mt-1 text-sm text-[#706D67]">Local Windows application</p>
        </div>
        {children}
      </div>
    </main>
  );
}

function FormField({
  label,
  type = 'text',
  value,
  onChange,
  autoComplete,
  required = true,
}: {
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  required?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-[#383631]">{label}</span>
      <input
        className="h-11 w-full rounded-md border border-[#CAC6BE] bg-white px-3 text-sm text-[#252421] outline-none transition focus:border-[#8A2925] focus:ring-2 focus:ring-[#8A2925]/10"
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        required={required}
      />
    </label>
  );
}

function PrimaryButton({
  children,
  disabled,
  type = 'submit',
  onClick,
}: {
  children: ReactNode;
  disabled?: boolean;
  type?: 'button' | 'submit';
  onClick?: () => void;
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-11 w-full items-center justify-center rounded-md bg-[#8A2925] px-4 text-sm font-semibold text-white transition hover:bg-[#74221F] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  );
}

function SecondaryButton({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-sm font-medium text-[#5E5A54] underline decoration-[#B9B5AD] underline-offset-4 hover:text-[#8A2925]"
    >
      {children}
    </button>
  );
}

function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md border border-[#D8AAA5] bg-[#FAECEA] px-3 py-2 text-sm text-[#762722]">
      {children}
    </p>
  );
}

function EmergencyRestoreScreen({
  status,
  refresh,
}: {
  status: AuthStatus;
  refresh: () => Promise<void>;
}) {
  const [backupPath, setBackupPath] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');

  const chooseBackup = async () => {
    setError('');
    try {
      const selected = await open({ directory: true, multiple: false });
      if (typeof selected === 'string') setBackupPath(selected);
    } catch (reason) {
      setError(messageFrom(reason));
    }
  };

  const restore = async () => {
    if (!backupPath || !confirmed) return;
    setBusy(true);
    setError('');
    setResult('');
    try {
      const restored = await emergencyRestore(backupPath);
      setResult(`Restore verified. Operation ${restored.operationId}; login is required.`);
      await refresh();
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <section className="space-y-5 rounded-lg border border-[#D8D5CF] bg-[#FAFAF8] p-6 shadow-sm">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[#8A2925]">DATABASE RECOVERY</p>
          <h2 className="mt-2 text-xl font-semibold">Controlled Offline Emergency Restore</h2>
          <p className="mt-2 text-sm leading-6 text-[#625F59]">
            Database state: <strong>{status.databaseState}</strong>. This recovery requires Windows
            Local Administrator access and a complete, verified backup package.
          </p>
        </div>
        {status.databaseError && <ErrorMessage>{status.databaseError}</ErrorMessage>}
        <div className="space-y-2 rounded-md border border-[#E1DED8] bg-white p-3 text-sm leading-5 text-[#625F59]">
          <p>The restore validates the manifest, SHA-256 checksums, schema, SQLite integrity, foreign keys, and attachments.</p>
          <p>It restores account and authentication data exactly as stored in the backup; it cannot create an Admin, reset a password, or change roles.</p>
          <p>A safety snapshot and audit sidecar are created when possible. A successful restore requires a fresh login.</p>
        </div>
        <div className="space-y-3">
          <PrimaryButton type="button" onClick={chooseBackup}>
            Choose backup package folder
          </PrimaryButton>
          {backupPath && (
            <p className="break-all rounded bg-[#F3F1ED] p-2 text-xs text-[#57544F]">{backupPath}</p>
          )}
          <label className="flex items-start gap-2 text-sm text-[#4E4B46]">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-1 accent-[#8A2925]"
            />
            <span>I understand this restores the exact backup snapshot and does not reset or create accounts.</span>
          </label>
          <PrimaryButton disabled={!backupPath || !confirmed || busy} onClick={restore}>
            {busy ? 'Validating and restoring…' : 'Restore verified backup'}
          </PrimaryButton>
        </div>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {result && <p role="status" className="text-sm text-[#37634B]">{result}</p>}
      </section>
    </AuthShell>
  );
}

function RecoveryKeyScreen({
  recoveryKey,
  purpose,
  onAcknowledge,
}: {
  recoveryKey: string;
  purpose: RecoveryKeyPurpose;
  onAcknowledge: () => void;
}) {
  const [confirmation, setConfirmation] = useState('');
  return (
    <AuthShell>
      <section className="space-y-5 rounded-lg border border-[#D8D5CF] bg-[#FAFAF8] p-6 shadow-sm">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[#8A2925]">OFFLINE RECOVERY</p>
          <h2 className="mt-2 text-xl font-semibold">Save this Recovery Key now</h2>
          <p className="mt-2 text-sm leading-6 text-[#625F59]">
            This key is shown once. Store it in a password manager or offline media separate from this PC.
            It is not written to a file or log.
          </p>
        </div>
        <div className="select-all break-all rounded-md border border-[#D8D5CF] bg-white px-4 py-4 font-mono text-sm leading-6 text-[#252421]">
          {recoveryKey}
        </div>
        <p className="text-sm text-[#625F59]">
          {purpose === 'bootstrap'
            ? 'The key can reset an Admin password only while the database remains healthy.'
            : 'The previous key has been revoked. This new key replaces it.'}
        </p>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-[#383631]">Re-enter the key to confirm it was saved</span>
          <input
            type="password"
            autoComplete="off"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            className="h-11 w-full rounded-md border border-[#CAC6BE] bg-white px-3 font-mono text-sm text-[#252421] outline-none focus:border-[#8A2925] focus:ring-2 focus:ring-[#8A2925]/10"
          />
        </label>
        <PrimaryButton disabled={confirmation !== recoveryKey} onClick={onAcknowledge}>
          Continue
        </PrimaryButton>
      </section>
    </AuthShell>
  );
}

function BootstrapScreen({
  onComplete,
}: {
  onComplete: (recoveryKey: string) => void;
}) {
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const response = await bootstrapAdmin({ username, fullName, password });
      if (!response.recoveryKey) throw new Error('Recovery key was not returned by the Rust backend.');
      onComplete(response.recoveryKey);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <form onSubmit={submit} className="space-y-4 rounded-lg border border-[#D8D5CF] bg-[#FAFAF8] p-6 shadow-sm">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[#8A2925]">FIRST RUN</p>
          <h2 className="mt-2 text-xl font-semibold">Create the first Admin account</h2>
          <p className="mt-2 text-sm leading-6 text-[#625F59]">
            This setup runs once for this local database. No business selection, cloud account, or internet connection is required.
          </p>
        </div>
        <FormField label="Username" value={username} onChange={setUsername} autoComplete="username" />
        <FormField label="Full name" value={fullName} onChange={setFullName} autoComplete="name" />
        <FormField label="Password (12 characters minimum)" type="password" value={password} onChange={setPassword} autoComplete="new-password" />
        <FormField label="Confirm password" type="password" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <PrimaryButton disabled={busy}>{busy ? 'Creating Admin…' : 'Create Admin and Recovery Key'}</PrimaryButton>
      </form>
    </AuthShell>
  );
}

function LoginScreen({
  recoveryAvailable,
  legacyAccountMigrationRequired,
  onLogin,
  onRecover,
}: {
  recoveryAvailable: boolean;
  legacyAccountMigrationRequired: boolean;
  onLogin: (username: string, password: string) => Promise<void>;
  onRecover: (username: string, recoveryKey: string, password: string) => Promise<void>;
}) {
  const [screen, setScreen] = useState<Screen>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submitLogin = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onLogin(username, password);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setBusy(false);
    }
  };

  const submitRecovery = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await onRecover(username, recoveryKey, password);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setBusy(false);
    }
  };

  if (screen === 'recovery') {
    return (
      <AuthShell>
        <form onSubmit={submitRecovery} className="space-y-4 rounded-lg border border-[#D8D5CF] bg-[#FAFAF8] p-6 shadow-sm">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.14em] text-[#8A2925]">ADMIN RECOVERY</p>
            <h2 className="mt-2 text-xl font-semibold">Reset an Admin password</h2>
            <p className="mt-2 text-sm leading-6 text-[#625F59]">
              Requires the current one-time Recovery Key and a healthy local database. This cannot create an account or grant a role.
            </p>
          </div>
          <FormField label="Admin username" value={username} onChange={setUsername} autoComplete="username" />
          <FormField label="Recovery Key" value={recoveryKey} onChange={setRecoveryKey} autoComplete="off" />
          <FormField label="New password (12 characters minimum)" type="password" value={password} onChange={setPassword} autoComplete="new-password" />
          <FormField label="Confirm new password" type="password" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <PrimaryButton disabled={busy}>{busy ? 'Validating key…' : 'Reset password and rotate key'}</PrimaryButton>
          <SecondaryButton onClick={() => { setError(''); setScreen('login'); }}>Back to login</SecondaryButton>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <form onSubmit={submitLogin} className="space-y-4 rounded-lg border border-[#D8D5CF] bg-[#FAFAF8] p-6 shadow-sm">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[#8A2925]">LOCAL SIGN IN</p>
          <h2 className="mt-2 text-xl font-semibold">Sign in to Korat Air &amp; Sound</h2>
          <p className="mt-2 text-sm leading-6 text-[#625F59]">Accounts and permissions are stored in this computer's SQLite database.</p>
        </div>
        {legacyAccountMigrationRequired && (
          <div className="rounded-md border border-[#D8AAA5] bg-[#FAECEA] px-3 py-2 text-sm leading-5 text-[#762722]">
            Legacy accounts exist but no active Admin or Recovery Key is configured. The app will not create or promote an account automatically; an explicit offline account migration is required.
          </div>
        )}
        <FormField label="Username" value={username} onChange={setUsername} autoComplete="username" />
        <FormField label="Password" type="password" value={password} onChange={setPassword} autoComplete="current-password" />
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <PrimaryButton disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</PrimaryButton>
        {recoveryAvailable && (
          <SecondaryButton onClick={() => { setError(''); setScreen('recovery'); }}>
            Forgot Admin password?
          </SecondaryButton>
        )}
      </form>
    </AuthShell>
  );
}

export function DesktopAuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [loading, setLoading] = useState(isTauriRuntime);
  const [loadingError, setLoadingError] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [recoveryPurpose, setRecoveryPurpose] = useState<RecoveryKeyPurpose>('bootstrap');

  const refresh = useCallback(async () => {
    if (!isTauriRuntime) return;
    const next = await getAuthStatus();
    setStatus(next);
  }, []);

  useEffect(() => {
    if (!isTauriRuntime) return;
    let active = true;
    getAuthStatus()
      .then((next) => {
        if (active) setStatus(next);
      })
      .catch((reason: unknown) => {
        if (active) setLoadingError(messageFrom(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const logout = useCallback(async () => {
    if (!isTauriRuntime) return;
    await logoutCommand();
    await refresh();
  }, [refresh]);

  const contextValue = useMemo<DesktopAuthContextValue>(() => ({
    isDesktop: isTauriRuntime,
    user: status?.currentUser ?? null,
    permissions: status?.currentUser?.permissions ?? [],
    logout,
    refresh,
  }), [logout, refresh, status]);

  if (!isTauriRuntime) {
    return <DesktopAuthContext.Provider value={EMPTY_CONTEXT}>{children}</DesktopAuthContext.Provider>;
  }

  if (loading) {
    return (
      <DesktopAuthContext.Provider value={contextValue}>
        <AuthShell><p role="status" className="text-sm text-[#625F59]">Checking local database and authentication…</p></AuthShell>
      </DesktopAuthContext.Provider>
    );
  }
  if (loadingError || !status) {
    return (
      <DesktopAuthContext.Provider value={contextValue}>
        <AuthShell>
          <section className="space-y-4 rounded-lg border border-[#D8D5CF] bg-[#FAFAF8] p-6">
            <h2 className="text-xl font-semibold">Could not read local authentication state</h2>
            <ErrorMessage>{loadingError || 'No authentication status was returned.'}</ErrorMessage>
            <PrimaryButton type="button" onClick={() => {
              setLoading(true);
              setLoadingError('');
              refresh().catch((reason: unknown) => setLoadingError(messageFrom(reason))).finally(() => setLoading(false));
            }}>Try again</PrimaryButton>
          </section>
        </AuthShell>
      </DesktopAuthContext.Provider>
    );
  }
  if (status.databaseState !== 'ready') {
    return (
      <DesktopAuthContext.Provider value={contextValue}>
        <EmergencyRestoreScreen status={status} refresh={refresh} />
      </DesktopAuthContext.Provider>
    );
  }
  if (recoveryKey) {
    return (
      <DesktopAuthContext.Provider value={contextValue}>
        <RecoveryKeyScreen
          recoveryKey={recoveryKey}
          purpose={recoveryPurpose}
          onAcknowledge={() => {
            setRecoveryKey('');
            refresh().catch((reason: unknown) => setLoadingError(messageFrom(reason)));
          }}
        />
      </DesktopAuthContext.Provider>
    );
  }
  if (status.bootstrapRequired) {
    return (
      <DesktopAuthContext.Provider value={contextValue}>
        <BootstrapScreen
          onComplete={(key) => {
            setRecoveryPurpose('bootstrap');
            setRecoveryKey(key);
            refresh().catch((reason: unknown) => setLoadingError(messageFrom(reason)));
          }}
        />
      </DesktopAuthContext.Provider>
    );
  }
  if (!status.authenticated) {
    return (
      <DesktopAuthContext.Provider value={contextValue}>
        <LoginScreen
          recoveryAvailable={status.recoveryAvailable}
          legacyAccountMigrationRequired={status.legacyAccountMigrationRequired}
          onLogin={async (username, password) => {
            await login({ username, password });
            await refresh();
          }}
          onRecover={async (username, key, password) => {
            const result = await recoverAdminPassword({
              username,
              recoveryKey: key,
              newPassword: password,
            });
            setRecoveryPurpose('password-reset');
            setRecoveryKey(result.recoveryKey);
          }}
        />
      </DesktopAuthContext.Provider>
    );
  }

  return (
    <DesktopAuthContext.Provider value={contextValue}>
      {children}
    </DesktopAuthContext.Provider>
  );
}

export function useDesktopAuth() {
  return useContext(DesktopAuthContext);
}
