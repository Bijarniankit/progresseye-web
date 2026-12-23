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

async function mockPeopleE2e(page: Page, options?: { permissions?: string[]; roles?: string[] }) {
  const permissions = options?.permissions ?? [
    "academic.year.manage",
    "academic.class.read",
    "people.staff.read",
    "people.staff.write",
    "people.student.read",
    "people.student.write",
  ];
  const roles = options?.roles ?? ["principal"];
  let photoStatus: "none" | "pending" | "ready" = "none";
  let pendingReads = 0;

  await page.addInitScript(() => {
    document.cookie = "pe_last_school_slug=heritage-academy; Path=/";
  });

  await page.route("https://minio.local/**", async (route) => {
    return route.fulfill({ status: 204, body: "" });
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
        body: JSON.stringify({ permissions, roles }),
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
              employmentType: permissions.includes("people.staff.write") ? "full_time" : null,
              joiningDate: permissions.includes("people.staff.write") ? "2024-04-01" : null,
            },
          ],
          total: 1,
          page: 1,
          limit: 20,
        }),
      });
    }
    if (url.includes("/people/students/stu-1/photo/upload-url") && method === "POST") {
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          intentId: "intent-1",
          url: "https://minio.local/upload",
          fields: { key: "photos/stu-1/raw" },
          maxSizeBytes: 5 * 1024 * 1024,
          expiresInSeconds: 300,
        }),
      });
    }
    if (url.includes("/people/students/stu-1/photo/confirm") && method === "POST") {
      photoStatus = "pending";
      pendingReads = 0;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ intentId: "intent-1", photoStatus: "pending" }),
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
      const currentStatus = photoStatus;
      if (photoStatus === "pending") {
        pendingReads += 1;
        if (pendingReads >= 3) {
          photoStatus = "ready";
        }
      }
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
          photoStatus: currentStatus,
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
              firstName: "Rohan",
              lastName: "Sharma",
              phone: null,
              email: null,
              relationship: "father",
              isPrimary: true,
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
          total: 40,
          page: 1,
          limit: 20,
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
        body: JSON.stringify([]),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
}

test.describe("Phase 15b People E2E", () => {
  test("hides write controls from read-only roles on staff and student directories", async ({
    page,
  }) => {
    await mockPeopleE2e(page, {
      permissions: ["people.staff.read", "people.student.read", "academic.class.read"],
      roles: ["teacher"],
    });

    await page.goto("/people/staff", { waitUntil: "networkidle" });
    await expect(page.getByText("Meera Nair")).toBeVisible();
    await expect(page.getByRole("button", { name: /Add staff/i })).toHaveCount(0);

    await page.goto("/people/students", { waitUntil: "networkidle" });
    await expect(page.getByText("Kabir Sharma")).toBeVisible();
    await expect(page.getByRole("button", { name: /Add student/i })).toHaveCount(0);
  });

  test("presigned photo upload transitions through processing to signed read URL", async ({
    page,
  }) => {
    await mockPeopleE2e(page);
    await page.goto("/people/students/stu-1", { waitUntil: "networkidle" });

    await page.getByRole("tab", { name: "Guardians" }).click();
    await expect(page.getByText(/Contact details restricted/i)).toBeVisible();

    await page.getByRole("tab", { name: "Photo" }).click();
    await page.getByLabel(/Upload photo/i).setInputFiles({
      name: "student.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
    });

    await expect(page.getByText(/Processing photo/i)).toBeVisible();
    await expect(page.getByRole("img", { name: "Kabir Sharma" })).toBeVisible({ timeout: 10000 });
  });

  test("has zero horizontal overflow, full top-bar title, and all four profile tabs visible at 360px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mockPeopleE2e(page, {
      permissions: [
        "academic.year.manage",
        "academic.class.read",
        "people.staff.read",
        "people.staff.write",
        "people.student.read",
        "people.student.write",
      ],
      roles: ["principal", "parent"],
    });

    for (const route of [
      "/academic/years",
      "/academic/classes",
      "/academic/subjects",
      "/people/staff",
      "/people/students",
      "/people/students/stu-1",
      "/people/parent-requests",
      "/people/import",
      "/people/link-child",
    ]) {
      await page.goto(route, { waitUntil: "networkidle" });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `Horizontal overflow on ${route} at 360px`).toBe(false);

      const headerTitleClipped = await page.evaluate(() => {
        const h1 = document.querySelector("header h1");
        if (!h1) return false;
        return h1.scrollWidth > h1.clientWidth + 1;
      });
      expect(headerTitleClipped, `Header h1 clipped on ${route} at 360px`).toBe(false);

      const yearSelect = page.getByLabel("Academic year", { exact: true });
      if ((await yearSelect.count()) > 0) {
        await expect(yearSelect).toHaveValue("11111111-1111-4111-8111-111111111001");
        const selectedText = await yearSelect.evaluate(
          (el: HTMLSelectElement) => el.selectedOptions[0]?.textContent ?? "",
        );
        expect(selectedText).toBe("26-27");
      }
    }

    await page.goto("/people/students/stu-1", { waitUntil: "networkidle" });
    for (const tabName of ["Overview", "Guardians", "Enrollments", "Photo"]) {
      const box = await page.getByRole("tab", { name: tabName }).boundingBox();
      expect(box, `Tab ${tabName} missing`).not.toBeNull();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
    }
  });

  test("hides Bulk Import from read-only teacher sidebar and shows access restricted on /people/import", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockPeopleE2e(page, {
      permissions: ["people.student.read", "academic.class.read"],
      roles: ["teacher"],
    });
    await page.goto("/people/import", { waitUntil: "networkidle" });
    await expect(page.getByText("Access restricted")).toBeVisible();
    await expect(page.getByRole("link", { name: /Bulk Import/i })).toHaveCount(0);
  });
});
