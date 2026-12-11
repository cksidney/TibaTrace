/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { AccessUsersDirectory } from './AccessUsersDirectory.js';
import { loadUserDirectory, resetUserPassword, type UserDetail } from './api.js';

vi.mock('./api.js', () => ({
  createTenantUser: vi.fn(),
  loadUserDirectory: vi.fn(),
  resetUserPassword: vi.fn(),
  setUserAccountStatus: vi.fn(),
  setUserRoles: vi.fn(),
}));

const user: UserDetail = {
  id: 'staff-1',
  username: 'test-staff',
  email: '',
  first_name: 'Test',
  last_name: 'Staff',
  is_active: true,
  account_status: 'ACTIVE',
  category: 'Staff',
  is_platform_admin: false,
  is_superuser: false,
  must_change_password: false,
  professional_staff_id: '',
  assigned_roles: [],
  effective_capabilities: [],
  date_joined: '2026-11-29',
  last_login: null,
};

it('confirms the target and shows the temporary password only in the reset dialog', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const directory = document.createElement('div');
  document.body.append(directory);
  const root = createRoot(directory);
  const button = (where: ParentNode, text: string) => Array.from(where.querySelectorAll('button'))
    .find((candidate) => candidate.textContent?.trim() === text)!;
  const password = 'temporary-fixture-password!';
  vi.mocked(loadUserDirectory).mockResolvedValue({ count: 1, next: null, previous: null, results: [user] });
  vi.mocked(resetUserPassword)
    .mockRejectedValueOnce(new Error('Reset refused'))
    .mockResolvedValueOnce({ ...user, must_change_password: true, temporary_password: password });
  try {
    await act(async () => root.render(<AccessUsersDirectory csrfToken="csrf" roles={[]} tenantId="tenant-1" tenantName="Test tenant" />));
    const trigger = button(directory, 'Reset password');
    await act(async () => trigger.click());
    expect(resetUserPassword).not.toHaveBeenCalled();
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain(user.username);
    await act(async () => button(dialog, 'Reset password').click());
    expect(dialog.querySelector('[role="alert"]')?.textContent).toBe('Reset refused');
    await act(async () => button(dialog, 'Reset password').click());
    expect(resetUserPassword).toHaveBeenLastCalledWith('tenant-1', user.id, 'csrf');
    expect(dialog.querySelector('code')?.textContent).toBe(password);
    expect(directory.textContent).not.toContain(password);
    await act(async () => button(dialog, 'Done').click());
    expect(document.body.textContent).not.toContain(password);
  } finally {
    await act(async () => root.unmount());
    directory.remove();
    vi.unstubAllGlobals();
  }
});
