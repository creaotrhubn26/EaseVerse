import { mockStudioAccess, skipStudioIntro } from './helpers/launch';
import { test, expect } from '@playwright/test';

// Isolated UI fixtures; service-level producer invitations are tested separately.
const song = {
  id: 'qa-sing-layout', title: 'Evening light — a deliberately long song title for rehearsal',
  lyrics: '[Verse]\nHold the tone\nLeave a little space\n\n[Chorus]\nStay here with me\nUntil the morning comes',
  sections: [], genre: 'pop', createdAt: 1, updatedAt: 1,
};
for (const viewport of [{width:320,height:568},{width:390,height:844},{width:768,height:900},{width:1440,height:900}]) {
  test(`loaded Sing keeps lyrics and controls separate at ${viewport.width}px`, async ({page}) => {
    await page.setViewportSize(viewport);
    await page.route('**/api/**', route => route.fulfill({status: 404, json: { error: 'Route not in this fixture' }}));
    await mockStudioAccess(page);
    await page.addInitScript(song => localStorage.setItem('@lyricflow_songs',JSON.stringify([song])), song);
    await page.goto('/');
    await skipStudioIntro(page);
    await expect(page.getByRole('heading',{name:song.title,exact:true})).toBeVisible();
    const preparation=page.getByRole('button',{name:'Før du synger',exact:true});
    await expect(preparation).toHaveAttribute('aria-expanded','false');
    await expect(page.getByTestId('sing-recording-status')).toContainText('Klar');
    await expect(page.getByText('Good',{exact:true})).toHaveCount(0);
    await page.screenshot({path:test.info().outputPath(`sing-overview-${viewport.width}.png`)});
    const record=page.getByTestId('record-button'), content=page.getByTestId('sing-content');
    const recordBox=await record.boundingBox(), contentBox=await content.boundingBox();
    expect(recordBox).not.toBeNull(); expect(contentBox).not.toBeNull();
    if(viewport.width < 900) expect(recordBox!.y).toBeGreaterThanOrEqual(contentBox!.y+contentBox!.height);
    else expect(recordBox!.y).toBeGreaterThan((await page.getByTestId('sing-lyrics-canvas').boundingBox())!.y);
    expect(recordBox!.y+recordBox!.height).toBeLessThan(viewport.height);
    expect(recordBox!.x).toBeGreaterThanOrEqual(0);
    expect(recordBox!.x+recordBox!.width).toBeLessThanOrEqual(viewport.width);
    await preparation.focus(); await page.keyboard.press('Enter');
    await expect(preparation).toHaveAttribute('aria-expanded','true');
    for (const label of ['Oppvarming','Finn fokus','Timing med EasePocket']) {
      const button=page.getByRole('button',{name:label,exact:true});
      await button.scrollIntoViewIfNeeded(); await expect(button).toBeVisible();
      const bounds=await button.boundingBox();expect(bounds!.height).toBeGreaterThanOrEqual(44);
      expect(bounds!.x).toBeGreaterThanOrEqual(0);expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(viewport.width);
    }
    await preparation.scrollIntoViewIfNeeded();await preparation.click();
    const canvas=page.getByTestId('sing-lyrics-canvas');await canvas.scrollIntoViewIfNeeded();
    await expect(canvas.getByLabel('Until the morning comes',{exact:true})).toHaveCount(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await page.screenshot({path:test.info().outputPath(`sing-${viewport.width}.png`)});
    await page.getByRole('button',{name:'Neste linje',exact:true}).click();
    await expect(page.getByText('Linje 2 av 4',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Velg låtdel',exact:true}).click();
    await page.getByRole('button',{name:'Chorus',exact:true}).click();
    await expect(page.getByText('Linje 3 av 4',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'4 slag',exact:true}).click();
    await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('@lyricflow_settings')||'{}').countIn)).toBe(4);
    const warmup=page.getByRole('button',{name:'Spill oppvarming',exact:true});
    await warmup.click();
    await expect(page.getByRole('button',{name:'Stopp oppvarming',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Stopp oppvarming',exact:true}).click();
    await expect(warmup).toBeVisible();
    const edit=page.getByTestId('inline-edit-button');await edit.scrollIntoViewIfNeeded();await edit.click();
    await expect(page.getByRole('button',{name:'Save lyrics',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Cancel',exact:true}).click();
    await page.getByRole('button',{name:'Bytt låt',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Select Song',exact:true})).toBeVisible();
  });
}

test('first-use welcome opens a real vocal memo and stores a cue in its session', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.route('**/api/**', route => route.fulfill({status: 404, json: { error: 'Route not in this fixture' }}));
  await mockStudioAccess(page);
  await page.addInitScript(() => localStorage.setItem('@lyricflow_settings', JSON.stringify({ countIn:0, cloudAnalysisEnabled:false })));
  await page.goto('/');
  await skipStudioIntro(page);
  await expect(page.getByRole('heading',{name:'En melodi i hodet?',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Slik åpner du invitasjonen'}).click();
  await expect(page.getByText(/Logg inn med e-postadressen/)).toBeVisible();
  await page.getByRole('button',{name:'Ta opp en vokalidé',exact:true}).click();
  await expect(page.getByRole('heading',{name:/^Vokalidé/})).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sett opptak på pause', exact: true })).toBeDisabled();
  await expect(page.getByTestId('stop-button')).toHaveCount(0);
  await page.getByTestId('record-button').click();
  await expect(page.getByTestId('stop-button')).toBeEnabled();
  await expect(page.getByText('0:01',{exact:true})).toBeVisible({timeout:15000});
  await page.getByRole('button',{name:'Legg til markør',exact:true}).click();
  await expect(page.getByText('0:03',{exact:true})).toBeVisible({timeout:15000});
  await page.getByTestId('stop-button').click();
  await expect(page.getByRole('heading',{name:'Session Review',exact:true})).toBeVisible();
  const cue = page.getByRole('button',{name:/Hopp til markør 1/});
  await expect(cue).toBeEnabled();
  await cue.click();
  const session = await page.evaluate(()=>JSON.parse(localStorage.getItem('@lyricflow_sessions') || '[]')[0]);
  expect(session.markers).toHaveLength(1);
  expect(session.markers[0]).toBeGreaterThanOrEqual(1);
  expect(session.markers[0]).toBeLessThanOrEqual(session.duration);
});

test('the recording keeps the original song and markers when Lyrics selects another song', async ({page}) => {
  const first = { ...song, title:'First melody', lyrics:'Keep these words', genre:'jazz', bpm:96 };
  const other = { ...song, id:'other-song', title:'Other track', lyrics:'Different words', genre:'rock', bpm:119 };
  await page.route('**/api/**', route => route.fulfill({status: 404, json: { error: 'Route not in this fixture' }}));
  await mockStudioAccess(page);
  await page.addInitScript(songs => {
    localStorage.setItem('@lyricflow_songs', JSON.stringify(songs));
    localStorage.setItem('@lyricflow_settings', JSON.stringify({ countIn:0, cloudAnalysisEnabled:false }));
  }, [first, other]);
  await page.goto('/');
  await skipStudioIntro(page);
  await page.getByTestId('record-button').click();
  await expect(page.getByTestId('stop-button')).toBeEnabled();
  await page.getByRole('button',{name:'Legg til markør'}).click();
  await page.getByRole('tab',{name:'Lyrics tab'}).click();
  await page.getByRole('button',{name:'Låtbibliotek',exact:true}).click();
  await page.getByRole('button',{name:'Select song Other track',exact:true}).click();
  await page.getByRole('tab',{name:'Sing tab',exact:true}).click();
  await expect(page.getByRole('heading',{name:first.title,exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(() => JSON.parse(localStorage.getItem('@easeverse_draft_session_v1') || '{}')), {timeout:12000}).toMatchObject({
    songId:first.id, lyrics:first.lyrics, bpm:first.bpm, genre:first.genre, markers:[expect.any(Number)],
  });
  await page.getByTestId('stop-button').click();
  await expect(page.getByRole('heading',{name:'Session Review',exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(() => JSON.parse(localStorage.getItem('@lyricflow_sessions') || '[]')[0])).toMatchObject({
    songId:first.id, title:first.title + ' - Take', lyrics:first.lyrics, bpm:first.bpm, genre:first.genre, markers:[expect.any(Number)],
  });
});
