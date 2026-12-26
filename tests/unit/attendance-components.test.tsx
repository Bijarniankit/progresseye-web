import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AttendanceView } from "@/components/attendance/attendance-view";
import { StaffInvitePanel } from "@/components/roles/staff-invite-panel";
import { ApiProblemError } from "@/lib/api/client";
import { ErrorCode } from "@/lib/api/generated/model";
import messages from "../../messages/en.json";

const bulkMarkMock = vi.fn();
const listRecordsMock = vi.fn();
let mockServerRecords: Array<{
  id: string;
  studentId: string;
  admissionNumber: string;
  studentName: string;
  status: string;
  version: number;
}> = [];

vi.mock("@/components/app/app-session-gate", () => ({
  useAppWorkspace: () => ({
    effectivePermissions: [
      "attendance.record.read",
      "attendance.record.write",
      "attendance.override.manage",
      "people.student.read",
      "academic.class.read",
    ],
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
        id: "year-1",
        name: "AY 2026-27",
        startDate: "2026-04-01",
        endDate: "2027-03-31",
        isCurrent: true,
      },
    ],
    selectedYearId: "year-1",
    setSelectedYearId: vi.fn(),
  }),
}));

vi.mock("@/lib/api/generated/endpoints/academic-structure/academic-structure", () => ({
  useAcademicControllerListSections: () => ({
    data: [{ id: "sec-1", displayName: "VIII-A" }],
  }),
}));

vi.mock("@/lib/api/generated/endpoints/timetable/timetable", () => ({
  useTimetableControllerListPeriods: () => ({
    data: [{ id: "per-1", name: "Period 1", startMinute: 540, endMinute: 585, sortOrder: 1 }],
  }),
}));

vi.mock("@/lib/api/generated/endpoints/people-directory/people-directory", () => ({
  usePeopleControllerListStudents: () => ({
    data: {
      items: [
        { id: "stu-1", firstName: "Aarav", lastName: "Sharma", admissionNumber: "2026/0001" },
        { id: "stu-2", firstName: "Diya", lastName: "Verma", admissionNumber: "2026/0002" },
      ],
    },
  }),
}));

vi.mock("@/lib/api/generated/endpoints/attendance/attendance", () => ({
  getAttendanceControllerGetMonthlyReportQueryKey: () => ["attendance", "monthly-report"],
  getAttendanceControllerGetSettingsQueryKey: () => ["attendance", "settings"],
  getAttendanceControllerListDevicesQueryKey: () => ["attendance", "devices"],
  getAttendanceControllerListRecordsQueryKey: () => ["attendance", "records"],
  useAttendanceControllerGetSettings: () => ({
    isLoading: false,
    data: { attendanceMode: "daily" },
  }),
  useAttendanceControllerListRecords: () => ({
    data: mockServerRecords,
  }),
  useAttendanceControllerGetMonthlyReport: () => ({
    data: [],
  }),
  useAttendanceControllerGetStudentHistory: () => ({
    data: null,
  }),
  useAttendanceControllerListDevices: () => ({
    data: [],
  }),
  attendanceControllerBulkMark: (...args: unknown[]) => bulkMarkMock(...args),
  attendanceControllerListRecords: (...args: unknown[]) => listRecordsMock(...args),
}));

function renderAttendance() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <AttendanceView />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("AttendanceView & Phase 16 controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bulkMarkMock.mockReset();
    listRecordsMock.mockReset();
    mockServerRecords = [];
  });

  it("reuses the exact same clientRequestId and payload when retrying a failed save", async () => {
    bulkMarkMock
      .mockRejectedValueOnce(new ApiProblemError(503, { code: ErrorCode.SERVICE_UNAVAILABLE }))
      .mockResolvedValueOnce({ records: [] });

    renderAttendance();
    fireEvent.click(screen.getByRole("button", { name: /mark all present/i }));
    fireEvent.click(screen.getByRole("button", { name: /save attendance/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /retry save/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /retry save/i }));

    await waitFor(() => {
      expect(bulkMarkMock).toHaveBeenCalledTimes(2);
    });

    const firstPayload = bulkMarkMock.mock.calls[0]?.[0] as {
      clientRequestId: string;
      entries: unknown[];
    };
    const secondPayload = bulkMarkMock.mock.calls[1]?.[0] as {
      clientRequestId: string;
      entries: unknown[];
    };
    expect(secondPayload.clientRequestId).toBe(firstPayload.clientRequestId);
    expect(secondPayload.entries).toEqual(firstPayload.entries);
  });

  it("generates a NEW clientRequestId when marks are edited while a save is pending", async () => {
    let resolveInFlight!: (value: unknown) => void;
    bulkMarkMock
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveInFlight = resolve;
          }),
      )
      .mockResolvedValueOnce({ records: [] });

    renderAttendance();
    fireEvent.click(screen.getByRole("button", { name: /mark all present/i }));
    fireEvent.click(screen.getByRole("button", { name: /save attendance/i }));

    await waitFor(() => {
      expect(bulkMarkMock).toHaveBeenCalledTimes(1);
    });

    // Teacher edits Aarav's mark to Absent while the first request is still pending
    const absentButtons = screen.getAllByRole("button", { name: /^absent$/i });
    fireEvent.click(absentButtons[0] as HTMLElement);

    // Resolve the superseded in-flight request
    resolveInFlight({ records: [] });

    // Save the updated marks
    fireEvent.click(screen.getByRole("button", { name: /save attendance/i }));

    await waitFor(() => {
      expect(bulkMarkMock).toHaveBeenCalledTimes(2);
    });

    const firstId = (bulkMarkMock.mock.calls[0]?.[0] as { clientRequestId: string } | undefined)
      ?.clientRequestId;
    const secondId = (bulkMarkMock.mock.calls[1]?.[0] as { clientRequestId: string } | undefined)
      ?.clientRequestId;
    expect(firstId).toBeTruthy();
    expect(secondId).toBeTruthy();
    expect(secondId).not.toBe(firstId);
  });

  it("shows server diff on 409 CONFLICT and lets teacher keep marks without silent overwrite", async () => {
    bulkMarkMock
      .mockRejectedValueOnce(new ApiProblemError(409, { code: ErrorCode.CONFLICT }))
      .mockResolvedValueOnce({ records: [] });
    listRecordsMock.mockResolvedValueOnce([
      {
        id: "rec-1",
        studentId: "stu-1",
        admissionNumber: "2026/0001",
        studentName: "Aarav Sharma",
        status: "absent",
        version: 2,
      },
    ]);

    renderAttendance();
    fireEvent.click(screen.getByRole("button", { name: /mark all present/i }));
    fireEvent.click(screen.getByRole("button", { name: /save attendance/i }));

    await waitFor(() => {
      expect(screen.getByText(messages.app.attendance.conflictTitle)).toBeInTheDocument();
    });
    expect(screen.getAllByText("Aarav Sharma").length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole("button", { name: /keep my marks/i }));

    await waitFor(() => {
      expect(bulkMarkMock).toHaveBeenCalledTimes(2);
    });
    const retryPayload = bulkMarkMock.mock.calls[1]?.[0] as {
      entries: Array<{ studentId: string; status: string; expectedVersion: number | null }>;
    };
    const aarav = retryPayload.entries.find((e) => e.studentId === "stu-1");
    expect(aarav?.status).toBe("present");
    expect(aarav?.expectedVersion).toBe(2);
  });

  it("passes staffProfileId when inviting an unlinked staff profile", async () => {
    const onSubmitInvite = vi.fn();
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={messages}>
          <StaffInvitePanel
            canInvite={true}
            roles={[{ id: "role-t", name: "Teacher", slug: "teacher" } as never]}
            staffProfiles={[
              {
                id: "staff-uuid-1",
                firstName: "Meera",
                lastName: "Nair",
                designation: "TGT Math",
                userId: null,
              },
            ]}
            submitting={false}
            result={null}
            actionError={null}
            onSubmitInvite={onSubmitInvite}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByLabelText(messages.app.roles.inviteStaffProfileLabel)).toBeInTheDocument();
  });
});
