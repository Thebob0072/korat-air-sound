import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const securityMocks = vi.hoisted(() => ({
  bootstrapAdmin: vi.fn(),
  emergencyRestore: vi.fn(),
  getAuthStatus: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  recoverAdminPassword: vi.fn(),
}));

vi.mock('@/lib/security', () => securityMocks);
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));

const signedInStatus = {
  databaseState: 'ready' as const,
  databaseError: null,
  bootstrapRequired: false,
  recoveryAvailable: true,
  legacyAccountMigrationRequired: false,
  authenticated: true,
  currentUser: {
    id: 'admin-1',
    username: 'admin',
    fullName: 'Test Admin',
    isActive: true,
    roles: ['ADMIN'],
    permissions: ['users.manage'],
  },
};

async function loadProvider() {
  Object.defineProperty(window, '__TAURI_INTERNALS__', {
    configurable: true,
    value: {},
  });
  return import('./DesktopAuthContext');
}

describe('DesktopAuthProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('requires the one-time Recovery Key to be acknowledged before entering the ERP', async () => {
    const user = userEvent.setup();
    securityMocks.getAuthStatus
      .mockResolvedValueOnce({
        ...signedInStatus,
        bootstrapRequired: true,
        recoveryAvailable: false,
        authenticated: false,
        currentUser: null,
      })
      .mockResolvedValue(signedInStatus);
    securityMocks.bootstrapAdmin.mockResolvedValue({
      user: signedInStatus.currentUser,
      recoveryKey: 'a'.repeat(64),
    });
    const { DesktopAuthProvider } = await loadProvider();
    render(
      <DesktopAuthProvider>
        <p>ERP Home</p>
      </DesktopAuthProvider>,
    );

    await user.type(await screen.findByLabelText('Username'), 'admin');
    await user.type(screen.getByLabelText('Full name'), 'Test Admin');
    await user.type(screen.getByLabelText('Password (12 characters minimum)'), 'correct horse battery');
    await user.type(screen.getByLabelText('Confirm password'), 'correct horse battery');
    await user.click(screen.getByRole('button', { name: 'Create Admin and Recovery Key' }));

    expect(await screen.findByText('Save this Recovery Key now')).toBeInTheDocument();
    expect(screen.queryByText('ERP Home')).not.toBeInTheDocument();
    const continueButton = screen.getByRole('button', { name: 'Continue' });
    expect(continueButton).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Re-enter the key to confirm it was saved'), {
      target: { value: 'a'.repeat(64) },
    });
    await user.click(continueButton);
    await waitFor(() => expect(screen.getByText('ERP Home')).toBeInTheDocument());

    expect(securityMocks.bootstrapAdmin).toHaveBeenCalledWith({
      username: 'admin',
      fullName: 'Test Admin',
      password: 'correct horse battery',
    });
  });

  it('does not render the ERP when local login is rejected by Rust', async () => {
    const user = userEvent.setup();
    securityMocks.getAuthStatus.mockResolvedValue({
      ...signedInStatus,
      authenticated: false,
      currentUser: null,
    });
    securityMocks.login.mockRejectedValue(new Error('too many attempts; wait before trying again'));
    const { DesktopAuthProvider } = await loadProvider();
    render(
      <DesktopAuthProvider>
        <p>ERP Home</p>
      </DesktopAuthProvider>,
    );

    await user.type(await screen.findByLabelText('Username'), 'admin');
    await user.type(screen.getByLabelText('Password'), 'incorrect password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('too many attempts');
    expect(screen.queryByText('ERP Home')).not.toBeInTheDocument();
  });
});
