import { expect, type Page, test } from "@playwright/test";

function buildFortyStudents() {
  return Array.from({ length: 40 }, (_, i) => ({
    id: `77777777-7777-4777-8777-${String(i + 1).padStart(12, "0")}`,
    admissionNumber: `2026/${String(i + 1).padStart(4, "0")}`,
    firstName: `Student${i + 1}`,
    lastName: "Test",
    status: "active",
  }));
}

async function mockPhase16E2ERoutes(
  page: Page,
  options: { roles?: string[]; permissions?: string[]; fortyStudents?: boolean } = {},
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
  const students = options.fortyStudents
    ? buildFortyStudents()
    : [
        {
          id: "77777777-7777-4777-8777-000000000001",
          admissionNumber: "2026/0001",
          firstName: "Aarav",
          lastName: "Sharma",
          status: "active",
        },
      ];

  await page.addInitScript(() => {
    document.cookie = "pe_last_school_slug=heritage-academy; Path=/";
  });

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
              id: "u-actor",
              firstName: "Priya",
              lastName: "Verma",
              isAvailable: true,
            },
          },
        ]),
      });
    }
    if (url.includes("/people/students")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: students, total: students.length, page: 1, limit: 100 }),
      });
    }
    if (url.includes("/attendance/settings")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ attendanceMode: "daily" }),
      });
    }
    if (url.includes("/attendance/records/bulk") && method === "POST") {
      const postBody = JSON.parse(route.request().postData() ?? "{}");
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          records: (postBody.entries ?? []).map((e: { studentId: string; status: string }) => ({
            studentId: e.studentId,
            status: e.status,
            version: 1,
          })),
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
    if (url.includes("/attendance/reports/student")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          studentId: students[0]?.id,
          admissionNumber: students[0]?.admissionNumber,
          firstName: students[0]?.firstName,
          lastName: students[0]?.lastName,
          attendanceMode: "daily",
          entries: [{ attendanceDate: "2026-12-05", status: "present", periodId: null }],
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

test.describe("Phase 16 timetable and attendance routes", () => {
  test("serve Cache-Control no-store and Referrer-Policy no-referrer headers", async ({
    request,
  }) => {
    for (const routePath of ["/timetable", "/attendance"]) {
      const res = await request.get(routePath);
      expect(res.status()).toBe(200);
      expect(res.headers()["cache-control"]).toContain("no-store");
      expect(res.headers()["referrer-policy"]).toBe("no-referrer");
    }
  });

  test("at 360x800 from dashboard: mark 40 students with absent & late and save in under 30s", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mockPhase16E2ERoutes(page, { fortyStudents: true });

    let savedEntries: Array<{ status: string }> = [];
    page.on("request", (req) => {
      if (req.url().includes("/attendance/records/bulk") && req.method() === "POST") {
        const parsed = JSON.parse(req.postData() ?? "{}") as {
          entries?: Array<{ status: string }>;
        };
        savedEntries = parsed.entries ?? [];
      }
    });

    await page.goto("/dashboard");
    await expect(page.getByRole("main")).toBeVisible();

    const startedAt = Date.now();
    let taps = 0;

    // Mobile drawer -> Attendance
    await page.getByRole("button", { name: /open navigation/i }).click();
    taps += 1;
    await page.getByRole("link", { name: "Attendance" }).click();
    taps += 1;

    await expect(page.getByRole("main").getByRole("heading", { name: "Attendance" })).toBeVisible();
    await expect(page.getByText("Student40 Test")).toBeVisible();

    // Mark all 40 present (1 tap), then 2 absent (2 taps), 1 late (1 tap), save (1 tap)
    await page.getByRole("button", { name: "Mark all present" }).click();
    taps += 1;
    await page.getByRole("button", { name: "Student1 Test Absent" }).click();
    taps += 1;
    await page.getByRole("button", { name: "Student2 Test Absent" }).click();
    taps += 1;
    await page.getByRole("button", { name: "Student3 Test Late" }).click();
    taps += 1;
    await page.getByRole("button", { name: "Save attendance" }).click();
    taps += 1;

    await expect(page.getByText("Attendance saved.")).toBeVisible();
    const elapsedMs = Date.now() - startedAt;

    console.log(`360x800 40-student attendance benchmark: elapsedMs=${elapsedMs}, taps=${taps}`);
    expect(elapsedMs).toBeLessThan(30_000);
    expect(savedEntries).toHaveLength(40);
    expect(savedEntries.filter((e) => e.status === "absent")).toHaveLength(2);
    expect(savedEntries.filter((e) => e.status === "late")).toHaveLength(1);
    expect(savedEntries.filter((e) => e.status === "present")).toHaveLength(37);
  });

  test("has zero horizontal page overflow/clipping at 360px on every tab of /timetable and /attendance", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mockPhase16E2ERoutes(page);

    await page.goto("/timetable");
    await expect(page.getByRole("main").getByRole("heading", { name: "Timetable" })).toBeVisible();
    for (const tabName of ["Schedule", "Leave & Substitutions", "Periods & Rooms"]) {
      const tabBtn = page.getByRole("tab", { name: tabName });
      const tabBox = await tabBtn.boundingBox();
      expect(tabBox, `Missing boundingBox on /timetable tab ${tabName}`).not.toBeNull();
      if (!tabBox) throw new Error(`Missing boundingBox on /timetable tab ${tabName}`);
      expect(tabBox.x + tabBox.width).toBeLessThanOrEqual(360);
      await tabBtn.click();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `Overflow detected on /timetable tab ${tabName}`).toBe(false);
    }

    await page.goto("/attendance");
    await expect(page.getByRole("main").getByRole("heading", { name: "Attendance" })).toBeVisible();
    for (const tabName of [
      "Mark Attendance",
      "Student History",
      "Monthly Reports",
      "Devices & Settings",
    ]) {
      const tabBtn = page.getByRole("tab", { name: tabName });
      const tabBox = await tabBtn.boundingBox();
      expect(tabBox, `Missing boundingBox on /attendance tab ${tabName}`).not.toBeNull();
      if (!tabBox) throw new Error(`Missing boundingBox on /attendance tab ${tabName}`);
      expect(tabBox.x + tabBox.width).toBeLessThanOrEqual(360);
      await tabBtn.click();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `Overflow detected on /attendance tab ${tabName}`).toBe(false);
    }
  });

  test("first tap does not move the tapped button and Save stays visible without covering the 40th student", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mockPhase16E2ERoutes(page, { fortyStudents: true });

    await page.goto("/attendance");
    const firstBtn = page.getByRole("button", { name: "Student1 Test Present" });
    await expect(firstBtn).toBeVisible();

    const beforeTap = await firstBtn.boundingBox();
    expect(beforeTap).not.toBeNull();
    await firstBtn.click();
    const afterTap = await firstBtn.boundingBox();
    expect(afterTap).not.toBeNull();
    if (!beforeTap || !afterTap) throw new Error("Missing button bounding box");
    expect(Math.abs(afterTap.y - beforeTap.y)).toBeLessThan(1);
    await expect(page.getByText("1 unsaved")).toBeVisible();

    const saveBar = page.getByTestId("attendance-save-bar");
    const saveBtn = saveBar.getByRole("button", { name: "Save attendance" });
    await expect(saveBtn).toBeVisible();

    // Scroll all the way to the bottom and confirm the 40th student sits cleanly above the fixed Save bar
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const lastStudentBtn = page.getByRole("button", { name: "Student40 Test Present" });
    await expect(lastStudentBtn).toBeVisible();
    const lastStudentBox = await lastStudentBtn.boundingBox();
    const saveBarBox = await saveBar.boundingBox();
    expect(lastStudentBox).not.toBeNull();
    expect(saveBarBox).not.toBeNull();
    if (!lastStudentBox || !saveBarBox) throw new Error("Missing bottom bounding box");
    expect(lastStudentBox.y + lastStudentBox.height).toBeLessThanOrEqual(saveBarBox.y + 1);
  });

  test("prompts before leaving on sidebar link click and browser Back when marks are unsaved", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockPhase16E2ERoutes(page);

    await page.goto("/dashboard");
    await expect(page.getByRole("main")).toBeVisible();
    await page.getByRole("link", { name: "Attendance" }).click();
    await expect(page.getByRole("main").getByRole("heading", { name: "Attendance" })).toBeVisible();

    // Mark Aarav Sharma Absent (unsaved)
    await page.getByRole("button", { name: "Aarav Sharma Absent" }).click();
    await expect(page.getByText("Not saved", { exact: true })).toBeVisible();

    // 1. Clicking sidebar link prompts before leaving; Stay keeps marks
    await page.getByRole("link", { name: "Timetable" }).click();
    await expect(page.getByRole("dialog")).toContainText("Unsaved attendance marks");
    await page.getByRole("button", { name: "Stay" }).click();
    await expect(page).toHaveURL(/\/attendance/);
    await expect(page.getByRole("button", { name: "Aarav Sharma Absent" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // 2. Pressing browser Back prompts before leaving; Stay keeps marks, Discard navigates back
    await page.goBack();
    await expect(page.getByRole("dialog")).toContainText("Unsaved attendance marks");
    await page.getByRole("button", { name: "Stay" }).click();
    await expect(page).toHaveURL(/\/attendance/);
    await expect(page.getByRole("button", { name: "Aarav Sharma Absent" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // 3. Clicking sidebar link and confirming Discard navigates away
    await page.getByRole("link", { name: "Timetable" }).click();
    await expect(page.getByRole("dialog")).toContainText("Unsaved attendance marks");
    await page.getByRole("button", { name: "Discard unsaved marks" }).click();
    await expect(page).toHaveURL(/\/timetable/);
  });
});
