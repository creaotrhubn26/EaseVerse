import { expect, test, type Page } from "@playwright/test";

const path = "/sound-room/invite/inv_0123456789abcdef0123456789abcdef";
const artist = { id: "test-vocalist", name: "Alex", email: "alex@example.test" };
const profile = {
  name: "Alex", role: "Vokalist", email: artist.email, instrument: "", phone: "",
  bio: "", links: {}, avatarUrl: "", contributions: [], completed: false,
};

async function openInvitation(page: Page, signedIn: boolean) {
  await page.route("**/api/auth/session", route => route.fulfill({
    json: signedIn ? { authenticated: true, user: artist } : { authenticated: false },
  }));
  await page.goto(path);
  await page.getByRole("button", { name: "English", exact: true }).click();
}

test.use({ viewport: { width: 320, height: 690 } });

test("guest sees the Sound Room invitation with sign-in first and no private details", async ({ page }) => {
  let lookups = 0;
  await page.route("**/api/sound-room/invitation", route => {
    lookups++;
    return route.abort();
  });
  await openInvitation(page, false);
  await expect(page.getByRole("img", { name: "CreatorHub Norge" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sound Room invitation" })).toBeVisible();
  const signIn = page.getByRole("button", { name: "Continue with CreatorHub" });
  await expect(signIn).toBeInViewport();
  const openApp = page.getByRole("button", { name: "Open in the EaseVerse app" });
  await expect(openApp).toBeVisible();
  expect((await signIn.boundingBox())!.y).toBeLessThan((await openApp.boundingBox())!.y);
  expect(lookups).toBe(0);
  await expect(page.getByText(artist.email, { exact: false })).toHaveCount(0);
  await page.getByRole("button", { name: "Norsk", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Invitasjon til Sound Room" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("artist sees verified context, can edit optional details and save", async ({ page }) => {
  let submitted: typeof profile | undefined;
  await page.route("**/api/sound-room/invitation", route => {
    const body = route.request().postDataJSON();
    if (body.action === "complete") submitted = body.profile;
    return route.fulfill({ json: { projectTitle: "Lyset over Vika", profile, easeverseAccess: true,
      linked: body.action === "complete" ? { projectId: "prj_test", trackId: "track-test" } : null,
      completed: body.action === "complete" } });
  });
  await openInvitation(page, true);
  await expect(page.getByRole("heading", { name: "Lyset over Vika" })).toBeVisible();
  await expect(page.getByText("Vokalist", { exact: true })).toBeVisible();
  await expect(page.getByText("Invited email: alex@example.test", { exact: true })).toBeVisible();
  const save = page.getByRole("button", { name: "Save profile and continue" });
  await expect(save).toBeInViewport();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Alex Vår");
  const details = page.getByRole("button", { name: "More profile details (optional)" });
  await details.click();
  const instrument = page.getByRole("textbox", { name: "Instrument (optional)" });
  await instrument.fill("Vocal");
  await details.click();
  await expect(instrument).toHaveCount(0);
  await save.click();
  await expect(page.getByRole("heading", { name: "Your profile is saved" })).toBeVisible();
  expect(submitted).toMatchObject({ name: "Alex Vår", instrument: "Vocal", email: artist.email, role: "Vokalist" });
  await expect(page.getByRole("button", { name: "Open project" })).toBeVisible();
});

test("unavailable invitation shows account recovery and no editor or app link", async ({ page }) => {
  await page.route("**/api/sound-room/invitation", route => route.fulfill({
    status: 404, json: { error: "invitation_unavailable" },
  }));
  await openInvitation(page, true);
  await expect(page.getByRole("heading", { name: "Invitation unavailable" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch account" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open in the EaseVerse app" })).toHaveCount(0);
});
