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

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.addInitScript((chosen) => {
    window.localStorage.setItem("theme", chosen);
    document.cookie = "pe_last_school_slug=heritage-academy; Path=/";
  }, theme);
  await page.emulateMedia({ colorScheme: theme });
}

async function mockAssessmentA11yRoutes(page: Page) {
  await page.clock.setFixedTime(new Date("2026-09-15T09:00:00.000Z"));
  const roles = ["principal"];
  const permissions = [
    "academic.year.manage",
    "academic.class.read",
    "people.student.read",
    "assessment.exam.read",
    "assessment.exam.write",
    "assessment.grade.manage",
    "assessment.grade.unlock",
  ];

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
            id: "u-a11y",
            email: "principal@heritage.edu",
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
    if (url.includes(`/academic/years/${YEAR_ID}/terms`)) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ id: TERM_ID, name: "Term 1" }]),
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
          ],
          total: 1,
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
        body: JSON.stringify([
          {
            id: "m-locked-1",
            studentId: STU_1_ID,
            status: "present",
            marksObtained: 92,
            version: 1,
            isLocked: true,
          },
        ]),
      });
    }
    if (url.includes(`/assessment/exams/${EXAM_ID}/results`)) {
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
          ],
        }),
      });
    }
    if (url.includes(`/assessment/terms/${TERM_ID}/results`)) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          termStatus: "complete",
          publishedExamCount: 1,
          totalExamCount: 1,
          results: [
            { studentId: STU_1_ID, weightedPercentage: 92, grade: "A1", passed: true, rank: 1 },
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
    if (url.includes("/assessment/moderations")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "mod-1",
            status: "pending",
            proposedStatus: "present",
            proposedMarks: 95,
            reason: "Recount verified",
          },
        ]),
      });
    }
    if (url.includes("/assessment/disputes")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "disp-1",
            status: "open",
            reason: "Please recheck Q4 total",
            resolutionNote: null,
          },
        ]),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
}

test.describe("Phase 17 Assessment Accessibility (axe)", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`every assessment tab and dialog passes axe (${theme})`, async ({ page }) => {
      await setTheme(page, theme);
      await mockAssessmentA11yRoutes(page);
      await page.goto("/assessment");

      // 1. Exams & Schedules tab
      await expect(page.getByRole("tab", { name: "Exams & Schedules" })).toBeVisible();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

      // 2. Create / Edit Grading Scheme dialog
      await page.getByRole("button", { name: "Create Scheme" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await page.getByRole("button", { name: "Cancel" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);

      // 3. Delete Exam Subject confirm dialog
      await page.getByRole("button", { name: /Remove Mathematics/i }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await page.getByRole("button", { name: "Cancel" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);

      // 4. Marks Entry tab + Request Moderation dialog
      await page.getByRole("tab", { name: "Marks Entry" }).click();
      await expect(page.getByLabel("Marks for Aarav Sharma")).toBeVisible();
      await page.waitForTimeout(250);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

      await page.getByRole("button", { name: "Request Moderation" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await page.getByRole("button", { name: "Cancel" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);

      // 5. Publish & PDFs tab
      await page.getByRole("tab", { name: "Publish & PDFs" }).click();
      await expect(
        page.getByRole("button", { name: "Publish Results", exact: true }),
      ).toBeVisible();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

      // 6. Results tab + Resolve Dispute dialog
      await page.getByRole("tab", { name: "Results" }).click();
      await expect(page.locator("text=Aarav Sharma >> visible=true").first()).toBeVisible();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

      await page.getByRole("button", { name: "Resolve Dispute" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await page.getByRole("button", { name: "Cancel" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });
  }
});
