import { mockStudioAccess } from './helpers/launch';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const lyric = 'Light & rain <again>';

test('a pause mid-title preserves the space and later keystrokes across autosave', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 404, json: { error: 'Route not in this fixture' } }));
  await mockStudioAccess(page);
  await page.goto('/lyrics');
  const title = page.getByRole('textbox', { name: 'Låttittel', exact: true });
  await title.fill('Første ');
  await expect(page.getByTestId('lyrics-save-indicator')).toHaveText('Lagret lokalt');
  await expect(title).toHaveValue('Første ');
  await title.pressSequentially('linje');
  await expect(page.getByTestId('lyrics-save-indicator')).toHaveText('Lagret lokalt');
  await page.reload();
  await expect(title).toHaveValue('Første linje');
});

async function openWriter(page: Page) {
  await page.route('**/api/**', route => route.fulfill({ status: 404, json: { error: 'Route not in this fixture' } }));
  await mockStudioAccess(page);
  await page.goto('/lyrics');
  await page.getByRole('textbox', { name: 'Låttittel', exact: true }).fill('Øving');
  await page.getByRole('textbox', { name: 'Sangtekst, Vers 1' }).fill(lyric);
  await page.getByRole('tab', { name: 'Verktøy' }).click();
  await page.getByRole('button', { name: 'Åpne avansert redigering' }).click();
}

test('Writer exports the lyric as plain text and prints a populated rehearsal sheet', async ({ page, context }) => {
  await openWriter(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Share and export').click();
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });
  await button('Copy lyrics').click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(lyric);
  await button('Copy for rehearsal').click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/\d+\. Light & rain <again>/);
  const downloading = page.waitForEvent('download');
  await button('Download TXT').click();
  const download = await downloading;
  expect(await readFile((await download.path())!, 'utf8')).toContain(lyric);

  const opened = context.waitForEvent('page');
  await button('Print / PDF').click();
  const sheet = await opened;
  await expect(sheet).toHaveTitle('Øving');
  await expect(sheet.locator('pre')).toContainText(lyric);
  expect(await sheet.evaluate(() => window.opener === null)).toBe(true);
});

test('Replace All writes the literal replacement into the manuscript', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWriter(page);
  await page.getByRole('tab', { name: 'Write tab', exact: true }).click();
  await page.getByRole('button', { name: 'Open find' }).click();
  await page.getByRole('textbox', { name: 'Find in lyrics' }).fill('rain');
  await page.getByRole('button', { name: 'Toggle replace controls' }).click();
  await page.getByRole('textbox', { name: 'Replace text in lyrics' }).fill('$&');
  await page.getByRole('button', { name: 'Replace all matches' }).click();
  await expect(page.getByRole('textbox', { name: 'Lyrics editor' })).toHaveValue(/Light & \$& <again>/);
});
