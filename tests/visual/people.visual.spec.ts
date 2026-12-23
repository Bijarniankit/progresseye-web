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
  await page.emulateMedia({ colorScheme: theme });
}

async function mockPeopleVisual(
  page: Page,
  options?: { photoStatus?: "none" | "pending" | "ready"; roles?: string[] },
) {
  const photoStatus = options?.photoStatus ?? "none";
  const roles = options?.roles ?? ["principal", "parent"];

  await page.addInitScript(() => {
    document.cookie = "pe_last_school_slug=heritage-academy; Path=/";
  });

  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();

    if (url.includes("/auth/refresh")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          accessToken: "mock-access-token",
          expiresIn: 900,
          user: {
            id: "u-actor",
            email: "actor@heritage.edu",
            firstName: "Priya",
            lastName: "Verma",
            roles,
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
            "identity.user.read",
          ],
          roles,
        }),
      });
    }
    if (url.includes("/identity/users")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: [{ id: "u-parent", firstName: "Anjali", lastName: "Sharma" }],
          total: 1,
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
    if (url.includes("/people/students/stu-1/photo-url")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          signedUrl:
            "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
          expiresInSeconds: 300,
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
          photoStatus,
          currentEnrollment: { sectionDisplayName: "VIII-A", rollNumber: 4 },
          createdAt: "2026-04-01T00:00:00.000Z",
          updatedAt: "2026-04-01T00:00:00.000Z",
          guardians: [
            {
              id: "sg-1",
              guardianId: "g-1",
              firstName: "Rohan",
              lastName: "Sharma",
              phone: null,
              email: null,
              relationship: "father",
              isPrimary: true,
              hasPortalAccess: true,
            },
            {
              id: "sg-2",
              guardianId: "g-2",
              firstName: "Anjali",
              lastName: "Sharma",
              phone: "+919876500001",
              email: "anjali@example.com",
              relationship: "mother",
              isPrimary: false,
              hasPortalAccess: true,
            },
          ],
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
    if (url.includes("/people/parent-requests") && method === "POST") {
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          message:
            "If the details match an enrolled student, your request has been queued for review.",
        }),
      });
    }
    if (url.includes("/people/parent-requests")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "req-1",
            parentUserId: "u-parent",
            submittedAdmissionNumber: "2026/0001",
            submittedDateOfBirth: "2015-03-10",
            relationship: "mother",
            matchedStudentId: "stu-1",
            status: "pending",
            createdAt: "2026-04-01T00:00:00.000Z",
          },
        ]),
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

const ROUND1_PAIRS = [
  { name: "1280-light", width: 1280, height: 800, theme: "light" as const },
  { name: "360-dark", width: 360, height: 800, theme: "dark" as const },
];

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

  for (const pair of ROUND1_PAIRS) {
    test(`people-guardians ${pair.name}`, async ({ page }) => {
      await page.setViewportSize({ width: pair.width, height: pair.height });
      await setTheme(page, pair.theme);
      await mockPeopleVisual(page);
      await page.goto("/people/students/stu-1", { waitUntil: "networkidle" });
      await page.getByRole("tab", { name: "Guardians" }).click();
      await page.getByText(/Contact details restricted/i).waitFor();
      await expect(page).toHaveScreenshot(`people-guardians-${pair.name}.png`, {
        fullPage: false,
        animations: "disabled",
      });
    });

    test(`people-photo-processing ${pair.name}`, async ({ page }) => {
      await page.setViewportSize({ width: pair.width, height: pair.height });
      await setTheme(page, pair.theme);
      await mockPeopleVisual(page, { photoStatus: "pending" });
      await page.goto("/people/students/stu-1", { waitUntil: "networkidle" });
      await page.getByRole("tab", { name: "Photo" }).click();
      await page.getByText(/Processing photo/i).waitFor();
      await expect(page).toHaveScreenshot(`people-photo-processing-${pair.name}.png`, {
        fullPage: false,
        animations: "disabled",
      });
    });

    test(`people-photo-ready ${pair.name}`, async ({ page }) => {
      await page.setViewportSize({ width: pair.width, height: pair.height });
      await setTheme(page, pair.theme);
      await mockPeopleVisual(page, { photoStatus: "ready" });
      await page.goto("/people/students/stu-1", { waitUntil: "networkidle" });
      await page.getByRole("tab", { name: "Photo" }).click();
      await page.getByRole("img", { name: "Kabir Sharma" }).waitFor();
      await expect(page).toHaveScreenshot(`people-photo-ready-${pair.name}.png`, {
        fullPage: false,
        animations: "disabled",
      });
    });

    test(`people-link-child-submitted ${pair.name}`, async ({ page }) => {
      await page.setViewportSize({ width: pair.width, height: pair.height });
      await setTheme(page, pair.theme);
      await mockPeopleVisual(page, { roles: ["parent"] });
      await page.goto("/people/link-child", { waitUntil: "networkidle" });
      await page.getByLabel(/Admission number/i).fill("2026/0001");
      await page.getByLabel(/Date of birth/i).fill("2015-03-10");
      await page.getByLabel(/Relationship/i).selectOption("mother");
      await page.getByRole("button", { name: /Submit request/i }).click();
      await page.getByRole("status").waitFor();
      await expect(page).toHaveScreenshot(`people-link-child-submitted-${pair.name}.png`, {
        fullPage: false,
        animations: "disabled",
      });
    });

    test(`people-parent-requests ${pair.name}`, async ({ page }) => {
      await page.setViewportSize({ width: pair.width, height: pair.height });
      await setTheme(page, pair.theme);
      await mockPeopleVisual(page);
      await page.goto("/people/parent-requests", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Approve" }).waitFor();
      await expect(page).toHaveScreenshot(`people-parent-requests-${pair.name}.png`, {
        fullPage: false,
        animations: "disabled",
      });
    });
  }
});
