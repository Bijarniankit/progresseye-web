import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ImportWizardView } from "@/components/people/import-wizard-view";
import type { ImportJobResponseDto } from "@/lib/api/generated/model";
import messages from "../../messages/en.json";

let mockPermissions: string[] = [
  "people.student.write",
  "people.staff.write",
  "academic.class.write",
];

vi.mock("@/components/app/app-session-gate", () => ({
  useAppWorkspace: () => ({
    effectivePermissions: mockPermissions,
    actorRoles: ["principal"],
    enabledFeatures: [],
    schoolSlug: "heritage-academy",
    isTwoFactorRequired: false,
    refetchWorkspace: vi.fn(),
  }),
}));

vi.mock("@/lib/academic/academic-year-context", () => ({
  useAcademicYear: () => ({
    years: [
      {
        id: "11111111-1111-4111-8111-111111111001",
        name: "AY 2026-27",
        startDate: "2026-04-01",
        endDate: "2027-03-31",
        isCurrent: true,
        createdAt: "2026-04-01T00:00:00.000Z",
        updatedAt: "2026-04-01T00:00:00.000Z",
      },
    ],
    selectedYearId: "11111111-1111-4111-8111-111111111001",
    setSelectedYearId: vi.fn(),
    isLoading: false,
  }),
}));

const mockGetTemplate = vi.fn();
const mockCreateUploadUrl = vi.fn();
const mockCreateJob = vi.fn();
const mockCommitJob = vi.fn();
const mockGetErrorReportUrl = vi.fn();
let mockListJobsData: { items: ImportJobResponseDto[]; total: number } = { items: [], total: 0 };
let mockGetJobData: ImportJobResponseDto | undefined;

vi.mock("@/lib/api/generated/endpoints/bulk-import/bulk-import", () => ({
  importsControllerGetTemplate: (...args: unknown[]) => mockGetTemplate(...args),
  importsControllerGetErrorReportUrl: (...args: unknown[]) => mockGetErrorReportUrl(...args),
  useImportsControllerCreateUploadUrl: () => ({ mutateAsync: mockCreateUploadUrl }),
  useImportsControllerCreateJob: () => ({ mutateAsync: mockCreateJob }),
  useImportsControllerCommitJob: () => ({ mutateAsync: mockCommitJob }),
  useImportsControllerListJobs: () => ({ data: mockListJobsData }),
  useImportsControllerGetJob: () => ({
    data: mockGetJobData,
    refetch: vi.fn(),
  }),
}));

function renderWizard(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={messages}>
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const SAMPLE_PREVIEW_JOB: ImportJobResponseDto = {
  id: "job-1",
  entityType: "students",
  academicYearId: "11111111-1111-4111-8111-111111111001",
  format: "csv",
  dateFormat: "DD/MM/YYYY",
  status: "dry_run_ready",
  totalRows: 3,
  processedRows: 3,
  validRows: 2,
  createdCount: 0,
  skippedCount: 0,
  errorCount: 1,
  matchedGuardians: [{ maskedName: "R*** S***", phoneLast4: "0001", rowNumbers: [2] }],
  previewRows: [
    { rowNumber: 2, name: "Aarav Sharma", section: "VIII-A", status: "ready" },
    { rowNumber: 3, name: "Ananya Verma", section: "VIII-A", status: "ready" },
  ],
  errorSummary: [
    {
      rowNumber: 4,
      field: "date_of_birth",
      code: "INVALID_DATE",
      message: "Invalid date format",
    },
  ],
  hasErrorReport: true,
  errorMessage: null,
  createdAt: "2026-12-23T00:00:00.000Z",
  completedAt: null,
};

describe("ImportWizardView (Phase 15c)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPermissions = ["people.student.write", "people.staff.write", "academic.class.write"];
    mockListJobsData = { items: [], total: 0 };
    mockGetJobData = undefined;
  });

  it("shows only permitted entities and renders access-restricted state for read-only roles", () => {
    mockPermissions = ["people.student.read"];
    const { unmount } = renderWizard(<ImportWizardView />);
    expect(screen.getByText("Access restricted")).toBeInTheDocument();
    expect(screen.queryByLabelText("Import entity")).not.toBeInTheDocument();
    unmount();

    mockPermissions = ["people.student.write"];
    renderWizard(<ImportWizardView />);
    const select = screen.getByLabelText("Import entity") as HTMLSelectElement;
    const values = Array.from(select.options).map((o) => o.value);
    expect(values).toEqual(["students"]);
  });

  it("requires explicit confirmation when preview has errors, has no inline editing, and fetches error report signed URL on demand without storing it", async () => {
    mockGetJobData = SAMPLE_PREVIEW_JOB;
    renderWizard(<ImportWizardView initialStep="preview" initialJob={SAMPLE_PREVIEW_JOB} />);

    expect(screen.getByText("Aarav Sharma")).toBeInTheDocument();
    expect(screen.getByText(/R\*\*\* S\*\*\*/)).toBeInTheDocument();
    expect(screen.getByText("Expected DD/MM/YYYY")).toBeInTheDocument();
    // No inline editing inputs in preview
    expect(screen.queryByDisplayValue("Aarav Sharma")).not.toBeInTheDocument();

    const commitBtn = screen.getByRole("button", { name: "Start import" });
    expect(commitBtn).toBeDisabled();

    fireEvent.click(screen.getByLabelText(/understand invalid rows will be skipped/i));
    expect(commitBtn).toBeEnabled();

    // Done state with on-demand error report
    const doneJob: ImportJobResponseDto = {
      ...SAMPLE_PREVIEW_JOB,
      status: "completed_with_errors",
      createdCount: 2,
      skippedCount: 0,
      errorCount: 1,
      hasErrorReport: true,
    };
    mockGetErrorReportUrl.mockResolvedValue({
      signedUrl: "https://storage.local/signed-errors.csv?sig=secret",
      expiresInSeconds: 60,
    });
    const storageSetSpy = vi.spyOn(Storage.prototype, "setItem");
    renderWizard(<ImportWizardView initialStep="done" initialJob={doneJob} />);
    fireEvent.click(screen.getByRole("button", { name: /Download error report/i }));

    await waitFor(() => {
      expect(mockGetErrorReportUrl).toHaveBeenCalledWith("job-1");
    });
    expect(storageSetSpy).not.toHaveBeenCalled();
    expect(document.cookie).toBe("");
    storageSetSpy.mockRestore();
  });

  it("resumes recent jobs on reload, shows clear failed state with Start again, and keeps PII out of storage/console on failed upload", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    mockListJobsData = {
      items: [
        {
          ...SAMPLE_PREVIEW_JOB,
          status: "failed",
          errorMessage: "Worker timed out after 10 minutes.",
        },
      ],
      total: 1,
    };

    renderWizard(<ImportWizardView />);
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));

    await waitFor(() => {
      expect(screen.getByText("Import failed or stalled")).toBeInTheDocument();
      expect(screen.getByText("Worker timed out after 10 minutes.")).toBeInTheDocument();
    });

    // Failed upload path must not leak file/student PII to storage or console
    fireEvent.click(screen.getByRole("button", { name: "Start again" }));
    const fileInput = screen.getByLabelText(/Choose CSV or XLSX file/i);
    const csvFile = new File(
      ["first_name,last_name\nSecretChildName,SecretLast\n"],
      "students.csv",
      { type: "text/csv" },
    );
    Object.defineProperty(csvFile, "arrayBuffer", {
      value: async () =>
        new TextEncoder().encode("first_name,last_name\nSecretChildName,SecretLast\n").buffer,
    });
    Object.defineProperty(csvFile, "slice", {
      value: () => ({ text: async () => "first_name,last_name\n" }),
    });
    fireEvent.change(fileInput, { target: { files: [csvFile] } });
    fireEvent.click(screen.getByRole("button", { name: /Continue to column mapping/i }));

    mockCreateUploadUrl.mockRejectedValue(new Error("Network error"));
    fireEvent.click(screen.getByRole("button", { name: "Validate file" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });
    expect(JSON.stringify(consoleSpy.mock.calls)).not.toContain("SecretChildName");
    expect(JSON.stringify(consoleLogSpy.mock.calls)).not.toContain("SecretChildName");
    expect(document.cookie).toBe("");

    consoleSpy.mockRestore();
    consoleLogSpy.mockRestore();
  });
});
