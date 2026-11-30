import { test, expect } from '@playwright/test';
import { mockStudioAccess } from './helpers/launch';

test('login can replay the film and retry Google without entering the studio after a failure', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  const starts: unknown[] = [];
  await page.route('**/api/**', (route) => {
    if (new URL(route.request().url()).pathname !== '/api/auth/start')
      return route.fulfill({ status: 401, json: { error: 'Missing session' } });
    starts.push(route.request().postDataJSON());
    if (starts.length === 1)
      return route.fulfill({ status: 503, json: { error: 'Studio unavailable' } });
    return route.fulfill({ json: {
      authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=creatorhub-e2e',
    } });
  });
  await page.route('https://accounts.google.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>CreatorHub OAuth fixture</title>' })
  );
  await page.goto('/sign-in?launch=1&next=%2Flyrics');
  const google = page.getByRole('button', { name: 'Fortsett med Google', exact: true });
  await expect(page.getByRole('heading', { name: 'Logg inn i EaseVerse', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Se introfilmen', exact: true }).click();
  await page.getByRole('button', { name: 'Skip intro', exact: true }).click();
  await google.click();
  await expect(page.getByRole('alert')).toHaveText('CreatorHub kunne ikke fullføre innloggingen. Prøv igjen.');
  await expect(page).toHaveURL(/\/sign-in\?/);
  await expect(page.getByRole('button', { name: /Fortsett uten innlogging|Tilbake|Registrer/ })).toHaveCount(0);
  await google.click();
  await expect(page).toHaveURL(/accounts\.google\.com\/o\/oauth2/);
  expect(starts).toEqual([{ platform: 'web', next: '/lyrics' }, { platform: 'web', next: '/lyrics' }]);
});

test('retry after a canceled callback keeps its invitation through the Google handoff', async ({ page }) => {
  const invitation = '/sound-room/invite/inv_0123456789abcdef0123456789abcdef';
  let start: unknown;
  await page.route('**/api/**', (route) => {
    if (new URL(route.request().url()).pathname === '/api/auth/start') {
      start = route.request().postDataJSON();
      return route.fulfill({
        json: { authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=creatorhub-e2e' },
      });
    }
    return route.fulfill({ status: 401, json: { error: 'Local guest' } });
  });
  await page.route('https://accounts.google.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>CreatorHub OAuth fixture</title>' })
  );
  await page.goto(
    '/auth/callback?' +
      new URLSearchParams({
        next: invitation,
        chGoogleStatus: 'error',
        chGoogleMessage: 'Innloggingen ble avbrutt.',
      })
  );
  await page.getByRole('button', { name: 'Prøv igjen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Fortsett uten innlogging', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Fortsett med Google', exact: true }).click();
  await expect(page).toHaveURL(/accounts\.google\.com\/o\/oauth2/);
  expect(start).toEqual({ platform: 'web', next: invitation });
});

test('a returning invited member opens their lyrics without reaccepting an invitation', async ({ page }) => {
  await mockStudioAccess(page, { role: 'artist', projectIds: ['invited-session'] });
  await page.goto('/sign-in?launch=1&next=%2Flyrics');
  await expect(page).toHaveURL(/\/lyrics$/);
  await expect(page.getByRole('button', { name: 'Låtbibliotek', exact: true })).toBeVisible();
});

test('About EaseVerse shows the software licence before login and from Profile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.route('**/api/**', route => route.fulfill({ status: 401, json: { error: 'Missing session' } }));
  await page.goto('/sign-in?next=%2Flyrics');
  await page.getByRole('link', { name: 'Om EaseVerse' }).click();
  await expect(page.getByRole('heading', { name: 'Om EaseVerse' })).toBeVisible();
  await expect(page.getByText('EaseVerse er et produkt av Creatorhub AS.')).toBeVisible();
  await expect(page.getByText('© 2026 Creatorhub AS', { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Les Creatorhubs brukervilkår' })).toHaveAttribute('href', 'https://www.creatorhubn.com/terms-and-conditions');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: 'Tilbake' }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=%2Flyrics/i);

  await mockStudioAccess(page);
  await page.goto('/profile');
  await page.getByRole('link', { name: 'Om EaseVerse' }).click();
  await expect(page.getByRole('heading', { name: 'Lisens og opphavsrett' })).toBeVisible();
  await page.getByRole('button', { name: 'Tilbake' }).click();
  await expect(page).toHaveURL(/\/profile$/);
});
