import { expect, test } from '@playwright/test';
import { mockStudioAccess, skipStudioIntro } from './helpers/launch';

const id = '11111111-1111-4111-8111-111111111111';
const request = { id, lyrics: '', projectId: 'audio-qa', recipientMemberId: 'member-qa', recipientName: 'Artist QA', title: 'Første vers', instructions: 'Syng med dempet dynamikk.', deadlineAt: '2039-06-10T12:00:00Z', status: 'open', submissions: [], requestedTakes: 1 };
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+sKXcAAAAASUVORK5CYII=';

for (const withSong of [false, true]) {
  test('Sing opens personal audition requests ' + (withSong ? 'with a selected song' : 'without a song'), async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/api/**', async route => {
      const { pathname, searchParams } = new URL(route.request().url());
      if (pathname === '/api/projects' && searchParams.get('for') === 'auditions') return route.fulfill({ json: { projects: [{ id: 'prj_42', name: 'Nordlys' }] } });
      if (pathname === '/api/sound-room/auditions') {
        expect(route.request().postDataJSON()).toEqual({ action: 'list', projectId: 'prj_42' });
        return route.fulfill({ json: { auditions: [request, { ...request, id: '22222222-2222-4222-8222-222222222222', title: 'Levert vers', status: 'submitted' }] } });
      }
      if (pathname === '/api/projects/detail' && searchParams.get('fields') === 'cover') return route.fulfill({ json: { coverUrl: png } });
      if (pathname === '/api/projects/detail') return route.fulfill({ json: { project: { id: 'prj_42', name: 'Nordlys' }, viewerRole: 'vocalist', members: [] } });
      return route.fulfill({ status: 404, json: { error: 'Outside this fixture' } });
    });
    await mockStudioAccess(page, { projectIds: ['prj_42'] });
    if (withSong) await page.addInitScript(() => localStorage.setItem('@lyricflow_songs', JSON.stringify([
      { id: 'song', title: 'Lagret låt', lyrics: 'Vers', genre: 'pop', sections: [], createdAt: 1, updatedAt: 1 },
    ])));
    await page.goto('/');
    await skipStudioIntro(page);
    await page.getByRole('button', { name: 'Auditions', exact: true }).click();
    await expect(page).toHaveURL(/\/audition$/);
    await expect(page.getByRole('heading', { name: 'Nordlys' })).toBeVisible();
    await expect(page.getByTestId('project-cover')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ta opp til Levert vers' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Ta opp til Første vers' }).click();
    await expect(page).toHaveURL(new RegExp('/audition/' + id + '\\?projectId=prj_42&capture=1$'));
    await expect(page.getByRole('button', { name: /^(Start opptak|Åpne kamera)$/ })).toBeVisible();
  });
}

test('signed-out deep link preserves the explicit capture destination', async ({ page }) => {
  await page.route('**/api/auth/session', route => route.fulfill({ json: { authenticated: false } }));
  const destination = '/audition/' + id + '?projectId=prj_42&capture=1';
  await page.goto(destination);
  await expect(page).toHaveURL(/sign-in/);
  expect(new URL(page.url()).searchParams.get('next')).toBe(destination);
});

test('audition overview shows the studio photo when the producer has not supplied a cover', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/**', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/api/projects') return route.fulfill({ json: { projects: [{ id: 'prj_42', name: 'Nordlys' }] } });
    if (pathname === '/api/projects/detail') return route.fulfill({ json: { coverUrl: null } });
    if (pathname === '/api/sound-room/auditions') return route.fulfill({ json: { auditions: [{ ...request, title: 'Vokal til andre vers', deadlineAt: '2026-12-15T16:00:00Z' }] } });
    return route.fulfill({ status: 404, json: {} });
  });
  await mockStudioAccess(page, { projectIds: ['prj_42'] });
  await page.goto('/audition');
  await expect(page.getByRole('heading', { name: 'Auditions' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Vokal til andre vers, Invitert' })).toBeVisible();
  await expect(page.getByTestId('project-cover')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: test.info().outputPath('audition-mobile.png'), animations: 'disabled' });
});
