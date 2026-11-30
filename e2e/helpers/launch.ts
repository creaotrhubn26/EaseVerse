import type { Page } from '@playwright/test';

export async function enterGuestStudio(page: Page) {
  await page.getByRole('button', { name: 'Skip intro', exact: true }).click();
  await page.getByRole('button', { name: 'Fortsett uten innlogging', exact: true }).click();
}
