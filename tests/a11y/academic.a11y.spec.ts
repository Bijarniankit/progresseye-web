import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const SAMPLE_YEARS = [
  {
    id: "11111111-1111-4111-8111-111111111001",
    name: "AY 2026-27",
    startDate: "2026-04-01",
    endDate: "2027-03-31",
    isCurrent: true,
    createdAt: "2026-04-01T00:00:00.000Z",
    updatedAt: "2026-04-01T00:00:00.000Z",
  },
];

const SAMPLE_TERMS = [
  {
    id: "22222222-2222-4222-8222-222222222001",
    academicYearId: "11111111-1111-4111-8111-111111111001",
    name: "Term 1",
    startDate: "2026-04-01",
    endDate: "2026-09-30",
    sortOrder: 1,
    createdAt: "2026-04-01T00:00:00.000Z",
    updatedAt: "2026-04-01T00:00:00.000Z",
  },
];

const SAMPLE_CLASSES = [
  {
    id: "33333333-3333-4333-8333-333333333001",
    name: "VIII",
    code: "8",
    sortOrder: 8,
    createdAt: "2026-04-01T00:00:00.000Z",
    updatedAt: "2026-04-01T00:00:00.000Z",
  },
];

const SAMPLE_SECTIONS = [
  {
    id: "44444444-4444-4444-8444-444444444001",
    academicYearId: "11111111-1111-4111-8111-111111111001",
    academicYearName: "AY 2026-27",
    classId: "33333333-3333-4333-8333-333333333001",
    className: "VIII",
    name: "A",
    displayName: "VIII-A",
    capacity: 40,
    classTeacher: {
      id: "55555555-5555-4555-8555-555555555001",
      firstName: "Ravi",
      lastName: "Kumar",
      isAvailable: false,
      unavailableReason: "inactive",
    },
    createdAt: "2026-04-01T00:00:00.000Z",
    updatedAt: "2026-04-01T00:00:00.000Z",
  },
];

const SAMPLE_SUBJECTS = [
  {
    id: "66666666-6666-4666-8666-666666666001",
    name: "Mathematics",
    code: "MATH",
    isElective: false,
    createdAt: "2026-04-01T00:00:00.000Z",
    updatedAt: "2026-04-01T00:00:00.000Z",
  },
];

const SAMPLE_LINKS = [
  {
    id: "77777777-7777-4777-8777-777777777001",
    sectionId: "44444444-4444-4444-8444-444444444001",
    subjectId: "66666666-6666-4666-8666-666666666001",
    subjectName: "Mathematics",
    subjectCode: "MATH",
    isElective: false,
    teacher: {
      id: "55555555-5555-4555-8555-555555555002",
      firstName: "Ananya",
      lastName: "Sharma",
      isAvailable: true,
      unavailableReason: null,
    },
    createdAt: "2026-04-01T00:00:00.000Z",
    updatedAt: "2026-04-01T00:00:00.000Z",
  },
];

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.addInitScript((chosen) => {
    window.localStorage.setItem("theme", chosen);
    document.cookie = "pe_last_school_slug=heritage-academy; Path=/";
  }, theme);
  await page.emulateMedia({ colorScheme: theme });
}

async function mockAcademicRoutes(page: Page) {
  await page.route("**/api/v1/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/auth/refresh")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          accessToken: "mock-access-token",
          expiresIn: 900,
          user: {
            id: "u-principal",
            email: "principal@heritage.edu",
            firstName: "Priya",
            lastName: "Verma",
            roles: ["principal"],
            isTwoFactorEnabled: true,
          },
        }),
      });
    }
    if (url.includes("/identity/users/me/effective-permissions")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          permissions: [
            "academic.year.manage",
            "academic.class.read",
            "academic.class.write",
            "identity.role.read",
          ],
          roles: ["principal"],
        }),
      });
    }
    if (url.includes("/identity/features/enabled")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ enabledFeatures: [] }),
      });
    }
    if (url.includes("/academic/years") && url.includes("/terms")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(SAMPLE_TERMS),
      });
    }
    if (url.includes("/academic/years")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(SAMPLE_YEARS),
      });
    }
    if (url.includes("/academic/classes")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(SAMPLE_CLASSES),
      });
    }
    if (url.includes("/academic/sections") && url.includes("/subjects")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(SAMPLE_LINKS),
      });
    }
    if (url.includes("/academic/sections")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(SAMPLE_SECTIONS),
      });
    }
    if (url.includes("/academic/subjects")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(SAMPLE_SUBJECTS),
      });
    }
    if (url.includes("/academic/teachers")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "55555555-5555-4555-8555-555555555002",
            firstName: "Ananya",
            lastName: "Sharma",
            email: "ananya@heritage.edu",
          },
        ]),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
}

async function assertNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(results.violations).toEqual([]);
}

test.describe("Phase 15a Academic Routes — Accessibility (Light & Dark)", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`/academic/years passes axe in ${theme} mode`, async ({ page }) => {
      await setTheme(page, theme);
      await mockAcademicRoutes(page);
      await page.goto("/academic/years", { waitUntil: "networkidle" });
      await page.getByRole("heading", { name: "Academic years & terms" }).waitFor();
      await assertNoAxeViolations(page);
    });

    test(`/academic/classes passes axe in ${theme} mode`, async ({ page }) => {
      await setTheme(page, theme);
      await mockAcademicRoutes(page);
      await page.goto("/academic/classes", { waitUntil: "networkidle" });
      await page.getByText("VIII-A", { exact: true }).waitFor();
      await assertNoAxeViolations(page);
    });

    test(`/academic/subjects passes axe in ${theme} mode`, async ({ page }) => {
      await setTheme(page, theme);
      await mockAcademicRoutes(page);
      await page.goto("/academic/subjects", { waitUntil: "networkidle" });
      await page.getByText("MATH · Core").waitFor();
      await assertNoAxeViolations(page);
    });

    test(`/academic/years Add academic year dialog passes axe in ${theme} mode`, async ({
      page,
    }) => {
      await setTheme(page, theme);
      await mockAcademicRoutes(page);
      await page.goto("/academic/years", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /Add academic year/i }).click();
      await page.getByRole("dialog").waitFor();
      await assertNoAxeViolations(page);
    });

    test(`/academic/classes Add section dialog passes axe in ${theme} mode`, async ({ page }) => {
      await setTheme(page, theme);
      await mockAcademicRoutes(page);
      await page.goto("/academic/classes", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /Add section/i }).click();
      await page.getByRole("dialog").waitFor();
      await assertNoAxeViolations(page);
    });

    test(`/academic/subjects Add subject dialog passes axe in ${theme} mode`, async ({ page }) => {
      await setTheme(page, theme);
      await mockAcademicRoutes(page);
      await page.goto("/academic/subjects", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /Add subject/i }).click();
      await page.getByRole("dialog").waitFor();
      await assertNoAxeViolations(page);
    });
  }
});
