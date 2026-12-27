import { expect, type Page, test } from "@playwright/test";

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.addInitScript((value) => {
    window.localStorage.setItem("theme", value);
    document.cookie = "pe_last_school_slug=heritage-academy; Path=/";
  }, theme);
  await page.emulateMedia({ colorScheme: theme });
}

async function mockPhase16Visual(
  page: Page,
  options: {
    roles?: string[];
    permissions?: string[];
    conflictOnBulk?: boolean;
    studentCount?: number;
  } = {},
) {
  await page.clock.setFixedTime(new Date("2026-12-27T04:30:00.000Z"));
  const roles = options.roles ?? ["principal"];
  const permissions = options.permissions ?? [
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
  ];

  await page.route("**/api/v1/**", async (route) => {
    const url = route.request().url();
    const method = route.request().method();

    if (url.includes("/auth/refresh")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          accessToken: "mock-access-token",
          expiresIn: 900,
          user: {
            id: "u-visual",
            email: "visual@heritage.edu",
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
        body: JSON.stringify({ permissions, roles }),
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
            classTeacher: {
              id: "u-visual",
              firstName: "Priya",
              lastName: "Verma",
              isAvailable: true,
            },
          },
        ]),
      });
    }
    if (url.includes("/academic/subjects")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { id: "sub-1", name: "Mathematics", code: "MATH", isElective: false },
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
              id: "staff-1",
              userId: "u-visual",
              firstName: "Asha",
              lastName: "Rao",
              designation: "Teacher",
              department: "Math",
              isActive: true,
            },
          ],
          total: 1,
          page: 1,
          limit: 100,
        }),
      });
    }
    if (url.includes("/people/students")) {
      const count = options.studentCount ?? 2;
      const items =
        count > 2
          ? Array.from({ length: count }, (_, idx) => ({
              id: `stu-${idx + 1}`,
              admissionNumber: `2026/${String(idx + 1).padStart(4, "0")}`,
              firstName: `Student${idx + 1}`,
              lastName: "Test",
              status: "active",
            }))
          : [
              {
                id: "stu-1",
                admissionNumber: "2026/0001",
                firstName: "Aarav",
                lastName: "Sharma",
                status: "active",
              },
              {
                id: "stu-2",
                admissionNumber: "2026/0002",
                firstName: "Diya",
                lastName: "Verma",
                status: "active",
              },
            ];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items,
          total: items.length,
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
          { id: "per-1", name: "Period 1", startMinute: 540, endMinute: 585, sortOrder: 1 },
        ]),
      });
    }
    if (url.includes("/timetable/rooms")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { id: "room-1", name: "Room 101", building: ["Main"], capacity: 40, isActive: true },
        ]),
      });
    }
    if (url.includes("/timetable/slots")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "slot-1",
            sectionId: "44444444-4444-4444-8444-444444444001",
            sectionName: "A",
            className: "VIII",
            subjectId: "sub-1",
            subjectName: "Mathematics",
            subjectCode: "MATH",
            teacherStaffId: "staff-1",
            teacher: { firstName: "Asha", lastName: "Rao" },
            roomId: "room-1",
            roomName: ["Room 101"],
            periodId: "per-1",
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
    if (url.includes("/timetable/leaves")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "leave-1",
            staffName: "Asha Rao",
            status: "pending",
            startDate: "2026-05-01",
            endDate: "2026-05-02",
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
    if (url.includes("/attendance/records/bulk") && method === "POST" && options.conflictOnBulk) {
      return route.fulfill({
        status: 409,
        contentType: "application/problem+json",
        body: JSON.stringify({ code: "CONFLICT", status: 409, detail: "Version mismatch" }),
      });
    }
    if (url.includes("/attendance/records")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "rec-1",
            studentId: "stu-1",
            admissionNumber: "2026/0001",
            studentName: "Aarav Sharma",
            status: "absent",
            version: 2,
          },
        ]),
      });
    }
    if (url.includes("/attendance/reports/monthly")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            studentId: "stu-1",
            admissionNumber: "2026/0001",
            firstName: "Aarav",
            lastName: "Sharma",
            sectionId: "44444444-4444-4444-8444-444444444001",
            presentCount: 18,
            absentCount: 1,
            lateCount: 1,
            leaveCount: 0,
          },
        ]),
      });
    }
    if (url.includes("/attendance/reports/student")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          studentId: "stu-1",
          admissionNumber: "2026/0001",
          firstName: "Aarav",
          lastName: "Sharma",
          attendanceMode: "daily",
          entries: [
            { attendanceDate: "2026-12-01", status: "present", periodId: null },
            { attendanceDate: "2026-12-02", status: "absent", periodId: null },
            { attendanceDate: "2026-12-03", status: "late", periodId: null },
            { attendanceDate: "2026-12-04", status: "leave", periodId: null },
          ],
        }),
      });
    }
    if (url.includes("/attendance/devices")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ id: "dev-1", name: "Main Gate RFID", hasSecondaryKey: false }]),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    });
  });
}

const VISUAL_PAIRS = [
  { name: "360-dark", width: 360, height: 800, theme: "dark" as const },
  { name: "1280-light", width: 1280, height: 800, theme: "light" as const },
];

for (const vp of VISUAL_PAIRS) {
  test(`timetable tabs visual ${vp.name}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await setTheme(page, vp.theme);
    await mockPhase16Visual(page);

    await page.goto("/timetable");
    await expect(page.getByText("Mathematics")).toBeVisible();
    await expect(page).toHaveScreenshot(`timetable-schedule-${vp.name}.png`, {
      animations: "disabled",
      fullPage: true,
    });

    await page.getByRole("tab", { name: "Leave & Substitutions" }).click();
    await expect(page.getByText("Asha Rao")).toBeVisible();
    await expect(page).toHaveScreenshot(`timetable-leaves-${vp.name}.png`, {
      animations: "disabled",
      fullPage: true,
    });

    await page.getByRole("tab", { name: "Periods & Rooms" }).click();
    await expect(page.getByText("Room 101")).toBeVisible();
    await expect(page).toHaveScreenshot(`timetable-setup-${vp.name}.png`, {
      animations: "disabled",
      fullPage: true,
    });
  });

  test(`attendance tabs visual ${vp.name}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await setTheme(page, vp.theme);
    await mockPhase16Visual(page);

    await page.goto("/attendance");
    await expect(page.getByRole("button", { name: "Aarav Sharma Present" })).toBeVisible();
    await expect(page).toHaveScreenshot(`attendance-mark-${vp.name}.png`, {
      animations: "disabled",
      fullPage: true,
    });

    await page.getByRole("tab", { name: "Student History" }).click();
    await expect(page.getByText("2026-12-01")).toBeVisible();
    await expect(page).toHaveScreenshot(`attendance-history-${vp.name}.png`, {
      animations: "disabled",
      fullPage: true,
    });

    await page.getByRole("tab", { name: "Monthly Reports" }).click();
    await expect(page.getByText("Aarav Sharma").first()).toBeVisible();
    await expect(page).toHaveScreenshot(`attendance-reports-${vp.name}.png`, {
      animations: "disabled",
      fullPage: true,
    });

    await page.getByRole("tab", { name: "Devices & Settings" }).click();
    await expect(page.getByText("Main Gate RFID")).toBeVisible();
    await expect(page).toHaveScreenshot(`attendance-devices-${vp.name}.png`, {
      animations: "disabled",
      fullPage: true,
    });
  });

  test(`attendance family calendar visual ${vp.name}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await setTheme(page, vp.theme);
    await mockPhase16Visual(page, {
      roles: ["parent"],
      permissions: ["attendance.record.read", "people.student.read"],
    });

    await page.goto("/attendance");
    await page.locator("#family-month").fill("2026-12");
    await expect(page.getByLabel("Monthly attendance calendar")).toBeVisible();
    await expect(page).toHaveScreenshot(`attendance-family-calendar-${vp.name}.png`, {
      animations: "disabled",
      fullPage: true,
    });
  });

  test(`attendance 40 students bottom bar visual ${vp.name}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await setTheme(page, vp.theme);
    await mockPhase16Visual(page, { studentCount: 40 });

    await page.goto("/attendance");
    await expect(page.getByRole("button", { name: "Student40 Test Present" })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.getByRole("button", { name: "Student40 Test Present" }).click();
    await expect(page.getByText("1 unsaved")).toBeVisible();
    await expect(page).toHaveScreenshot(`attendance-40-students-${vp.name}.png`, {
      animations: "disabled",
      fullPage: false,
    });
  });

  test(`attendance unsaved and 409 conflict states visual ${vp.name}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await setTheme(page, vp.theme);
    await mockPhase16Visual(page, { conflictOnBulk: true });

    await page.goto("/attendance");
    await page.getByRole("button", { name: "Aarav Sharma Present" }).click();
    await expect(page.getByText("Not saved", { exact: true })).toBeVisible();
    await expect(page).toHaveScreenshot(`attendance-unsaved-${vp.name}.png`, {
      animations: "disabled",
      fullPage: true,
    });

    await page.getByRole("button", { name: "Save attendance" }).click();
    await expect(page.getByText("Attendance changed on the server")).toBeVisible();
    await expect(page).toHaveScreenshot(`attendance-conflict-${vp.name}.png`, {
      animations: "disabled",
      fullPage: true,
    });
  });
}
