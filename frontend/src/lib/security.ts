import { invoke } from '@tauri-apps/api/core';

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  isActive: boolean;
  roles: string[];
  permissions: string[];
}

export interface AuthStatus {
  databaseState: 'ready' | 'missing' | 'corrupt' | 'restoring';
  databaseError: string | null;
  bootstrapRequired: boolean;
  recoveryAvailable: boolean;
  legacyAccountMigrationRequired: boolean;
  authenticated: boolean;
  currentUser: AuthUser | null;
}

export interface AuthResponse {
  user: AuthUser;
  recoveryKey: string | null;
}

export interface BackupMetadata {
  sizeBytes: number;
  checksumSha256: string;
  manifestSha256: string;
}

export interface RestoreMetadata {
  operationId: string;
  safetySnapshot: string;
  manifestSha256: string;
}

export function getAuthStatus() {
  return invoke<AuthStatus>('get_auth_status');
}

export function bootstrapAdmin(input: {
  username: string;
  fullName: string;
  password: string;
}) {
  return invoke<AuthResponse>('bootstrap_admin', { input });
}

export function login(input: { username: string; password: string }) {
  return invoke<AuthResponse>('login', { input });
}

export function logout() {
  return invoke<void>('logout');
}

export function recoverAdminPassword(input: {
  username: string;
  recoveryKey: string;
  newPassword: string;
}) {
  return invoke<{ recoveryKey: string }>('recover_admin_password', { input });
}

export function listUsers() {
  return invoke<{ users: AuthUser[] }>('list_users');
}

export function createUser(input: {
  username: string;
  fullName: string;
  password: string;
  roleCode: 'ADMIN' | 'MANAGER' | 'EMPLOYEE';
}) {
  return invoke<AuthUser>('create_user', { input });
}

export function setUserRole(userId: string, roleCode: 'ADMIN' | 'MANAGER' | 'EMPLOYEE') {
  return invoke<void>('set_user_role', { userId, roleCode });
}

export function setUserActive(userId: string, isActive: boolean) {
  return invoke<void>('set_user_active', { userId, isActive });
}

export function createBackup(destination: string) {
  return invoke<BackupMetadata>('create_backup', { destination });
}

export function verifyBackup(backupPath: string) {
  return invoke<BackupMetadata>('verify_backup', { backupPath });
}

export function restoreBackup(backupPath: string) {
  return invoke<RestoreMetadata>('restore_backup', { backupPath });
}

export function emergencyRestore(backupPath: string) {
  return invoke<{
    operationId: string;
    safetySnapshot: string | null;
    manifestSha256: string;
    loginRequired: true;
  }>('emergency_restore', { backupPath });
}
