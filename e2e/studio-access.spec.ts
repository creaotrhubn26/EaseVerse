import { test, expect } from '@playwright/test';
import { mockStudioAccess } from './helpers/launch';

test('signed-out visitors return to sign-in from studio deep links', async ({ page }) => {
  await page.route('**/api/auth/session', route => route.fulfill({ status: 401, json: {} }));
  for (const target of ['/lyrics', '/projects', '/session/example', '/booth/track?projectId=room']) {
    await page.goto(target);
    await expect(page.getByRole('heading', { name: 'Logg inn i EaseVerse' })).toBeVisible();
    await expect(page).toHaveURL(/\/sign-in\?/);
    expect(new URL(page.url()).searchParams.get('next')).toBe(target);
    await expect(page.getByRole('button', { name: 'Fortsett uten innlogging' })).toHaveCount(0);
  }
});

test('signing in alone does not unlock a private studio', async ({ page }) => {
  await mockStudioAccess(page, { role: 'artist', projectIds: [] });
  await page.goto('/lyrics');
  await expect(page.getByText('Invitasjon kreves', { exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Skriv' })).toHaveCount(0);
});

test('the shared Sing link opens the recording screen for an invited member', async ({ page }) => {
  await mockStudioAccess(page);
  await page.goto('/sing');
  await expect(page.getByRole('tab', { name: 'Sing tab', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'En melodi i hodet?' })).toBeVisible();
});

for (const role of ['artist', 'producer'] as const) {
  test(role + ' gets the relevant project controls', async ({ page }) => {
    await mockStudioAccess(page, { role });
    await page.route('**/api/projects', route => route.fulfill({ json: { projects: [] } }));
    await page.goto('/projects');
    await expect(page.getByText('No projects yet.', { exact: true })).toBeVisible();
    await expect(page.getByPlaceholder('e.g. Midnight Drive — Album')).toHaveCount(role === 'producer' ? 1 : 0);
  });
}
