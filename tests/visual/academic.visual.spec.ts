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

async function setupMockAcademic(page: Page, theme: "light" | "dark") {
  await page.addInitScript((chosen) => {
    window.localStorage.setItem("theme", chosen);
    document.cookie = "pe_last_school_slug=heritage-academy; Path=/";
  }, theme);
  await page.emulateMedia({ colorScheme: theme });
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
          permissions: ["academic.year.manage", "academic.class.read", "academic.class.write"],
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
        body: JSON.stringify([]),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
}

const ROUTES = [
  { path: "/academic/years", slug: "academic-years", marker: "AY 2026-27" },
  { path: "/academic/classes", slug: "academic-classes", marker: "VIII-A" },
  { path: "/academic/subjects", slug: "academic-subjects", marker: "MATH · Core" },
] as const;

const VIEWPORTS = [
  { name: "360", width: 360, height: 800 },
  { name: "1280", width: 1280, height: 800 },
] as const;

test.describe("Phase 15a Academic Screens — Visual Baselines", () => {
  for (const vp of VIEWPORTS) {
    for (const theme of ["light", "dark"] as const) {
      for (const r of ROUTES) {
        test(`${r.slug} ${vp.name}px ${theme}`, async ({ page }) => {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await setupMockAcademic(page, theme);
          await page.goto(r.path, { waitUntil: "networkidle" });
          await page.locator("main").getByText(r.marker, { exact: true }).waitFor();
          await expect(page).toHaveScreenshot(`${r.slug}-${vp.name}-${theme}.png`, {
            fullPage: false,
            animations: "disabled",
          });
        });
      }
    }
  }
});
