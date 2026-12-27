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
  await page.clock.setFixedTime(new Date("2026-12-27T04:30:00.000Z"));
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
    if (url.includes("/timetable/slots")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "99999999-9999-4999-8999-999999999001",
            sectionId: "44444444-4444-4444-8444-444444444001",
            sectionName: "A",
            className: "VIII",
            subjectId: "66666666-6666-4666-8666-666666666001",
            subjectName: "Mathematics",
            subjectCode: "MATH",
            teacherStaffId: "55555555-5555-4555-8555-555555555001",
            teacher: { firstName: "Asha", lastName: "Rao" },
            roomId: null,
            roomName: [],
            periodId: "88888888-8888-4888-8888-888888888001",
            periodName: "Period 1",
            startMinute: 540,
            endMinute: 585,
            dayOfWeek: 1,
            effectiveFrom: "2026-04-01",
            effectiveTo: "2027-03-31",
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
  test(`timetable all tabs and dialogs pass axe in ${theme} mode`, async ({ page }) => {
    await setTheme(page, theme);
    await mockPhase16Routes(page);
    await page.goto("/timetable");
    await expect(page.getByRole("main").getByRole("heading", { name: "Timetable" })).toBeVisible();

    // Schedule tab
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    // Add Slot dialog
    await page.getByRole("button", { name: "Add slot" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "Cancel" }).click();

    // Leave & Substitutions tab + Request Leave dialog
    await page.getByRole("tab", { name: "Leave & Substitutions" }).click();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "Request leave" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "Cancel" }).click();

    // Periods & Rooms tab + Add Period dialog
    await page.getByRole("tab", { name: "Periods & Rooms" }).click();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "Add period" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

  test(`attendance all tabs and dialogs pass axe in ${theme} mode`, async ({ page }) => {
    await setTheme(page, theme);
    await mockPhase16Routes(page);
    await page.goto("/attendance");
    await expect(page.getByRole("main").getByRole("heading", { name: "Attendance" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Aarav Sharma Present" })).toBeVisible();

    // Mark Attendance tab
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    // Student History tab
    await page.getByRole("tab", { name: "Student History" }).click();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    // Monthly Reports tab
    await page.getByRole("tab", { name: "Monthly Reports" }).click();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    // Devices & Settings tab + Register Device dialog
    await page.getByRole("tab", { name: "Devices & Settings" }).click();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "Register device" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
