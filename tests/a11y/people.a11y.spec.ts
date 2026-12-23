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

const SAMPLE_STUDENT_DETAIL = {
  id: "stu-1",
  admissionNumber: "2026/0001",
  firstName: "Kabir",
  lastName: "Sharma",
  dateOfBirth: "2015-03-10",
  gender: "male",
  status: "active",
  photoStatus: "none",
  currentEnrollment: {
    id: "enr-1",
    studentId: "stu-1",
    academicYearId: "11111111-1111-4111-8111-111111111001",
    academicYearName: "AY 2026-27",
    sectionId: "sec-1",
    sectionDisplayName: "VIII-A",
    rollNumber: 4,
    status: "active",
    enrolledAt: "2026-04-01",
  },
  createdAt: "2026-04-01T00:00:00.000Z",
  updatedAt: "2026-04-01T00:00:00.000Z",
  guardians: [
    {
      id: "sg-1",
      guardianId: "g-1",
      firstName: "Anjali",
      lastName: "Sharma",
      phone: "+919876543210",
      email: "anjali@example.com",
      relationship: "mother",
      isPrimary: true,
      hasPortalAccess: true,
    },
  ],
  enrollments: [
    {
      id: "enr-1",
      studentId: "stu-1",
      academicYearId: "11111111-1111-4111-8111-111111111001",
      academicYearName: "AY 2026-27",
      sectionId: "sec-1",
      sectionDisplayName: "VIII-A",
      rollNumber: 4,
      status: "active",
      enrolledAt: "2026-04-01",
    },
  ],
};

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.addInitScript((value) => {
    window.localStorage.setItem("theme", value);
  }, theme);
}

async function mockPeopleRoutes(page: Page) {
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
          roles: ["principal", "parent"],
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
          page: 1,
          limit: 20,
        }),
      });
    }
    if (url.includes("/people/students/stu-1")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(SAMPLE_STUDENT_DETAIL),
      });
    }
    if (url.includes("/people/students")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: [SAMPLE_STUDENT_DETAIL],
          total: 1,
          page: 1,
          limit: 20,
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
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
}

async function assertNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(results.violations).toEqual([]);
}

test.describe("Phase 15b People Routes — Accessibility (Light & Dark)", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`/people/staff passes axe in ${theme} mode`, async ({ page }) => {
      await setTheme(page, theme);
      await mockPeopleRoutes(page);
      await page.goto("/people/staff", { waitUntil: "networkidle" });
      await page.getByText("Meera Nair").waitFor();
      await assertNoAxeViolations(page);
    });

    test(`/people/students passes axe in ${theme} mode`, async ({ page }) => {
      await setTheme(page, theme);
      await mockPeopleRoutes(page);
      await page.goto("/people/students", { waitUntil: "networkidle" });
      await page.getByText("Kabir Sharma").waitFor();
      await assertNoAxeViolations(page);
    });

    test(`/people/students/stu-1 passes axe in ${theme} mode`, async ({ page }) => {
      await setTheme(page, theme);
      await mockPeopleRoutes(page);
      await page.goto("/people/students/stu-1", { waitUntil: "networkidle" });
      await page.getByRole("heading", { name: "Kabir Sharma" }).waitFor();
      await assertNoAxeViolations(page);
    });

    test(`/people/parent-requests passes axe in ${theme} mode`, async ({ page }) => {
      await setTheme(page, theme);
      await mockPeopleRoutes(page);
      await page.goto("/people/parent-requests", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Approve" }).waitFor();
      await assertNoAxeViolations(page);
    });

    test(`/people/link-child passes axe in ${theme} mode`, async ({ page }) => {
      await setTheme(page, theme);
      await mockPeopleRoutes(page);
      await page.goto("/people/link-child", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Submit request" }).waitFor();
      await assertNoAxeViolations(page);
    });

    test(`/people/import passes axe in ${theme} mode`, async ({ page }) => {
      await setTheme(page, theme);
      await mockPeopleRoutes(page);
      await page.route("**/api/v1/imports/**", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ items: [], total: 0 }),
        }),
      );
      await page.goto("/people/import", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /Continue to column mapping/i }).waitFor();
      await assertNoAxeViolations(page);
    });
  }
});
