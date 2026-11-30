import { expect, test, type Page } from '@playwright/test';
import { mockStudioAccess } from './helpers/launch';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const radio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
const group = (page: Page, name: string) => page.getByRole('radiogroup', { name, exact: true });

async function openProfile(page: Page) {
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Min profil', exact: true })).toBeVisible();
  await expect(tab(page, 'Stemme og språk')).toHaveAttribute('aria-selected', 'true');
}

for (const width of [320, 390, 768, 1440]) {
  test(`Profile controls persist and remain readable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/api/**', route => route.fulfill({ status: 404, json: { error: 'Outside the profile fixture' } }));
    await mockStudioAccess(page, { role: 'artist' });
    await openProfile(page);
    await button(page, 'Øvingsspråk: Engelsk').click();
    await expect(radio(page, 'Engelsk')).toBeChecked();
    await radio(page, 'Fransk').click();
    await button(page, 'Uttalemål: Amerikansk (US)').click();
    await radio(page, 'Britisk (UK)').click();
    await radio(page, 'Høy').click();
    await radio(page, 'Mann').click();
    await button(page, 'Øvingsspråk: Fransk').click();
    await button(page, 'Avbryt').click();
    await expect(button(page, 'Øvingsspråk: Fransk')).toBeFocused();

    const timing = tab(page, 'Opptak og timing');
    await timing.focus();
    await page.keyboard.press('Enter');
    await expect(timing).toHaveAttribute('aria-selected', 'true');
    await expect(radio(page, 'Av')).toBeChecked();
    await radio(page, '2 slag').click();
    await expect(radio(page, '2 slag')).toBeChecked();
    await radio(page, '4 slag').click();
    await group(page, 'Tekstfølging').getByRole('radio', { name: 'Rask' }).click();
    await group(page, 'Talegjenkjenning').getByRole('radio', { name: 'Rask' }).click();
    const haptics = page.getByRole('switch', { name: 'Metronomvibrasjon' });
    await haptics.check();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await openProfile(page);
    await expect(button(page, 'Øvingsspråk: Fransk')).toBeVisible();
    await expect(button(page, 'Uttalemål: Britisk (UK)')).toBeVisible();
    await expect(radio(page, 'Høy')).toBeChecked();
    await expect(radio(page, 'Mann')).toBeChecked();
    await timing.click();
    await expect(radio(page, '4 slag')).toBeChecked();
    await expect(group(page, 'Tekstfølging').getByRole('radio', { name: 'Rask' })).toBeChecked();
    await expect(group(page, 'Talegjenkjenning').getByRole('radio', { name: 'Rask' })).toBeChecked();
    await expect(haptics).toBeChecked();
  });
}

test('Profile opens real help and account routes and explains the AAX handoff', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 404, json: { error: 'Outside the profile fixture' } }));
  await mockStudioAccess(page, { role: 'artist' });
  await openProfile(page);
  await button(page, 'Pro Tools').click();
  await expect(page.getByText(/CreatorHub Review Console \(AAX\) i Pro Tools/)).toBeVisible();
  await button(page, 'Øvingsforslag').click();
  await button(page, 'Hent øvingsforslag: Hent nå').click();
  await expect(page.getByText('Øvingsforslag er utilgjengelige. Prøv igjen senere.', { exact: true })).toBeVisible();
  await button(page, 'Hjelp og personvern').click();
  await button(page, 'Personvern: Les').click();
  await expect(page).toHaveURL(/\/privacy$/);
  await page.goBack();
  await button(page, 'Studioprosjekter').click();
  await expect(page).toHaveURL(/\/projects$/);
});

test('Long signed-in account stays readable, usage retries, sign-out retains local data', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  let signedIn = true, usageCalls = 0, logoutCalls = 0;
  const user = { id: 'qa-profile', name: 'QA Music Producer With A Deliberately Long Display Name', email: 'long-profile-address-for-layout@example.invalid' };
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/session') return signedIn ? route.fulfill({ json: { user } }) : route.fulfill({ status: 401, json: { error: 'Signed out' } });
    if (path === '/api/auth/logout') {
      if (++logoutCalls === 1) return route.fulfill({ status: 503, json: { error: 'Temporary sign-out failure' } });
      signedIn = false;
      return route.fulfill({ json: { ok: true } });
    }
    if (path === '/api/users/me') return route.fulfill({ json: { userId: user.id, status: 'approved', studioAccess: { canProduce: false, projectIds: ['profile-project'] } } });
    if (path === '/api/usage') return route.fulfill(++usageCalls === 1 ? { status: 503, json: { error: 'Not available' } } : { json: { day: null, week: null, month: null } });
    return route.fulfill({ status: 404, json: { error: 'Not part of this fixture' } });
  });
  await page.addInitScript(() => {
    if (!localStorage.getItem('@lyricflow_songs')) localStorage.setItem('@lyricflow_songs', JSON.stringify([
      { id: 'qa-local', title: 'Private local draft', lyrics: 'Hold the tone', sections: [], genre: 'pop', createdAt: 1, updatedAt: 1 },
    ]));
  });
  await openProfile(page);
  await expect(page.getByText(user.name, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await button(page, 'Bruk og administrasjon').click();
  await button(page, 'Retry loading usage').click();
  await expect(page.getByText('No usage recorded yet.', { exact: true })).toBeVisible();
  expect(usageCalls).toBe(2);
  await expect(button(page, 'Open admin dashboard')).toHaveCount(0);
  await button(page, 'Logg ut av CreatorHub').click();
  await expect(page.getByRole('alert').filter({ hasText: 'Kunne ikke logge ut' })).toBeVisible();
  await expect(page.getByText(user.name, { exact: true })).toBeVisible();
  await button(page, 'Logg ut av CreatorHub').click();
  await expect(button(page, 'Fortsett med Google')).toBeVisible();
  await expect(button(page, 'Fortsett uten innlogging')).toHaveCount(0);
  expect(logoutCalls).toBe(2);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('@lyricflow_songs') || '[]')[0].title)).toBe('Private local draft');
  await expect(button(page, 'Bruk og administrasjon')).toHaveCount(0);
});

test('legacy sign-up opens the same sign-in and preserves a personal invitation', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 401, json: { error: 'Missing session' } }));
  const next = '/sound-room/invite/inv_0123456789abcdef0123456789abcdef';
  await page.goto('/sign-up?' + new URLSearchParams({ next }));
  await expect(page).toHaveURL(url => url.pathname === '/sign-in' && url.searchParams.get('next') === next);
  await expect(page.getByRole('heading', { name: 'Logg inn i EaseVerse', exact: true })).toBeVisible();
  await expect(button(page, 'Fortsett med Google')).toBeEnabled();
  await expect(page.getByRole('button', { name: /Tilbake|Fortsett uten innlogging|Registrer/ })).toHaveCount(0);
});
