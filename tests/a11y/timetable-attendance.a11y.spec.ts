import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.addInitScript((chosen) => {
    window.localStorage.setItem("theme", chosen);
    document.cookie = "pe_last_school_slug=heritage-academy; Path=/";
  }, theme);
  await page.emulateMedia({ colorScheme: theme });
}

async function mockPhase16Routes(page: Page) {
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
            "people.student.read",
            "timetable.slot.read",
            "timetable.slot.write",
            "timetable.leave.request",
            "timetable.leave.approve",
            "attendance.record.read",
            "attendance.record.write",
            "attendance.override.manage",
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
        body: JSON.stringify([
          {
            id: "11111111-1111-4111-8111-111111111001",
            name: "AY 2026-27",
            startDate: "2026-04-01",
            endDate: "2027-03-31",
            isCurrent: true,
            createdAt: "2026-04-01T00:00:00.000Z",
            updatedAt: "2026-04-01T00:00:00.000Z",
          },
        ]),
      });
    }
    if (url.includes("/academic/sections")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "44444444-4444-4444-8444-444444444001",
            academicYearId: "11111111-1111-4111-8111-111111111001",
            academicYearName: "AY 2026-27",
            classId: "33333333-3333-4333-8333-333333333001",
            className: "VIII",
            name: "A",
            displayName: "VIII-A",
            capacity: 40,
            classTeacher: null,
            createdAt: "2026-04-01T00:00:00.000Z",
            updatedAt: "2026-04-01T00:00:00.000Z",
          },
        ]),
      });
    }
    if (url.includes("/academic/subjects")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "66666666-6666-4666-8666-666666666001",
            name: "Mathematics",
            code: "MATH",
            isElective: false,
            createdAt: "2026-04-01T00:00:00.000Z",
            updatedAt: "2026-04-01T00:00:00.000Z",
          },
        ]),
      });
    }
    if (url.includes("/people/staff")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: [
            {
              id: "55555555-5555-4555-8555-555555555001",
              firstName: "Asha",
              lastName: "Rao",
              designation: "Teacher",
              department: "Math",
              isActive: true,
              userId: null,
            },
          ],
          total: 1,
          page: 1,
          limit: 100,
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
              id: "77777777-7777-4777-8777-777777777001",
              admissionNumber: "2026/0001",
              firstName: "Aarav",
              lastName: "Sharma",
              status: "active",
            },
          ],
          total: 1,
          page: 1,
          limit: 100,
        }),
      });
    }
    if (url.includes("/timetable/periods")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "88888888-8888-4888-8888-888888888001",
            name: "Period 1",
            startMinute: 540,
            endMinute: 585,
            sortOrder: 1,
          },
        ]),
      });
    }
    if (url.includes("/attendance/settings")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ attendanceMode: "daily" }),
      });
    }
    if (url.includes("/attendance/reports/student")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          studentId: "77777777-7777-4777-8777-777777777001",
          admissionNumber: "2026/0001",
          firstName: "Aarav",
          lastName: "Sharma",
          attendanceMode: "daily",
          entries: [],
        }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    });
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`timetable page passes axe in ${theme} mode`, async ({ page }) => {
    await setTheme(page, theme);
    await mockPhase16Routes(page);
    await page.goto("/timetable");
    await expect(page.getByRole("main").getByRole("heading", { name: "Timetable" })).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });

  test(`attendance page passes axe in ${theme} mode`, async ({ page }) => {
    await setTheme(page, theme);
    await mockPhase16Routes(page);
    await page.goto("/attendance");
    await expect(page.getByRole("main").getByRole("heading", { name: "Attendance" })).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
}
