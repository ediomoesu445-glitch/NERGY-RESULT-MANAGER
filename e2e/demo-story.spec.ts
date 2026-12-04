import { expect, test, type Browser, type Page } from "@playwright/test";

// The demo story, end to end, through the real UI:
// teacher enters scores -> anomaly flagged -> submit -> HOD reviews -> Principal
// approves -> Admin publishes (decision E2) -> parent downloads the report card ->
// teacher's correction request shows in the audit log.
// It needs DEMO_MODE=true and the seeded demo (with its snapshot): it resets the demo
// data before and after, so it can run repeatedly without leaving changes behind.

const PASSWORD = process.env.SEED_DEMO_PASSWORD ?? "";
const SHEET = "/results/sheet_third_jss1a_mth"; // JSS1A Mathematics, Third Term
const STUDENT = "Aondona Akaahan"; // Maths totals 63 and 53 in earlier terms
const ACCOUNTS = {
  superAdmin: "superadmin@greenfield.demo",
  admin: "admin@greenfield.demo",
  teacher: "tunde.bakare@greenfield.demo", // JSS Mathematics
  hod: "ibrahim.musa@greenfield.demo", // HOD Sciences
  principal: "principal@greenfield.demo",
  parent: "efe.okpako@parent.greenfield.demo", // parent of Ese Okpako, JSS1A
};

test.skip(!PASSWORD, "Set SEED_DEMO_PASSWORD in .env to run the end-to-end test.");

/** A fresh browser context per role, signed in with email and password. */
async function signIn(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  // The URL changing is enough; the first dashboard render can be slow on the local database.
  await page.waitForURL(/\/(dashboard|portal)/, { waitUntil: "commit" });
  return page;
}

/** The open dialog: confirmations use role="dialog" or role="alertdialog". */
const dialogOf = (page: Page) => page.locator('[role="dialog"], [role="alertdialog"]');

/** Click a button, then the same-named button in the confirm dialog it opens. */
async function confirm(page: Page, name: string | RegExp) {
  await page.getByRole("button", { name }).first().click();
  await dialogOf(page).getByRole("button", { name }).click();
}

async function resetDemo(browser: Browser) {
  const page = await signIn(browser, ACCOUNTS.superAdmin);
  await page.goto("/setup/school");
  await confirm(page, "Reset demo data");
  await expect(page.getByText(/Demo data reset/)).toBeVisible({ timeout: 300_000 });
  await page.context().close();
}

test.beforeAll(async ({ browser }) => resetDemo(browser));
test.afterAll(async ({ browser }) => resetDemo(browser));

test("a result goes from score entry to the parent's report card, and a correction is audited", async ({ browser }) => {
  // Setup: the Admin returns the approved JSS1A Mathematics sheet so the teacher can work on it.
  const admin = await signIn(browser, ACCOUNTS.admin);
  await admin.goto(SHEET);
  await admin.getByRole("button", { name: "Return to teacher" }).click();
  await admin.getByLabel("Note to the teacher").fill("E2E: please re-check this sheet before publishing.");
  await admin.getByRole("button", { name: "Return sheet" }).click();
  await expect(admin.getByText("Returned to the teacher")).toBeVisible();

  // 1. The teacher enters full marks for a student who scored 63 and 53 before.
  const teacher = await signIn(browser, ACCOUNTS.teacher);
  await teacher.goto(SHEET);
  for (const [component, value] of [
    ["1st CA", "10"],
    ["2nd CA", "10"],
    ["Note/Assignment", "10"],
    ["Midterm Project", "10"],
    ["Examination", "60"],
  ]) {
    const cell = teacher.getByLabel(`${component} for ${STUDENT}`);
    await cell.fill(value);
    await cell.press("Tab");
  }
  // The grid's save status reads "Saved <time>" once the last change is stored.
  await expect(teacher.getByRole("status").filter({ hasText: /Saved \d{1,2}:\d{2}/ })).toBeVisible();

  // 2. Submitting runs the anomaly checks: the jump is flagged for the reviewer.
  await confirm(teacher, "Submit for review");
  await expect(teacher.getByText(/flagged for the reviewer/)).toBeVisible();

  // 3. The HOD settles the flag, then marks the sheet reviewed.
  const hod = await signIn(browser, ACCOUNTS.hod);
  await hod.goto(`${SHEET}?tab=flags`);
  await expect(hod.getByText(/unusual rise/)).toBeVisible();
  await hod.getByRole("button", { name: "Dismiss" }).first().click();
  await dialogOf(hod).getByRole("textbox").fill("Checked the script with the teacher: the marks are right.");
  await hod.getByRole("button", { name: "Dismiss flag" }).click();
  await expect(hod.getByText("Flag dismissed")).toBeVisible();
  await hod.goto(SHEET);
  await confirm(hod, "Mark as reviewed");
  await expect(hod.getByText(/mark as reviewed done/)).toBeVisible();

  // 4. The Principal approves.
  const principal = await signIn(browser, ACCOUNTS.principal);
  await principal.goto(SHEET);
  await confirm(principal, "Approve");
  await expect(principal.getByText(/approve done/)).toBeVisible();

  // 5. The Admin publishes the whole class (decision E2: publishing is the Admin's step).
  await admin.goto("/approvals");
  await confirm(admin, "Publish all 9");
  await expect(admin.getByText(/JSS1A: 9 sheets published/)).toBeVisible();

  // 6. A JSS1A parent downloads the Third Term report card.
  const parent = await signIn(browser, ACCOUNTS.parent);
  await parent.goto("/portal");
  const download = parent.getByRole("link", { name: "Download PDF" }).first();
  await expect(download).toBeVisible();
  const href = await download.getAttribute("href");
  expect(href).toContain("term_2025_third");
  const pdf = await parent.request.get(href!);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");

  // 7. The teacher asks to correct a published score.
  await teacher.goto(SHEET);
  await teacher.getByRole("button", { name: "Request correction" }).click();
  const dialog = dialogOf(teacher);
  await dialog.getByRole("combobox").first().click();
  await teacher.getByRole("option", { name: new RegExp(STUDENT) }).click();
  await dialog.getByLabel(/New value/).fill("58");
  await dialog.getByLabel("Reason").fill("Exam script re-marked: two marks were added twice.");
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(teacher.getByText("Correction sent to the Principal")).toBeVisible();

  // 8. The request is in the audit log.
  await admin.goto("/audit");
  await expect(admin.getByText(/requested a correction to Mathematics \(Examination\)/)).toBeVisible();
});
