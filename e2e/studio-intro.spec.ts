import { expect, test } from '@playwright/test';

for (const view of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test(`studio intro plays the correct cut, replays with sound and remembers the visit at ${view.width}px`, async ({ page }) => {
    await page.setViewportSize(view);
    await page.goto('/');
    const skip = page.getByRole('button', { name: 'Skip intro' });
    await expect(skip).toBeVisible();
    const media = page.locator('video').first();
    await expect.poll(() => media.evaluate((v: HTMLVideoElement) => [v.videoWidth, v.videoHeight, v.muted, v.paused])).toEqual(
      view.width < view.height ? [720, 1280, true, false] : [1280, 720, true, false]
    );
    await page.getByRole('button', { name: 'Hør introlyden' }).click();
    await expect.poll(() => media.evaluate((v: HTMLVideoElement) => !v.muted && !v.paused && v.currentTime < 2)).toBe(true);
    await skip.click();
    await page.reload();
    const replay = page.getByRole('button', { name: 'Spill introen med lyd' });
    await expect(replay).toBeVisible();
    await expect(skip).toHaveCount(0);
    await replay.click();
    await expect.poll(() => media.evaluate((v: HTMLVideoElement) => !v.muted && !v.paused)).toBe(true);
    await expect(skip).toHaveCount(0, { timeout: 10000 });
    await expect(replay).toBeFocused();
  });
}

test('reduced motion lands on the app and supports audio with a still logo', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const skip = page.getByRole('button', { name: 'Skip intro' });
  const replay = page.getByRole('button', { name: 'Spill introen med lyd' });
  await expect(replay).toBeVisible();
  await expect(skip).toHaveCount(0);
  await replay.click();
  await expect(page.getByText('Stopp lyden')).toBeVisible();
  await expect.poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => !v.muted && !v.paused)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(replay).toBeFocused();
});

test('a direct Sound Room invitation opens without fetching either intro asset', async ({ page }) => {
  const videos: string[] = [];
  page.on('request', req => { if (/\.mp4(?:\?|$)/i.test(req.url())) videos.push(req.url()); });
  await page.goto('/sound-room/invite/inv_0123456789abcdef0123456789abcdef');
  await expect(page.getByRole('button', { name: 'English', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip intro' })).toHaveCount(0);
  expect(videos).toEqual([]);
});

test('remembered Lyrics entry opens the editor and leaves a shared link on its own route', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip intro' }).click();
  await page.getByRole('button', { name: 'Åpne Lyrics' }).click();
  await expect(page).toHaveURL(/\/lyrics$/);
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'Låttittel' })).toBeVisible();
  await expect(page).toHaveURL(/\/lyrics$/);
  await page.goto('/sessions');
  await expect(page.getByRole('heading', { name: 'Mine opptak' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip intro' })).toHaveCount(0);
});

test('a failed manual replay reports the problem and the app remains usable', async ({ page }) => {
  await page.route(/\.mp4(?:\?|$)/i, route => route.abort());
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Spill introen med lyd' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Introen kunne ikke spilles av.' })).toBeVisible();
  await page.getByRole('button', { name: 'Lukk melding' }).click();
  await page.getByRole('tab', { name: 'Sessions tab' }).click();
  await expect(page.getByRole('heading', { name: 'Mine opptak' })).toBeVisible();
});
