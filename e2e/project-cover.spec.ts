import { test, expect } from '@playwright/test';

test('producer artwork follows the opened Sound Room song and the selected recording', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const user = { id: 'artist', name: 'Artist', email: 'singer@example.test' };
  const requests: string[] = [];
  let hasAccess = true;
  const artwork = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+sKXcAAAAASUVORK5CYII=';
  await page.route('**/api/**', route => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (pathname === '/api/auth/session') return route.fulfill({ json: { authenticated: true, user } });
    if (pathname === '/api/users/me') return route.fulfill({ json: { userId: user.id, status: 'approved', studioAccess: { canProduce: false, projectIds: ['project-a', 'project-b'] } } });
    if (pathname === '/api/booth') {
      const projectId = searchParams.get('projectId');
      return route.fulfill({ json: {
        trackId: 'track', projectId, project: { id: projectId, name: 'Sound Room' },
        lyrics: { title: 'Shared song', lyrics: 'Lyrics for ' + projectId }, takes: [], referenceTrack: null,
      } });
    }
    if (pathname === '/api/projects/detail' && searchParams.get('fields') === 'cover') {
      const id = searchParams.get('id')!;
      requests.push(id);
      return route.fulfill(hasAccess && id === 'project-a' ? { json: { coverUrl: artwork } } : { status: 404, json: {} });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  const cover = page.getByTestId('project-cover').filter({ visible: true });
  const open = page.getByRole('button', { name: /Open in Lyrics|Åpne i Lyrics/ });
  await page.goto('/booth/track?projectId=project-a');
  await expect(cover).toBeVisible();
  await open.click();
  await expect(page.getByRole('textbox', { name: 'Sangtekst, Vers 1' })).toHaveValue('Lyrics for project-a');
  await expect(cover).toBeVisible();
  await page.getByRole('button', { name: 'Øv i Sing' }).click();
  await expect(page.getByTestId('sing-lyrics-canvas')).toBeVisible();
  await expect(page.getByTestId('sing-content').getByTestId('project-cover')).toBeVisible();

  await page.goto('/booth/track?projectId=project-b');
  await open.click();
  await expect(page.getByRole('textbox', { name: 'Sangtekst, Vers 1' })).toHaveValue('Lyrics for project-b');
  await expect.poll(() => requests.filter(id => id === 'project-b').length).toBeGreaterThanOrEqual(2);
  await expect(cover).toHaveCount(0);

  const songs = await page.evaluate(() => JSON.parse(localStorage.getItem('@lyricflow_songs')!));
  expect(songs).toHaveLength(2);
  await page.evaluate((songs: { id: string; soundRoomProjectId: string }[]) => {
    const takes = songs.map(song => ({
      id: song.id, songId: song.id, title: 'Take ' + song.soundRoomProjectId,
      date: song.soundRoomProjectId === 'project-a' ? 2 : 1, duration: 12,
      lyrics: '', favorite: false, tags: [], insights: { textAccuracy: 0, pronunciationClarity: 0, topToFix: [] },
    }));
    localStorage.setItem('@lyricflow_sessions', JSON.stringify(takes));
  }, songs);
  await page.goto('/sessions');
  await expect(cover).toBeVisible();
  await page.getByRole('button', { name: 'Velg opptak Take project-b', exact: true }).click();
  await expect(cover).toHaveCount(0);
  hasAccess = false;
  await page.getByRole('button', { name: 'Velg opptak Take project-a', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Take project-a' })).toBeVisible();
  await expect(cover).toHaveCount(0);
});
