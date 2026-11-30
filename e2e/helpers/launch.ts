import type { BrowserContext, Page } from '@playwright/test';

/** Mirror the two independently verified studio credentials in an isolated browser. */
export async function mockStudioAccess(
  target: Page | BrowserContext,
  { role = 'artist', projectIds = role === 'artist' ? ['qa-project'] : [], userId = 'qa-' + role }:
    { role?: 'producer' | 'artist'; projectIds?: string[]; userId?: string } = {},
) {
  const user = {
    id: userId, email: userId + '@example.test', name: role === 'producer' ? 'QA Producer' : 'QA Artist',
    ...(role === 'producer' ? { profession: 'music_producer' } : {}),
  };
  await target.route('**/api/auth/session', route => route.fulfill({ json: { authenticated: true, user } }));
  await target.route('**/api/users/me', route => route.fulfill({
    json: { userId, email: user.email, status: 'approved', studioAccess: { canProduce: role === 'producer', projectIds } },
  }));
}

export async function skipStudioIntro(page: Page) {
  await page.getByRole('button', { name: 'Skip intro', exact: true }).click();
}
