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
  {
    id: "11111111-1111-4111-8111-111111111002",
    name: "AY 2027-28",
    startDate: "2027-04-01",
    endDate: "2028-03-31",
    isCurrent: false,
    createdAt: "2026-04-01T00:00:00.000Z",
    updatedAt: "2026-04-01T00:00:00.000Z",
  },
];

async function mockAcademicE2e(page: Page, options?: { permissions?: string[]; roles?: string[] }) {
  const permissions = options?.permissions ?? [
    "academic.year.manage",
    "academic.class.read",
    "academic.class.write",
    "academic.subject.read",
    "academic.subject.write",
  ];
  const roles = options?.roles ?? ["principal"];
  let sectionReassigned = false;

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
          permissions,
          roles,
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
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    }
    if (url.includes("/academic/years/") && method === "DELETE") {
      return route.fulfill({
        status: 409,
        contentType: "application/problem+json",
        body: JSON.stringify({ code: "STRUCTURE_IN_USE", detail: "Active year cannot be deleted" }),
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
        body: JSON.stringify([
          {
            id: "33333333-3333-4333-8333-333333333001",
            name: "VIII",
            code: "8",
            sortOrder: 8,
            createdAt: "2026-04-01T00:00:00.000Z",
            updatedAt: "2026-04-01T00:00:00.000Z",
          },
        ]),
      });
    }
    if (url.includes("/academic/sections/") && url.includes("/subjects")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "77777777-7777-4777-8777-777777777001",
            sectionId: "44444444-4444-4444-8444-444444444001",
            subjectId: "66666666-6666-4666-8666-666666666001",
            subjectName: "Mathematics",
            subjectCode: "MATH",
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
        ]),
      });
    }
    if (url.includes("/academic/sections") && url.includes("/teacher") && method === "PUT") {
      sectionReassigned = true;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "44444444-4444-4444-8444-444444444001",
          academicYearId: SAMPLE_YEARS[0]!.id,
          academicYearName: "AY 2026-27",
          classId: "33333333-3333-4333-8333-333333333001",
          className: "VIII",
          name: "A",
          displayName: "VIII-A",
          capacity: 40,
          classTeacher: {
            id: "55555555-5555-4555-8555-555555555002",
            firstName: "Ananya",
            lastName: "Sharma",
            isAvailable: true,
            unavailableReason: null,
          },
          createdAt: "2026-04-01T00:00:00.000Z",
          updatedAt: "2026-04-01T00:00:00.000Z",
        }),
      });
    }
    if (url.includes("/academic/sections")) {
      const parsedUrl = new URL(url);
      const yearId = parsedUrl.searchParams.get("academicYearId");
      if (yearId === SAMPLE_YEARS[1]!.id) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              id: "44444444-4444-4444-8444-444444444002",
              academicYearId: SAMPLE_YEARS[1]!.id,
              academicYearName: "AY 2027-28",
              classId: "33333333-3333-4333-8333-333333333001",
              className: "IX",
              name: "B",
              displayName: "IX-B",
              capacity: 35,
              classTeacher: {
                id: "55555555-5555-4555-8555-555555555002",
                firstName: "Ananya",
                lastName: "Sharma",
                isAvailable: true,
                unavailableReason: null,
              },
              createdAt: "2026-04-01T00:00:00.000Z",
              updatedAt: "2026-04-01T00:00:00.000Z",
            },
          ]),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "44444444-4444-4444-8444-444444444001",
            academicYearId: SAMPLE_YEARS[0]!.id,
            academicYearName: "AY 2026-27",
            classId: "33333333-3333-4333-8333-333333333001",
            className: "VIII",
            name: "A",
            displayName: "VIII-A",
            capacity: 40,
            classTeacher: sectionReassigned
              ? {
                  id: "55555555-5555-4555-8555-555555555002",
                  firstName: "Ananya",
                  lastName: "Sharma",
                  isAvailable: true,
                  unavailableReason: null,
                }
              : {
                  id: "55555555-5555-4555-8555-555555555001",
                  firstName: "Ravi",
                  lastName: "Kumar",
                  isAvailable: false,
                  unavailableReason: "role_removed",
                },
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

test.describe("Phase 15a Academic Structure E2E", () => {
  test("renders shell year switcher, maps STRUCTURE_IN_USE, and allows reassigning unavailable teacher with zero console errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("409 (Conflict)")) {
        errors.push(msg.text());
      }
    });

    await mockAcademicE2e(page);
    await page.goto("/academic/years", { waitUntil: "networkidle" });

    // Shell year switcher switches selected academic year
    const switcher = page.getByLabel("Academic year", { exact: true });
    await expect(switcher).toBeVisible();
    await switcher.selectOption(SAMPLE_YEARS[1]!.id);
    await expect(page.getByRole("heading", { name: "Terms for AY 2027-28" })).toBeVisible();

    // STRUCTURE_IN_USE mapped cleanly on delete attempt and record stays on screen
    await page.getByRole("button", { name: "Delete" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(
      page.getByText(
        "Cannot delete this record while active child records exist or it is currently active.",
      ),
    ).toBeVisible();
    await expect(page.locator("main").getByText("AY 2026-27", { exact: true })).toBeVisible();

    // Navigate to /academic/classes, verify year switcher changes displayed sections
    await page.getByRole("link", { name: "Classes & Sections" }).click();
    await page.waitForURL("**/academic/classes");
    await expect(page.getByText("VIII-A", { exact: true })).toBeVisible();
    await switcher.selectOption(SAMPLE_YEARS[1]!.id);
    await expect(page.getByText("IX-B", { exact: true })).toBeVisible();
    await expect(page.getByText("VIII-A", { exact: true })).toHaveCount(0);
    await switcher.selectOption(SAMPLE_YEARS[0]!.id);
    await expect(page.getByText("VIII-A", { exact: true })).toBeVisible();
    await expect(page.getByText(/Teacher role was removed/i)).toBeVisible();

    await page.getByRole("button", { name: "Reassign" }).click();
    await page
      .getByLabel("Class teacher (optional)")
      .selectOption("55555555-5555-4555-8555-555555555002");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Ananya Sharma")).toBeVisible();
    await expect(page.getByText(/Teacher role was removed/i)).toHaveCount(0);

    expect(errors).toEqual([]);
  });

  test("renders academic screens read-only for teacher/student without write controls or teacher emails", async ({
    page,
  }) => {
    await mockAcademicE2e(page, {
      permissions: ["academic.year.read", "academic.class.read", "academic.subject.read"],
      roles: ["teacher"],
    });

    await page.goto("/academic/classes", { waitUntil: "networkidle" });
    await expect(page.getByText("VIII-A", { exact: true })).toBeVisible();
    await expect(page.getByText("Ravi Kumar")).toBeVisible();
    await expect(page.getByRole("button", { name: /Add class/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Add section/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Reassign" })).toHaveCount(0);
    expect(await page.locator("main").innerText()).not.toContain("@");

    await page.goto("/academic/subjects", { waitUntil: "networkidle" });
    await expect(page.getByText("Mathematics", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Ananya Sharma")).toBeVisible();
    await expect(page.getByRole("button", { name: /Add subject/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Link subject/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Reassign" })).toHaveCount(0);
    expect(await page.locator("main").innerText()).not.toContain("@");
  });
});
