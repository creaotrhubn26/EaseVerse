import { expect, test, type Page } from '@playwright/test';
import { mockStudioAccess, skipStudioIntro } from './helpers/launch';

const songs = [
  {
    id: 'entry-nordlys',
    title: 'Nordlys',
    soundRoomProjectId: 'prj_entry',
    lyrics: 'Kom hjem\nIgjen',
    bpm: 90,
    genre: 'pop',
    sections: [],
    createdAt: 1,
    updatedAt: 3,
  },
  {
    id: 'entry-bygater',
    title: 'Bygater',
    lyrics: 'Langs veien',
    genre: 'jazz',
    sections: [],
    createdAt: 1,
    updatedAt: 1,
  },
];
const button = (p: Page, name: string) =>
  p.getByRole('button', { name, exact: true });
const heading = (p: Page, name: string) =>
  p.getByRole('heading', { name, exact: true });
async function enter(
  page: Page,
  library = false,
  projectRole: 'producer' | 'vocalist' = 'vocalist',
  hasProject = true
) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/**', (route) => {
    const endpoint = new URL(route.request().url()).pathname;
    if (endpoint === '/api/changelog')
      return route.fulfill({
        json: {
          entries: [
            {
              id: 7,
              title: 'Prøvenyhet',
              body: 'En lokal endring for testen',
              tag: 'studio',
              publishedAt: '2026-11-30',
            },
          ],
        },
      });
    if (endpoint === '/api/projects')
      return route.fulfill({
        json: {
          projects: !hasProject
            ? []
            : [
                {
                  id: 'prj_entry',
                  name: 'Studio nord',
                  role: projectRole,
                  memberCount: 1,
                },
              ],
        },
      });
    if (endpoint === '/api/projects/detail')
      return route.fulfill({
        json: {
          project: { id: 'prj_entry', name: 'Studio nord' },
          members: [],
          viewerRole: projectRole,
          coverUrl: null,
        },
      });
    if (endpoint === '/api/sound-room/auditions')
      return route.fulfill({ json: { auditions: [] } });
    return route.fulfill({
      status: 404,
      json: { error: 'No data in this local test' },
    });
  });
  await mockStudioAccess(page, {
    role: projectRole === 'producer' ? 'producer' : 'artist',
    projectIds: hasProject ? ['prj_entry'] : [],
  });
  if (library)
    await page.addInitScript((seed) => {
      if (!localStorage.getItem('@lyricflow_songs'))
        localStorage.setItem('@lyricflow_songs', JSON.stringify(seed));
    }, songs);
  await page.goto('/');
  await skipStudioIntro(page);
  await expect(
    heading(page, library ? 'Nordlys' : 'En melodi i hodet?')
  ).toBeVisible();
}

test('empty Sing opens both ways to write or record, the empty selector, invitation steps and tools', async ({
  page,
}) => {
  await enter(page);
  const invite = button(page, 'Slik åpner du invitasjonen');
  await invite.click();
  await expect(page.getByText(/3\. Fortsett til Sound Room/)).toBeVisible();
  await invite.click();
  await expect(page.getByText(/3\. Fortsett til Sound Room/)).toHaveCount(0);
  await button(page, 'Åpne en lagret låt').click();
  await expect(page.getByText('No songs yet', { exact: true })).toBeVisible();
  await button(page, 'Close song picker').last().click();
  await expect(heading(page, 'Select Song')).toHaveCount(0);
  for (const [label, title] of [
    ['Auditions', 'Auditions'],
    ['Finn fokus', 'Mindfulness'],
    ['Oppvarming', 'Vocal Warm-Up'],
  ]) {
    await button(page, label).click();
    await expect(heading(page, title)).toBeVisible();
    await page.goBack();
    await expect(heading(page, 'En melodi i hodet?')).toBeVisible();
  }
  await button(page, 'Åpne Lyrics').click();
  await expect(page.getByRole('textbox', { name: 'Låttittel' })).toBeVisible();
  await page.getByRole('tab', { name: 'Sing tab' }).click();
  await button(page, 'Ta opp en vokalidé').click();
  await expect(page.getByRole('heading', { name: /^Vokalidé/ })).toBeVisible();
  await expect(page.getByTestId('sing-recording-status')).toContainText('Klar');
});

test('project song can play and stop its warm-up, change songs, open its tools and start a new memo', async ({
  page,
}) => {
  await enter(page, true);
  await button(page, 'Spill oppvarming').click();
  await expect(button(page, 'Stopp oppvarming')).toBeVisible();
  await button(page, 'Stopp oppvarming').click();
  await expect(button(page, 'Spill oppvarming')).toBeVisible();
  await button(page, 'Før du synger').click();
  for (const [label, title] of [
    ['Finn fokus', 'Mindfulness'],
    ['Timing med EasePocket', 'EasePocket'],
    ['Oppvarming', 'Vocal Warm-Up'],
  ]) {
    await button(page, label).click();
    await expect(heading(page, title)).toBeVisible();
    await page.goBack();
    await expect(heading(page, 'Nordlys')).toBeVisible();
  }
  await button(page, 'Auditions').click();
  await expect(heading(page, 'Auditions')).toBeVisible();
  await page.goBack();
  await button(page, 'Bytt låt').click();
  const search = page.getByRole('textbox', { name: 'Search songs' });
  await search.fill('ukjent');
  await expect(page.getByText('No songs match your search')).toBeVisible();
  await button(page, 'Clear search').click();
  await search.fill('byg');
  await button(page, 'Select song Bygater').click();
  await expect(heading(page, 'Bygater')).toBeVisible();
  await button(page, 'Ny vokalidé').click();
  await expect(page.getByRole('heading', { name: /^Vokalidé/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sett opptak på pause', exact: true })).toBeDisabled();
  await expect(page.getByTestId('stop-button')).toHaveCount(0);
});

test('warm-up opens all eight exercises, shows safety advice, and returns to the original song', async ({
  page,
}) => {
  await enter(page, true);
  await button(page, 'Før du synger').click();
  await button(page, 'Oppvarming').click();
  await button(page, 'Voice care and comfort').click();
  const external = page.getByRole('link', {
    name: 'Read voice care advice from NIDCD',
  });
  await expect(external).toBeVisible();
  const popup = page.waitForEvent('popup');
  await page
    .context()
    .route('https://www.nidcd.nih.gov/**', (route) =>
      route.fulfill({ body: 'Local external link destination' })
    );
  await external.click();
  const opened = await popup;
  await expect(opened).toHaveURL(
    'https://www.nidcd.nih.gov/health/taking-care-your-voice'
  );
  await opened.close();
  await button(page, 'Voice care and comfort').click();
  await expect(external).toHaveCount(0);
  for (const name of [
    'Body Release',
    'Diaphragm Breathing',
    'Gentle Humming',
    'Lip Trills',
    'Vocal Sirens',
    'Yawn-Sigh',
    'Vowel Warm-Up',
    'Tongue Twisters',
  ]) {
    await button(page, 'Start ' + name).click();
    await expect(page.getByText(name, { exact: true })).toBeVisible();
    await button(page, 'Close warm-up').click();
    await expect(heading(page, 'Nordlys')).toBeVisible();
    await button(page, 'Oppvarming').click();
  }
  await button(page, 'Go back').click();
  await expect(heading(page, 'Nordlys')).toBeVisible();
});

test('routine guidance, transcript, rhythm, volume, live timer, pausing and routine completion', async ({
  page,
}) => {
  await enter(page);
  await button(page, 'Oppvarming').click();
  await button(page, 'Begin warm-up').click();
  await expect(page.getByText('Body Release', { exact: true })).toBeVisible();
  const play = button(page, 'Spill lydveiledning'),
    pause = button(page, 'Pause lydveiledning');
  await play.click();
  await expect(pause).toBeVisible();
  await pause.click();
  await button(page, 'Start lydveiledningen på nytt').click();
  await expect(play).toBeVisible();
  const transcript = page.getByRole('button', {
    name: /Les veiledningsteksten/,
  });
  await transcript.click();
  await page.getByRole('button', { name: /Skjul veiledningsteksten/ }).click();
  const rhythm = page.getByRole('switch', { name: 'Rolig bakgrunnslyd' });
  await rhythm.click();
  await expect(rhythm).toBeChecked();
  const down = button(page, 'Senk musikkvolum'),
    up = button(page, 'Øk musikkvolum');
  const volume = async () => page.getByText(/^\d+ %$/).innerText();
  const original = await volume();
  await down.click();
  expect(await volume()).not.toBe(original);
  await up.click();
  await expect(page.getByText(original, { exact: true })).toBeVisible();
  // Read the displayed percentage as a singer would in order to stop at either limit.
  for (let i = 0; i < 10 && (await volume()) !== '40 %'; i++) await up.click();
  await expect(page.getByText('40 %', {exact:true})).toBeVisible();
  await expect(up).toBeDisabled();
  for (let i = 0; i < 10 && (await volume()) !== '0 %'; i++) await down.click();
  await expect(page.getByText('0 %', {exact:true})).toBeVisible();
  await expect(down).toBeDisabled();
  await up.click();
  await expect(page.getByText('5 %', {exact:true})).toBeVisible();
  await rhythm.click();
  await expect(rhythm).not.toBeChecked();
  await button(page, 'Start timer').click();
  await expect(button(page, 'Pause timer')).toBeVisible();
  await expect(page.getByText('0:59', { exact: true })).toBeVisible();
  await button(page, 'Pause timer').click();
  await expect(button(page, 'Start timer')).toBeVisible();
  await button(page, 'Previous exercise').click();
  await expect(button(page, 'Begin warm-up')).toBeVisible();
  await button(page, 'Start Tongue Twisters').click();
  await button(page, 'Previous exercise').click();
  await expect(page.getByText('Vowel Warm-Up', { exact: true })).toBeVisible();
  await button(page, 'Skip exercise').click();
  await expect(
    page.getByText('Tongue Twisters', { exact: true })
  ).toBeVisible();
  await button(page, 'Skip exercise').click();
  await expect(heading(page, 'All Done')).toBeVisible();
  await button(page, 'Ready to sing').click();
  await expect(heading(page, 'En melodi i hodet?')).toBeVisible();
});

test('studio setup opens the producer take destination instead of returning to Sing', async ({
  page,
}) => {
  await enter(page, false, 'producer');
  await page.getByRole('button', { name: /CreatorHub Review Console/ }).click();
  await expect(
    page.getByText('Pro Tools og Sound Room', { exact: true })
  ).toBeVisible();
  await page.goBack();
  await page.getByRole('button', { name: /Invite vocalist/ }).click();
  await expect(page.getByText('Projects', { exact: true })).toBeVisible();
  await page.goBack();
  await page.getByRole('button', { name: /første take/ }).click();
  await expect(page).toHaveURL(/\/projects\/prj_entry$/);
  await expect(
    page.getByRole('button', { name: 'Start live session' })
  ).toBeVisible();
});

test('artist setup asks for the microphone and shows both grant and denial without starting a take', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const native = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices
    );
    let deny = true;
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (constraints?.audio && deny) {
        deny = false;
        throw new DOMException('User denied microphone', 'NotAllowedError');
      }
      return native(constraints);
    };
  });
  await enter(page);
  const mic = page.getByRole('button', { name: /Allow microphone access/ });
  await mic.click();
  await expect(
    page.getByRole('alert').filter({ hasText: /mikrofon|microphone/i })
  ).toBeVisible();
  await mic.click();
  await expect(mic).toHaveCount(0);
  await expect(heading(page, 'En melodi i hodet?')).toBeVisible();
});

test('welcome notices and practice setup expand, navigate and stay dismissed', async ({
  page,
}) => {
  await enter(page);
  await button(page, "Show what's new").click();
  await expect(
    page.getByText('En lokal endring for testen', { exact: true })
  ).toBeVisible();
  await button(page, "Hide what's new").click();
  await expect(page.getByText('En lokal endring for testen')).toHaveCount(0);
  await button(page, "Dismiss what's new").click();
  await expect(button(page, "Show what's new")).toHaveCount(0);
  const setup = button(page, 'Practice setup');
  await setup.click();
  for (const name of [/Choose language/, /Choose accent goal/]) {
    await page.getByRole('button', { name }).click();
    await expect(heading(page, 'Min profil')).toBeVisible();
    await page.getByRole('tab', { name: 'Sing tab', exact: true }).click();
    if ((await setup.getAttribute('aria-expanded')) !== 'true')
      await setup.click();
  }
  await page.getByRole('button', { name: /Record your first take/ }).click();
  await expect(page.getByRole('heading', { name: /^Vokalidé/ })).toBeVisible();
  await button(page, 'Før du synger').click();
  await button(page, 'Show posture tips').click();
  await button(page, 'Hide posture tips').click();
  await button(page, 'Show posture tips').click();
  await button(page, 'Got it').click();
  await expect(button(page, 'Show posture tips')).toHaveCount(0);
  await button(page, 'Dismiss onboarding').first().click();
  await expect(setup).toHaveCount(0);
});

test('finishing the running timer unlocks Next Exercise and credits the finished exercise', async ({
  page,
}) => {
  await enter(page);
  await button(page, 'Oppvarming').click();
  await button(page, 'Start Tongue Twisters').click();
  await page.clock.install();
  await button(page, 'Start timer').click();
  for (let seconds = 59; seconds >= 0; seconds--) {
    await page.clock.runFor(1000);
    await expect(
      page
        .getByText('0:' + String(seconds).padStart(2, '0'), { exact: true })
        .first()
    ).toBeVisible();
  }
  await button(page, 'Next exercise').click();
  await expect(heading(page, 'All Done')).toBeVisible();
  await expect(page.getByText(/You completed 1 of 8 exercises/)).toBeVisible();
  await button(page, 'Ready to sing').click();
  await expect(heading(page, 'En melodi i hodet?')).toBeVisible();
});

test('a producer with no projects can open the first-project form and reach the take project selector', async ({
  page,
}) => {
  await enter(page, false, 'producer', false);
  await page.getByRole('button', { name: /Create your first project/ }).click();
  await expect(page.getByText('New project', { exact: true })).toBeVisible();
  await page.goBack();
  await page.getByRole('button', { name: /første take/ }).click();
  await expect(page.getByText('New project', { exact: true })).toBeVisible();
});
