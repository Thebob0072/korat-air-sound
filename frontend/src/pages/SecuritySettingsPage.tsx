import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { toast } from 'sonner';
import { useDesktopAuth } from '@/context/DesktopAuthContext';
import {
  createBackup,
  createUser,
  listUsers,
  restoreBackup,
  setUserActive,
  setUserRole,
  verifyBackup,
  type AuthUser,
  type BackupMetadata,
} from '@/lib/security';

type RoleCode = 'ADMIN' | 'MANAGER' | 'EMPLOYEE';

const ROLE_LABELS: Record<RoleCode, string> = {
  ADMIN: 'Admin',
  MANAGER: 'Manager',
  EMPLOYEE: 'Employee',
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function BackupResult({ value }: { value: BackupMetadata }) {
  return (
    <div className="rounded-md border border-[#D8D5CF] bg-white p-3 text-xs text-[#57544F]">
      <p>Package verified · {formatBytes(value.sizeBytes)}</p>
      <p className="mt-1 break-all font-mono">SHA-256 {value.manifestSha256}</p>
    </div>
  );
}

export default function SecuritySettingsPage() {
  const { isDesktop, user, permissions, refresh } = useDesktopAuth();
  const canManageUsers = permissions.includes('users.manage');
  const canBackup = permissions.includes('backup.create');
  const isAdmin = user?.roles.includes('ADMIN') ?? false;
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [backupResult, setBackupResult] = useState<BackupMetadata | null>(null);
  const [verifyResult, setVerifyResult] = useState<BackupMetadata | null>(null);
  const [restorePath, setRestorePath] = useState('');
  const [restoreConfirmed, setRestoreConfirmed] = useState(false);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [roleCode, setRoleCode] = useState<RoleCode>('EMPLOYEE');

  const loadUsers = useCallback(async () => {
    if (!canManageUsers) return;
    setLoadingUsers(true);
    setError('');
    try {
      const result = await listUsers();
      setUsers(result.users);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setLoadingUsers(false);
    }
  }, [canManageUsers]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  if (!isDesktop) {
    return (
      <section className="rounded-lg border border-[#D8D5CF] bg-[#FAFAF8] p-6">
        <h1 className="text-xl font-semibold text-[#252421]">Security &amp; Data Safety</h1>
        <p className="mt-2 text-sm text-[#625F59]">These controls are available only in the Windows Desktop application.</p>
      </section>
    );
  }

  if (!canManageUsers && !canBackup) {
    return (
      <section className="rounded-lg border border-[#D8D5CF] bg-[#FAFAF8] p-6">
        <h1 className="text-xl font-semibold text-[#252421]">Security &amp; Data Safety</h1>
        <p className="mt-2 text-sm text-[#625F59]">Your account does not have permission to access these controls.</p>
      </section>
    );
  }

  const choosePackage = async () => {
    setError('');
    try {
      const selected = await open({ directory: true, multiple: false });
      return typeof selected === 'string' ? selected : null;
    } catch (reason) {
      setError(errorText(reason));
      return null;
    }
  };

  const handleCreateBackup = async () => {
    setBusy(true);
    setError('');
    setBackupResult(null);
    try {
      const selected = await open({ directory: true, multiple: false });
      if (typeof selected !== 'string') return;
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const destination = `${selected.replace(/[\\/]+$/, '')}\\Korat-Air-Sound-${stamp}.kasbackup`;
      setBackupResult(await createBackup(destination));
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyBackup = async () => {
    setBusy(true);
    setError('');
    setVerifyResult(null);
    try {
      const selected = await choosePackage();
      if (selected) setVerifyResult(await verifyBackup(selected));
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    if (!restorePath || !restoreConfirmed) return;
    setBusy(true);
    setError('');
    try {
      const result = await restoreBackup(restorePath);
      toast.success(`Restore completed. Safety snapshot: ${result.safetySnapshot}`);
      setRestorePath('');
      setRestoreConfirmed(false);
      await refresh();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateUser = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await createUser({ username, fullName, password, roleCode });
      setUsername('');
      setFullName('');
      setPassword('');
      await loadUsers();
      toast.success('Account created and audited.');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (target: AuthUser, selectedRole: RoleCode) => {
    setBusy(true);
    setError('');
    try {
      await setUserRole(target.id, selectedRole);
      await loadUsers();
      toast.success('Role updated. Existing legacy role records were retained and mapped.');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const handleActiveChange = async (target: AuthUser) => {
    setBusy(true);
    setError('');
    try {
      await setUserActive(target.id, !target.isActive);
      await loadUsers();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-7">
      <header className="border-b border-[#D8D5CF] pb-5">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-[#8A2925]">SYSTEM CONTROL</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#252421]">Security &amp; Data Safety</h1>
        <p className="mt-1 text-sm text-[#706D67]">Local accounts, role enforcement, and verified offline backups.</p>
      </header>

      {error && (
        <p role="alert" className="rounded-md border border-[#D8AAA5] bg-[#FAECEA] px-3 py-2 text-sm text-[#762722]">
          {error}
        </p>
      )}

      {canManageUsers && (
        <section className="space-y-4 rounded-lg border border-[#D8D5CF] bg-[#FAFAF8] p-5">
          <div>
            <h2 className="text-lg font-semibold text-[#252421]">Local user accounts</h2>
            <p className="mt-1 text-sm text-[#706D67]">Role checks are enforced by Rust for every exposed Tauri data command.</p>
          </div>
          <form onSubmit={handleCreateUser} className="grid gap-3 md:grid-cols-2">
            <input
              aria-label="Username"
              placeholder="Username"
              autoComplete="off"
              required
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="h-10 rounded-md border border-[#CAC6BE] bg-white px-3 text-sm outline-none focus:border-[#8A2925]"
            />
            <input
              aria-label="Full name"
              placeholder="Full name"
              required
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              className="h-10 rounded-md border border-[#CAC6BE] bg-white px-3 text-sm outline-none focus:border-[#8A2925]"
            />
            <input
              aria-label="Initial password"
              type="password"
              placeholder="Initial password (12 characters minimum)"
              autoComplete="new-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="h-10 rounded-md border border-[#CAC6BE] bg-white px-3 text-sm outline-none focus:border-[#8A2925]"
            />
            <div className="flex gap-2">
              <select
                aria-label="Role"
                value={roleCode}
                onChange={(event) => setRoleCode(event.target.value as RoleCode)}
                className="h-10 flex-1 rounded-md border border-[#CAC6BE] bg-white px-3 text-sm outline-none focus:border-[#8A2925]"
              >
                {Object.entries(ROLE_LABELS).map(([code, label]) => (
                  <option key={code} value={code}>{label}</option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-md bg-[#8A2925] px-4 text-sm font-semibold text-white hover:bg-[#74221F] disabled:opacity-50"
              >
                Create user
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-md border border-[#E1DED8] bg-white">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="border-b border-[#E1DED8] bg-[#F3F1ED] text-xs uppercase tracking-wide text-[#706D67]">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Account</th>
                  <th className="px-3 py-2.5 font-semibold">Current roles</th>
                  <th className="px-3 py-2.5 font-semibold">Map to role</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEECE7]">
                {users.map((account) => {
                  const role = account.roles.find((value): value is RoleCode => value in ROLE_LABELS);
                  return (
                    <UserRow
                      key={account.id}
                      user={account}
                      role={role}
                      disabled={busy}
                      onRoleChange={(nextRole) => handleRoleChange(account, nextRole)}
                      onActiveChange={() => handleActiveChange(account)}
                    />
                  );
                })}
                {!loadingUsers && users.length === 0 && (
                  <tr><td className="px-3 py-5 text-sm text-[#706D67]" colSpan={5}>No local user accounts.</td></tr>
                )}
              </tbody>
            </table>
            {loadingUsers && <p className="px-3 py-3 text-xs text-[#706D67]">Loading accounts…</p>}
          </div>
          <p className="text-xs leading-5 text-[#77736D]">
            Legacy OWNER and other assignments are not converted automatically. An Admin must choose a target role;
            the old assignment is retained and the mapping is written to the audit trail.
          </p>
        </section>
      )}

      {canBackup && (
        <section className="space-y-4 rounded-lg border border-[#D8D5CF] bg-[#FAFAF8] p-5">
          <div>
            <h2 className="text-lg font-semibold text-[#252421]">Offline backup</h2>
            <p className="mt-1 text-sm text-[#706D67]">Create a package containing a WAL-safe SQLite snapshot, attachments, manifest, and SHA-256 checksums.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCreateBackup}
              disabled={busy}
              className="h-10 rounded-md bg-[#2D2C28] px-4 text-sm font-semibold text-white hover:bg-[#171715] disabled:opacity-50"
            >
              {busy ? 'Working…' : 'Create backup package'}
            </button>
            <button
              type="button"
              onClick={handleVerifyBackup}
              disabled={busy}
              className="h-10 rounded-md border border-[#BEBAB2] bg-white px-4 text-sm font-semibold text-[#37342F] hover:bg-[#F3F1ED] disabled:opacity-50"
            >
              Verify a package
            </button>
          </div>
          {backupResult && <BackupResult value={backupResult} />}
          {verifyResult && <BackupResult value={verifyResult} />}
          {isAdmin && (
            <div className="space-y-3 border-t border-[#E1DED8] pt-4">
              <div>
                <h3 className="text-sm font-semibold text-[#37342F]">Normal in-app restore</h3>
                <p className="mt-1 text-xs text-[#706D67]">Admin-only. A verified pre-restore safety package is retained; restoring requires a new login.</p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const selected = await choosePackage();
                  if (selected) setRestorePath(selected);
                }}
                className="h-9 rounded-md border border-[#BEBAB2] bg-white px-3 text-sm font-medium text-[#37342F] hover:bg-[#F3F1ED] disabled:opacity-50"
              >
                Choose package to restore
              </button>
              {restorePath && (
                <div className="space-y-3 rounded-md border border-[#D8D5CF] bg-white p-3">
                  <p className="break-all text-xs text-[#57544F]">{restorePath}</p>
                  <label className="flex items-start gap-2 text-sm text-[#4E4B46]">
                    <input
                      type="checkbox"
                      checked={restoreConfirmed}
                      onChange={(event) => setRestoreConfirmed(event.target.checked)}
                      className="mt-1 accent-[#8A2925]"
                    />
                    <span>Restore this snapshot and require all users to sign in again.</span>
                  </label>
                  <button
                    type="button"
                    disabled={busy || !restoreConfirmed}
                    onClick={handleRestore}
                    className="h-9 rounded-md bg-[#8A2925] px-3 text-sm font-semibold text-white hover:bg-[#74221F] disabled:opacity-50"
                  >
                    {busy ? 'Validating and restoring…' : 'Restore verified package'}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function UserRow({
  user,
  role,
  disabled,
  onRoleChange,
  onActiveChange,
}: {
  user: AuthUser;
  role?: RoleCode;
  disabled: boolean;
  onRoleChange: (role: RoleCode) => void;
  onActiveChange: () => void;
}) {
  const [selectedRole, setSelectedRole] = useState<RoleCode>(role ?? 'EMPLOYEE');
  return (
    <tr>
      <td className="px-3 py-3">
        <p className="font-medium text-[#252421]">{user.fullName}</p>
        <p className="text-xs text-[#77736D]">@{user.username}</p>
      </td>
      <td className="px-3 py-3 text-xs text-[#57544F]">{user.roles.join(', ') || 'Unmapped'}</td>
      <td className="px-3 py-3">
        <div className="flex items-center gap-2">
          <select
            aria-label={`Role for ${user.username}`}
            value={selectedRole}
            onChange={(event) => setSelectedRole(event.target.value as RoleCode)}
            className="h-8 rounded border border-[#CAC6BE] bg-white px-2 text-xs"
          >
            {Object.entries(ROLE_LABELS).map(([code, label]) => (
              <option key={code} value={code}>{label}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={disabled || selectedRole === role}
            onClick={() => onRoleChange(selectedRole)}
            className="text-xs font-semibold text-[#8A2925] disabled:text-[#AAA69F]"
          >
            Apply
          </button>
        </div>
      </td>
      <td className="px-3 py-3 text-xs">{user.isActive ? 'Active' : 'Disabled'}</td>
      <td className="px-3 py-3">
        <button
          type="button"
          disabled={disabled}
          onClick={onActiveChange}
          className="text-xs font-semibold text-[#8A2925] disabled:text-[#AAA69F]"
        >
          {user.isActive ? 'Disable' : 'Enable'}
        </button>
      </td>
    </tr>
  );
}
