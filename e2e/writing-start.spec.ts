import { mockStudioAccess } from './helpers/launch';
import { test, expect } from '@playwright/test';

for (const width of [320, 390, 768, 1440]) {
  test(`writing workspace preserves drafts and fits ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/api/**', (route) =>
      route.fulfill({ status: 404, json: { error: 'Route not in this fixture' } })
    );
    await mockStudioAccess(page);
    await page.goto('/lyrics');
    const tab = (name: string) => page.getByRole('tab', { name, exact: true });
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const title = page.getByRole('textbox', { name: 'Låttittel', exact: true });
    const editor = page.getByRole('textbox', { name: 'Sangtekst, Vers 1', exact: true });
    await expect(page.getByTestId('lyrics-save-indicator')).toHaveText('Nytt utkast');
    await title.fill('QA writing workspace');
    await editor.fill('Hold the tone\nLeave a little space');
    const readSong = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('@lyricflow_songs') || '[]')[0]);
    await expect.poll(async () => (await readSong())?.lyrics).toBe('Hold the tone\nLeave a little space');
    await button('Legg til del').click();
    await button('Refreng').click();
    const chorus = page.getByRole('textbox', { name: 'Sangtekst, Refreng', exact: true });
    await chorus.fill('Stay here with me');
    const words = '[Verse]\nHold the tone\nLeave a little space\n\n[Chorus]\nStay here with me';
    await expect.poll(async () => (await readSong())?.lyrics).toBe(words);
    const note = page.getByRole('textbox', { name: 'Skrivenotat', exact: true });
    await note.fill('Hold last line');
    await expect.poll(async () => (await readSong())?.writingNote).toBe('Hold last line');
    const savedAt = (await readSong()).updatedAt;
    await page.waitForTimeout(1450);
    expect((await readSong()).updatedAt).toBe(savedAt);
    for (const name of ['Skriv', 'Struktur', 'Importer', 'Verktøy']) {
      const box = await tab(name).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    await tab('Skriv').focus();
    await page.keyboard.press('ArrowRight');
    await expect(tab('Struktur')).toHaveAttribute('aria-selected', 'true');
    await button('Flytt Refreng opp').click();
    await expect.poll(async () => (await readSong())?.lyrics.startsWith('[Chorus]')).toBe(true);
    await tab('Verktøy').click();
    await button('Åpne avansert redigering').click();
    const versions = button('Saved versions');
    await versions.click();
    await expect(versions).toHaveAttribute('aria-expanded', 'true');
    await button('Save a lyrics version').click();
    await expect(page.getByText('No saved versions yet.', { exact: true })).toHaveCount(0);
    await button('‹ Tilbake til sangteksten').click();
    await page.reload();
    await expect(note).toHaveValue('Hold last line');
    await expect(chorus).toHaveValue('Stay here with me');
    await button('Øv i Sing').click();
    await expect(page.getByTestId('sing-lyrics-canvas')).toBeVisible();
  });
}

test('imports Norwegian section headers and keeps notes attached to the right song', async ({ page }) => {
  await page.route('**/api/**', (route) =>
    route.fulfill({ status: 404, json: { error: 'Route not in this fixture' } })
  );
  await mockStudioAccess(page);
  await page.addInitScript(() => {
    if (!localStorage.getItem('@lyricflow_songs'))
      localStorage.setItem(
        '@lyricflow_songs',
        JSON.stringify([
          {
            id: 'original',
            title: 'Første låt',
            genre: 'pop',
            lyrics: 'En original linje',
            sections: [],
            writingNote: 'Notat til den første låten',
            createdAt: 1,
            updatedAt: 1,
          },
        ])
      );
  });
  await page.goto('/lyrics');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Låtbibliotek').click();
  await button('Ny låt').click();
  await page.getByRole('textbox', { name: 'Låttittel', exact: true }).fill('Ny tekst');
  await page.getByRole('tab', { name: 'Importer', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Lim inn sangtekst', exact: true })
    .fill('[Vers 1]\nLyset er på\n\n[Refreng]\nVi går av her');
  await button('Legg til sangtekst').click();
  await expect(page.getByRole('textbox', { name: 'Sangtekst, Refreng', exact: true })).toHaveValue(
    'Vi går av her'
  );
  await page.getByRole('textbox', { name: 'Skrivenotat', exact: true }).fill('Ny idé');
  // Switching immediately must flush pending edits to the song being left.
  await button('Låtbibliotek').click();
  await button('Select song Første låt').click();
  await expect(page.getByRole('textbox', { name: 'Skrivenotat', exact: true })).toHaveValue(
    'Notat til den første låten'
  );
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('@lyricflow_songs')!));
  const imported = stored.find((song: { title: string }) => song.title === 'Ny tekst');
  expect(imported.writingNote).toBe('Ny idé');
  expect(imported.sections.map((section: { type: string }) => section.type)).toEqual(['verse', 'chorus']);
});

test('a first untitled paste survives rehearsal, reload and a later rename', async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 404, json: { error: 'Route not in this fixture' } }));
  await mockStudioAccess(page);
  await page.goto('/lyrics');
  const words = 'Fang første linje\nFør den forsvinner';
  const editor = page.getByRole('textbox', { name: 'Sangtekst, Vers 1', exact: true });
  await editor.fill(words);
  await expect(editor).toHaveValue(words);
  await page.getByRole('button', { name: 'Øv i Sing', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Uten tittel', exact: true })).toBeVisible();
  await expect(page.getByTestId('sing-lyrics-canvas').getByLabel('Fang første linje', { exact: true })).toBeVisible();
  await page.goto('/lyrics');
  await expect(editor).toHaveValue(words);
  await expect(page.getByTestId('lyrics-save-indicator')).toHaveText('Lagret lokalt');
  await page.getByRole('button', { name: 'Gi låten en tittel', exact: true }).click();
  await page.getByRole('textbox', { name: 'Låttittel', exact: true }).fill('Første linje');
  await page.getByRole('button', { name: 'Ferdig', exact: true }).click();
  await expect(page.getByTestId('lyrics-save-indicator')).toHaveText('Lagret lokalt');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Første linje', exact: true })).toBeVisible();
  await expect(editor).toHaveValue(words);
  await expect(page.getByTestId('lyrics-save-indicator')).toHaveText('Lagret lokalt');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('@lyricflow_songs')!));
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({ title: 'Første linje', lyrics: words });
});
