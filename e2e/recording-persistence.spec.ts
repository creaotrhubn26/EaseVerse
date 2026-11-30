import { mockStudioAccess, skipStudioIntro } from './helpers/launch';
import { test, expect, type Page } from '@playwright/test';

async function seedSong(page: Page, baseURL: string) {
  await mockStudioAccess(page);
  await page.goto(baseURL);
  await page.evaluate(() => {
    localStorage.setItem('@lyricflow_songs', JSON.stringify([{
      id: 'persistent-audio-song', title: 'Restart test', lyrics: 'Hold the tone',
      sections: [], genre: 'pop', createdAt: 1, updatedAt: 1,
    }]));
    localStorage.setItem('@lyricflow_settings', JSON.stringify({ cloudAnalysisEnabled: false, countIn: 0 }));
  });
  await page.reload();
  await skipStudioIntro(page);
  await expect(page.getByTestId('record-button')).toBeVisible();
}

async function captureTake(page: Page) {
  await page.getByTestId('record-button').click();
  await expect(page.getByTestId('stop-button')).toBeEnabled();
  // A take must last at least three seconds before the artist can keep it.
  await expect(page.getByText('0:03', { exact: true }).first()).toBeVisible({ timeout: 12_000 });
  await page.getByTestId('stop-button').click();
}

async function recordTake(page: Page) {
  await captureTake(page);
  await expect(page.getByRole('heading', { name: 'Session Review', exact: true })).toBeVisible();
  return page.evaluate(() => JSON.parse(localStorage.getItem('@lyricflow_sessions')!)[0] as {
    id: string; recordingUri: string; title: string;
  });
}

async function readStoredBlobCount(page: Page) {
  return page.evaluate(() => new Promise<number>((resolve, reject) => {
    const open = indexedDB.open('easeverse-session-audio', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction('recordings').objectStore('recordings').count();
      request.onsuccess = () => { db.close(); resolve(request.result); };
      request.onerror = () => { db.close(); reject(request.error); };
    };
  }));
}

test('saved microphone audio survives a browser process restart and is removed with the session', async ({ playwright, browserName, baseURL }, info) => {
  const origin = baseURL!;
  const profile = info.outputPath('artist-profile');
  const launch = () => playwright[browserName].launchPersistentContext(profile, {
    ...info.project.use.launchOptions,
    permissions: ['microphone'],
    serviceWorkers: 'block',
  });

  let context = await launch();
  try {
    let page = await context.newPage();
    await seedSong(page, origin);
    const take = await recordTake(page);
    expect(await readStoredBlobCount(page)).toBe(1);
    await context.close();

    context = await launch();
    page = await context.newPage();
    await mockStudioAccess(page);
    await page.goto(new URL('/session/' + take.id, origin).href);
    const skip = page.getByRole('button', { name: 'Skip intro', exact: true });
    if (await skip.isVisible()) await skip.click();
    const play = page.getByRole('button', { name: 'Play session audio', exact: true });
    await expect(play).toBeEnabled();
    await play.click();
    await expect(page.getByRole('button', { name: 'Pause session audio', exact: true })).toBeVisible();
    await expect(page.getByText('0:01', { exact: true }).first()).toBeVisible();
    await page.goto(new URL('/sessions', origin).href);
    await page.getByRole('button', { name: 'Slett valgt opptak', exact: true }).first().click();
    await page.getByRole('button', { name: 'Bekreft sletting' }).click();
    await expect(page.getByTestId('sessions-local-count')).toContainText('0 opptak');
    await expect.poll(() => readStoredBlobCount(page)).toBe(0);
  } finally {
    await context.close();
  }
});

test('a short take remains playable after reload if IndexedDB is unavailable', async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function(name, version) {
      if (name === 'easeverse-session-audio') throw new DOMException('Storage disabled', 'SecurityError');
      return open.call(this, name, version);
    };
  });
  await seedSong(page, baseURL!);
  const take = await recordTake(page);
  expect(take.recordingUri).toMatch(/^data:audio\//);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Play session audio', exact: true })).toBeEnabled();
  await page.goto(new URL('/sessions', baseURL).href);
  await page.getByRole('button', { name: 'Slett valgt opptak', exact: true }).first().click();
  await page.getByRole('button', { name: 'Bekreft sletting' }).click();
  await expect(page.getByTestId('sessions-local-count')).toContainText('0 opptak');
});


test('metadata write failure allows retry and failed deletion preserves playable audio', async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === '@lyricflow_sessions' && sessionStorage.getItem('qa-refuse-metadata') === '1') {
        throw new DOMException('Storage is full', 'QuotaExceededError');
      }
      write.call(this, key, value);
    };
  });
  await seedSong(page, baseURL!);
  await page.evaluate(() => sessionStorage.setItem('qa-refuse-metadata', '1'));
  await captureTake(page);
  await expect(page.getByRole('button', { name: 'Download audio file' })).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem('qa-refuse-metadata'));
  await page.getByRole('button', { name: 'Retry saving take' }).click();
  const play = page.getByRole('button', { name: 'Play session audio', exact: true });
  await expect(play).toBeEnabled();

  await page.goto(new URL('/sessions', baseURL).href);
  await page.evaluate(() => sessionStorage.setItem('qa-refuse-metadata', '1'));
  await page.getByRole('button', { name: 'Slett valgt opptak' }).first().click();
  await page.getByRole('button', { name: 'Bekreft sletting' }).click();
  await expect(page.getByText('Kunne ikke slette opptaket. Prøv igjen.')).toBeVisible();
  await expect(page.getByTestId('sessions-local-count')).toContainText('1 opptak');
  expect(await readStoredBlobCount(page)).toBe(1);
  await page.getByRole('button', { name: 'Åpne opptaksdetaljer' }).click();
  await expect(play).toBeEnabled();
});
