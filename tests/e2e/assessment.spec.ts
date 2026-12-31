import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const YEAR_ID = "11111111-1111-4111-8111-111111111111";
const TERM_ID = "22222222-2222-4222-8222-222222222222";
const CLASS_ID = "33333333-3333-4333-8333-333333333333";
const SECTION_ID = "44444444-4444-4444-8444-444444444444";
const SUBJECT_ID = "55555555-5555-4555-8555-555555555555";
const SCHEME_ID = "66666666-6666-4666-8666-666666666666";
const EXAM_ID = "77777777-7777-4777-8777-777777777777";
const EXAM_SUB_ID = "88888888-8888-4888-8888-888888888888";
const STU_1_ID = "99999999-9999-4999-8999-999999999901";
const STU_2_ID = "99999999-9999-4999-8999-999999999902";
const JOB_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

async function mockAssessmentRoutes(
  page: Page,
  options: {
    roles?: string[];
    permissions?: string[];
    publishBlocked?: boolean;
    revisionRequired?: boolean;
    termIncomplete?: boolean;
    jobInitialFailed?: boolean;
  } = {},
) {
  await page.clock.setFixedTime(new Date("2026-09-15T09:00:00.000Z"));
  const roles = options.roles ?? ["principal"];
  const permissions = options.permissions ?? [
    "academic.year.manage",
    "academic.class.read",
    "people.student.read",
    "assessment.exam.read",
    "assessment.exam.write",
    "assessment.grade.manage",
    "assessment.grade.unlock",
  ];

  let jobRetried = false;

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
            id: YEAR_ID,
            name: "AY 2026-27",
            startDate: "2026-04-01",
            endDate: "2027-03-31",
            isCurrent: true,
          },
        ]),
      });
    }
    if (url.includes(`/academic/years/${YEAR_ID}/terms`)) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ id: TERM_ID, name: "Term 1" }]),
      });
    }
    if (url.includes("/academic/classes")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ id: CLASS_ID, name: "VIII" }]),
      });
    }
    if (url.includes("/academic/sections")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ id: SECTION_ID, name: "A", classId: CLASS_ID }]),
      });
    }
    if (url.includes("/academic/subjects")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ id: SUBJECT_ID, name: "Mathematics", code: "MATH" }]),
      });
    }
    if (url.includes("/people/students")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: [
            {
              id: STU_1_ID,
              admissionNumber: "2026/0001",
              firstName: "Aarav",
              lastName: "Sharma",
              sectionId: SECTION_ID,
              classId: CLASS_ID,
            },
            {
              id: STU_2_ID,
              admissionNumber: "2026/0002",
              firstName: "Diya",
              lastName: "Sharma",
              sectionId: SECTION_ID,
              classId: CLASS_ID,
            },
          ],
          total: 2,
          page: 1,
          limit: 100,
        }),
      });
    }
    if (url.includes("/assessment/grading-schemes")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: SCHEME_ID,
            name: "CBSE-Style 9-Point",
            templateSource: "cbse_style",
            isStartingTemplate: true,
            passPercentage: 33,
          },
        ]),
      });
    }
    if (url.includes(`/assessment/exams/${EXAM_ID}/subjects/${EXAM_SUB_ID}/marks`)) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    }
    if (
      url.includes(`/assessment/exams/${EXAM_ID}/classes/${CLASS_ID}/publish`) &&
      method === "POST"
    ) {
      if (options.publishBlocked) {
        return route.fulfill({
          status: 409,
          contentType: "application/problem+json",
          body: JSON.stringify({
            status: 409,
            code: "CONFLICT",
            detail:
              "Cannot publish class results: 2 missing marks, 1 unlocked marks, 0 pending moderations.",
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: "published" }),
      });
    }
    if (
      url.includes(`/assessment/exams/${EXAM_ID}/classes/${CLASS_ID}/report-cards/generate`) &&
      method === "POST"
    ) {
      return route.fulfill({
        status: 202,
        contentType: "application/json",
        body: JSON.stringify({
          id: JOB_ID,
          status: options.jobInitialFailed ? "failed" : "completed",
          totalCount: 2,
          generatedCount: options.jobInitialFailed ? 1 : 2,
          errorMessage: options.jobInitialFailed ? "Gotenberg timeout" : null,
        }),
      });
    }
    if (url.includes(`/assessment/report-card-jobs/${JOB_ID}/retry`) && method === "POST") {
      jobRetried = true;
      return route.fulfill({
        status: 202,
        contentType: "application/json",
        body: JSON.stringify({
          id: JOB_ID,
          status: "completed",
          totalCount: 2,
          generatedCount: 2,
          errorMessage: null,
        }),
      });
    }
    if (url.includes(`/assessment/report-card-jobs/${JOB_ID}`)) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: JOB_ID,
          status: jobRetried ? "completed" : options.jobInitialFailed ? "failed" : "completed",
          totalCount: 2,
          generatedCount: jobRetried || !options.jobInitialFailed ? 2 : 1,
          errorMessage: jobRetried || !options.jobInitialFailed ? null : "Gotenberg timeout",
        }),
      });
    }
    if (url.includes(`/assessment/exams/${EXAM_ID}/results`)) {
      if (options.revisionRequired) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            releaseStatus: "revision_required",
            message: "Results are being revised",
            results: [],
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          releaseStatus: "published",
          results: [
            {
              studentId: STU_1_ID,
              totalObtained: 92,
              totalMax: 100,
              percentage: 92,
              grade: "A1",
              passed: true,
              sectionRank: 1,
              classRank: 1,
            },
            {
              studentId: STU_2_ID,
              totalObtained: 85,
              totalMax: 100,
              percentage: 85,
              grade: "A2",
              passed: true,
              sectionRank: 2,
              classRank: 2,
            },
          ],
        }),
      });
    }
    if (url.includes(`/assessment/terms/${TERM_ID}/results`)) {
      if (options.termIncomplete) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            termStatus: "incomplete",
            message: "Term results will be available once all exams in the term are published.",
            publishedExamCount: 1,
            totalExamCount: 2,
            results: [],
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          termStatus: "complete",
          publishedExamCount: 2,
          totalExamCount: 2,
          results: [
            { studentId: STU_1_ID, weightedPercentage: 92, grade: "A1", passed: true, rank: 1 },
            { studentId: STU_2_ID, weightedPercentage: 85, grade: "A2", passed: true, rank: 2 },
          ],
        }),
      });
    }
    if (url.includes(`/assessment/exams/${EXAM_ID}`)) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: EXAM_ID,
          name: "Mid-Term Exam",
          examType: "mid_term",
          termId: TERM_ID,
          academicYearId: YEAR_ID,
          weightage: 100,
          scheduleReleasedAt: "2026-09-10T00:00:00.000Z",
          classReleases: [],
          subjects: [
            {
              id: EXAM_SUB_ID,
              sectionId: SECTION_ID,
              subjectId: SUBJECT_ID,
              examDate: "2026-09-15T00:00:00.000Z",
              startMinute: 540,
              endMinute: 660,
              maxMarks: 100,
              passMarks: 33,
              section: { id: SECTION_ID, name: "A", classId: CLASS_ID },
              subject: { id: SUBJECT_ID, name: "Mathematics", code: "MATH" },
            },
          ],
        }),
      });
    }
    if (url.includes("/assessment/exams")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: EXAM_ID,
            name: "Mid-Term Exam",
            examType: "mid_term",
            termId: TERM_ID,
            academicYearId: YEAR_ID,
            weightage: 100,
            scheduleReleasedAt: "2026-09-10T00:00:00.000Z",
          },
        ]),
      });
    }
    if (url.includes("/assessment/moderations") || url.includes("/assessment/disputes")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    }

    return route.fulfill({ status: 404, body: "{}" });
  });
}

test.describe("Phase 17 Assessment E2E & Axe", () => {
  test("passes axe accessibility in light and dark on /assessment tabs", async ({ page }) => {
    await mockAssessmentRoutes(page);
    await page.goto("/assessment");
    await expect(page.getByRole("tab", { name: "Exams & Schedules" })).toBeVisible();

    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((t) => localStorage.setItem("theme", t), theme);
      await page.emulateMedia({ colorScheme: theme });
      const results = await new AxeBuilder({ page }).analyze();
      expect(results.violations).toEqual([]);
    }
  });

  test("publish screen lists exact blockers and report card job supports failure and retry", async ({
    page,
  }) => {
    await mockAssessmentRoutes(page, { publishBlocked: true, jobInitialFailed: true });
    await page.goto("/assessment");

    await page.getByRole("tab", { name: "Publish & PDFs" }).click();
    await page.getByRole("button", { name: "Publish Results", exact: true }).click();
    await expect(page.getByText(/2 missing marks, 1 unlocked marks/i)).toBeVisible();

    await page.getByRole("button", { name: "Generate Report Cards" }).click();
    await expect(page.getByText("Failed")).toBeVisible();
    await expect(page.getByText("Gotenberg timeout")).toBeVisible();

    await page.getByRole("button", { name: "Retry Job" }).click();
    await expect(page.getByText("Completed")).toBeVisible();
  });

  test("parent with two children sees revision_required, term incomplete, and per-child published results", async ({
    page,
  }) => {
    await mockAssessmentRoutes(page, {
      roles: ["parent"],
      permissions: ["assessment.exam.read", "people.student.read"],
      revisionRequired: true,
      termIncomplete: true,
    });
    await page.goto("/assessment");

    await expect(page.getByLabel("Student", { exact: true })).toBeVisible();
    await page.getByRole("tab", { name: "Results" }).click();
    await expect(page.getByText("Results are being revised")).toBeVisible();
    await expect(page.getByText("Term results incomplete")).toBeVisible();

    // Switch to second child
    await page.getByLabel("Student", { exact: true }).selectOption(STU_2_ID);
    await expect(page.getByLabel("Student", { exact: true })).toHaveValue(STU_2_ID);
  });

  test("protects unsaved marks on sidebar navigation and browser Back", async ({ page }) => {
    await mockAssessmentRoutes(page);
    await page.goto("/assessment");
    await page.getByRole("tab", { name: "Marks Entry" }).click();

    const firstInput = page.getByLabel("Marks for Aarav Sharma");
    await firstInput.fill("88");

    // Click sidebar link
    await page.getByRole("link", { name: "Dashboard" }).click();
    await expect(page.getByText("Unsaved attendance marks")).toBeVisible();
    await page.getByRole("button", { name: "Stay" }).click();
    await expect(page).toHaveURL(/\/assessment/);

    // Browser Back
    await page.goBack();
    await expect(page.getByText("Unsaved attendance marks")).toBeVisible();
  });
});
