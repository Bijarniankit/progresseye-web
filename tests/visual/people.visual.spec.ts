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

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.addInitScript((value) => {
    window.localStorage.setItem("theme", value);
  }, theme);
}

async function mockPeopleVisual(page: Page) {
  await page.addInitScript(() => {
    document.cookie = "pe_last_school_slug=heritage-academy; Path=/";
  });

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
            "people.staff.read",
            "people.staff.write",
            "people.student.read",
            "people.student.write",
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
    if (url.includes("/academic/years")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(SAMPLE_YEARS),
      });
    }
    if (url.includes("/academic/sections")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ id: "sec-1", displayName: "VIII-A" }]),
      });
    }
    if (url.includes("/people/staff")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: [
            {
              id: "st-1",
              firstName: "Meera",
              lastName: "Nair",
              designation: "Senior Teacher",
              department: "Science",
              employeeCode: "EMP-01",
              isActive: true,
              employmentType: "full_time",
              joiningDate: "2024-04-01",
            },
          ],
          total: 1,
        }),
      });
    }
    if (url.includes("/people/students/stu-1")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "stu-1",
          admissionNumber: "2026/0001",
          firstName: "Kabir",
          lastName: "Sharma",
          dateOfBirth: "2015-03-10",
          gender: "male",
          status: "active",
          photoStatus: "none",
          currentEnrollment: { sectionDisplayName: "VIII-A", rollNumber: 4 },
          createdAt: "2026-04-01T00:00:00.000Z",
          updatedAt: "2026-04-01T00:00:00.000Z",
          guardians: [],
          enrollments: [],
        }),
      });
    }
    if (url.includes("/people/students")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: [
            {
              id: "stu-1",
              admissionNumber: "2026/0001",
              firstName: "Kabir",
              lastName: "Sharma",
              dateOfBirth: "2015-03-10",
              gender: "male",
              status: "active",
              photoStatus: "none",
              currentEnrollment: { sectionDisplayName: "VIII-A", rollNumber: 4 },
            },
          ],
          total: 1,
        }),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
}

const ROUTES = [
  { name: "people-staff", path: "/people/staff", readyText: "Meera Nair" },
  { name: "people-students", path: "/people/students", readyText: "Kabir Sharma" },
  { name: "people-student-profile", path: "/people/students/stu-1", readyText: "2026/0001" },
] as const;

const VIEWPORTS = [
  { name: "360", width: 360, height: 800 },
  { name: "1280", width: 1280, height: 800 },
] as const;

test.describe("Phase 15b People Visual Baselines", () => {
  for (const route of ROUTES) {
    for (const vp of VIEWPORTS) {
      for (const theme of ["light", "dark"] as const) {
        test(`${route.name} ${vp.name} ${theme}`, async ({ page }) => {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await setTheme(page, theme);
          await mockPeopleVisual(page);
          await page.goto(route.path, { waitUntil: "networkidle" });
          await page.getByText(route.readyText).first().waitFor();
          await expect(page).toHaveScreenshot(`${route.name}-${vp.name}-${theme}.png`, {
            fullPage: false,
            animations: "disabled",
          });
        });
      }
    }
  }
});
