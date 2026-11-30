import { mockStudioAccess, skipStudioIntro } from './helpers/launch';
import { expect, test } from '@playwright/test';

type RecordingProbe = {
  recorder?: MediaRecorder;
  events: Array<{ name: string; time: number }>;
  chunks: Blob[];
};

declare global {
  interface Window { easeVersePauseTest: RecordingProbe }
}

test.beforeEach(async ({ page }) => {
  await mockStudioAccess(page);
});

test('pausing and resuming excludes both paused intervals from the saved audio', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('@lyricflow_settings', JSON.stringify({ countIn: 0, cloudAnalysisEnabled: false }));
    const probe: RecordingProbe = { events: [], chunks: [] };
    window.easeVersePauseTest = probe;
    const BrowserRecorder = window.MediaRecorder;
    window.MediaRecorder = class extends BrowserRecorder {
      constructor(stream: MediaStream, options?: MediaRecorderOptions) {
        super(stream, options);
        probe.recorder = this;
        for (const name of ['start', 'pause', 'resume', 'stop']) {
          this.addEventListener(name, () => probe.events.push({ name, time: performance.now() }));
        }
        this.addEventListener('dataavailable', event => probe.chunks.push(event.data));
      }
    };
  });

  await page.goto('/');
  await skipStudioIntro(page);
  await page.getByRole('button', { name: 'Ta opp en vokalidé' }).click();
  await page.getByTestId('record-button').click();
  const pause = page.getByRole('button', { name: 'Sett opptak på pause', exact: true });
  const resume = page.getByRole('button', { name: 'Fortsett opptak', exact: true });
  const state = () => page.evaluate(() => window.easeVersePauseTest.recorder?.state);

  await expect.poll(state).toBe('recording');
  await page.waitForTimeout(2200);
  await pause.click();
  await expect.poll(state).toBe('paused');
  await page.waitForTimeout(2500);
  await resume.click();
  await expect.poll(state).toBe('recording');
  await page.waitForTimeout(2200);
  await pause.click();
  await expect.poll(state).toBe('paused');
  await page.waitForTimeout(1000);
  await page.getByTestId('stop-button').click();
  await expect(page.getByRole('heading', { name: 'Session Review', exact: true })).toBeVisible();

  const measured = await page.evaluate(async () => {
    const { chunks, events } = window.easeVersePauseTest;
    const context = new AudioContext();
    try {
      const pcm = await context.decodeAudioData(await new Blob(chunks).arrayBuffer());
      return { duration: pcm.duration, events };
    } finally {
      await context.close();
    }
  });
  expect(measured.events.map(event => event.name)).toEqual(['start', 'pause', 'resume', 'pause', 'stop']);
  const [start, firstPause, resumed, lastPause] = measured.events;
  const activeSeconds = (firstPause.time - start.time + lastPause.time - resumed.time) / 1000;
  expect(Math.abs(measured.duration - activeSeconds)).toBeLessThan(0.75);
});
