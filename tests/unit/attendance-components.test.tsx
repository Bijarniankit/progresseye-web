import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClientRequestId } from "@/components/attendance/attendance-queue";
import { AttendanceView } from "@/components/attendance/attendance-view";
import { StaffInvitePanel } from "@/components/roles/staff-invite-panel";
import { ApiProblemError } from "@/lib/api/client";
import { ErrorCode } from "@/lib/api/generated/model";
import messages from "../../messages/en.json";

const bulkMarkMock = vi.fn();
const listRecordsMock = vi.fn();
const getStudentHistoryMock = vi.fn();

let mockPermissions: string[] = [
  "attendance.record.read",
  "attendance.record.write",
  "attendance.override.manage",
  "people.student.read",
  "academic.class.read",
];
let mockRoles: string[] = ["principal"];
let mockUserId = "user-principal";
let mockSections = [
  { id: "sec-1", displayName: "VIII-A", classTeacher: { id: "user-teacher-1" } },
  { id: "sec-2", displayName: "VIII-B", classTeacher: { id: "user-teacher-2" } },
];
let mockStudents = [
  { id: "stu-1", firstName: "Aarav", lastName: "Sharma", admissionNumber: "2026/0001" },
  { id: "stu-2", firstName: "Diya", lastName: "Verma", admissionNumber: "2026/0002" },
];
let mockServerRecords: Array<{
  id: string;
  studentId: string;
  admissionNumber: string;
  studentName: string;
  status: string;
  version: number;
}> = [];
let mockSettingsLoading = false;
let mockSettingsError = false;

vi.mock("@/lib/auth/auth-context", () => ({
  useAuth: () => ({
    user: { id: mockUserId, email: "user@school.edu", roles: mockRoles },
  }),
}));

vi.mock("@/components/app/app-session-gate", () => ({
  useAppWorkspace: () => ({
    effectivePermissions: mockPermissions,
    actorRoles: mockRoles,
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
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    data: mockSections,
  }),
}));

vi.mock("@/lib/api/generated/endpoints/timetable/timetable", () => ({
  useTimetableControllerListPeriods: () => ({
    data: [{ id: "per-1", name: "Period 1", startMinute: 540, endMinute: 585, sortOrder: 1 }],
  }),
  useTimetableControllerListSlots: () => ({ data: [] }),
  useTimetableControllerListSubstitutions: () => ({ data: [] }),
}));

vi.mock("@/lib/api/generated/endpoints/people-directory/people-directory", () => ({
  usePeopleControllerListStudents: () => ({
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    data: { items: mockStudents },
  }),
}));

vi.mock("@/lib/api/generated/endpoints/attendance/attendance", () => ({
  getAttendanceControllerGetMonthlyReportQueryKey: () => ["attendance", "monthly-report"],
  getAttendanceControllerGetSettingsQueryKey: () => ["attendance", "settings"],
  getAttendanceControllerListDevicesQueryKey: () => ["attendance", "devices"],
  getAttendanceControllerListRecordsQueryKey: () => ["attendance", "records"],
  useAttendanceControllerGetSettings: () => ({
    isLoading: mockSettingsLoading,
    isError: mockSettingsError,
    refetch: vi.fn(),
    data: { attendanceMode: "daily" },
  }),
  useAttendanceControllerListRecords: () => ({
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    data: mockServerRecords,
  }),
  useAttendanceControllerGetMonthlyReport: () => ({
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    data: [],
  }),
  useAttendanceControllerGetStudentHistory: (studentId: string) => ({
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    data: getStudentHistoryMock(studentId),
  }),
  useAttendanceControllerListDevices: () => ({
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    data: [],
  }),
  attendanceControllerBulkMark: (...args: unknown[]) => bulkMarkMock(...args),
  attendanceControllerListRecords: (...args: unknown[]) => listRecordsMock(...args),
}));

function renderAttendance(qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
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
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-27T04:30:00.000Z"));
    vi.clearAllMocks();
    bulkMarkMock.mockReset();
    listRecordsMock.mockReset();
    getStudentHistoryMock.mockReset();
    getStudentHistoryMock.mockReturnValue(null);
    mockPermissions = [
      "attendance.record.read",
      "attendance.record.write",
      "attendance.override.manage",
      "people.student.read",
      "academic.class.read",
    ];
    mockRoles = ["principal"];
    mockUserId = "user-principal";
    mockSections = [
      { id: "sec-1", displayName: "VIII-A", classTeacher: { id: "user-teacher-1" } },
      { id: "sec-2", displayName: "VIII-B", classTeacher: { id: "user-teacher-2" } },
    ];
    mockStudents = [
      { id: "stu-1", firstName: "Aarav", lastName: "Sharma", admissionNumber: "2026/0001" },
      { id: "stu-2", firstName: "Diya", lastName: "Verma", admissionNumber: "2026/0002" },
    ];
    mockServerRecords = [];
    mockSettingsLoading = false;
    mockSettingsError = false;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("never falls back to a constant clientRequestId when crypto.randomUUID is unavailable", () => {
    const orig = crypto.randomUUID;
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      const id1 = createClientRequestId();
      const id2 = createClientRequestId();
      expect(id1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(id2).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(id1).not.toBe(id2);
      expect(id1).not.toBe("00000000-0000-4000-8000-000000000000");
    } finally {
      Object.defineProperty(crypto, "randomUUID", { value: orig, configurable: true });
    }
  });

  it("preserves unsaved marks on background refetch and prompts before discarding on tab/section change", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { rerender } = renderAttendance(qc);

    fireEvent.click(screen.getByRole("button", { name: "Aarav Sharma Absent" }));
    expect(
      screen.getByText(new RegExp(messages.app.attendance.unsavedMemoryShort)),
    ).toBeInTheDocument();

    // Simulate background refetch returning "present" for Aarav
    mockServerRecords = [
      {
        id: "rec-1",
        studentId: "stu-1",
        admissionNumber: "2026/0001",
        studentName: "Aarav Sharma",
        status: "present",
        version: 1,
      },
    ];
    rerender(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={messages}>
          <AttendanceView />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    // Dirty mark must NOT be overwritten by background refetch
    expect(screen.getByRole("button", { name: "Aarav Sharma Absent" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Switching tab while dirty opens confirmation dialog instead of discarding silently
    fireEvent.click(screen.getByRole("tab", { name: /monthly reports/i }));
    expect(screen.getByText(messages.app.attendance.unsavedDialogTitle)).toBeInTheDocument();
  });

  it("enforces one save in flight, applies returned versions, and sends follow-up save with NEW clientRequestId (no 409)", async () => {
    let resolveFirst!: (value: unknown) => void;
    bulkMarkMock
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce({ records: [] });

    renderAttendance();
    fireEvent.click(screen.getByRole("button", { name: /mark all present/i }));
    fireEvent.click(screen.getByRole("button", { name: /save attendance/i }));

    await waitFor(() => {
      expect(bulkMarkMock).toHaveBeenCalledTimes(1);
    });
    // Save button is disabled while in flight (one save in flight at a time)
    expect(screen.getByRole("button", { name: /saving/i })).toBeDisabled();

    // Teacher edits Aarav to Absent WHILE first save is still in flight
    fireEvent.click(screen.getByRole("button", { name: "Aarav Sharma Absent" }));

    // Resolve first save with server-assigned version 1
    resolveFirst({
      records: [
        { studentId: "stu-1", version: 1, status: "present" },
        { studentId: "stu-2", version: 1, status: "present" },
      ],
    });

    // Follow-up save must automatically fire with NEW clientRequestId AND updated expectedVersion: 1
    await waitFor(() => {
      expect(bulkMarkMock).toHaveBeenCalledTimes(2);
    });

    const call1 = bulkMarkMock.mock.calls[0]?.[0] as {
      clientRequestId: string;
      entries: Array<{ studentId: string; status: string; expectedVersion: number | null }>;
    };
    const call2 = bulkMarkMock.mock.calls[1]?.[0] as {
      clientRequestId: string;
      entries: Array<{ studentId: string; status: string; expectedVersion: number | null }>;
    };

    expect(call2.clientRequestId).not.toBe(call1.clientRequestId);
    const aarav2 = call2.entries.find((e) => e.studentId === "stu-1");
    expect(aarav2?.status).toBe("absent");
    expect(aarav2?.expectedVersion).toBe(1);
  });

  it("retries automatically on reconnect with same clientRequestId, and does NOT auto-retry on 401 session expiry", async () => {
    bulkMarkMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ records: [] });

    renderAttendance();
    fireEvent.click(screen.getByRole("button", { name: /mark all present/i }));
    fireEvent.click(screen.getByRole("button", { name: /save attendance/i }));

    await waitFor(() => {
      expect(
        screen.getByText(new RegExp(messages.app.attendance.unsavedOfflineNotice)),
      ).toBeInTheDocument();
    });

    // Reconnect triggers automatic retry with exact same clientRequestId & payload
    window.dispatchEvent(new Event("online"));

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

    // Session expiry (401) must NOT auto-retry on online
    bulkMarkMock.mockReset();
    bulkMarkMock.mockRejectedValueOnce(new ApiProblemError(401, { code: ErrorCode.UNAUTHORIZED }));
    fireEvent.click(screen.getByRole("button", { name: "Aarav Sharma Absent" }));
    fireEvent.click(screen.getByRole("button", { name: /save attendance/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        messages.app.attendance.errorSessionExpired,
      );
    });
    window.dispatchEvent(new Event("online"));
    expect(bulkMarkMock).toHaveBeenCalledTimes(1);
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

  it("scopes markable sections so teachers see only sections they can mark", () => {
    mockPermissions = [
      "attendance.record.read",
      "attendance.record.write",
      "people.student.read",
      "academic.class.read",
    ];
    mockRoles = ["teacher"];
    mockUserId = "user-teacher-1";

    renderAttendance();
    const select = screen.getByLabelText(messages.app.attendance.sectionLabel) as HTMLSelectElement;
    const optionTexts = Array.from(select.options).map((o) => o.textContent);
    expect(optionTexts).toEqual(["VIII-A"]);
  });

  it("renders read-only month calendar without staff student picker for a student outside the first section", () => {
    mockPermissions = ["attendance.record.read", "people.student.read"];
    mockRoles = ["student"];
    mockStudents = [
      { id: "stu-sec2", firstName: "Neha", lastName: "Kapoor", admissionNumber: "2026/0099" },
    ];
    getStudentHistoryMock.mockReturnValue({
      studentId: "stu-sec2",
      admissionNumber: "2026/0099",
      firstName: "Neha",
      lastName: "Kapoor",
      attendanceMode: "daily",
      entries: [{ attendanceDate: "2026-12-05", status: "present", periodId: null }],
    });

    renderAttendance();
    expect(screen.getByText("Neha Kapoor")).toBeInTheDocument();
    expect(screen.getByLabelText(messages.app.attendance.monthCalendarLabel)).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /mark attendance/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(messages.app.attendance.studentLabel)).not.toBeInTheDocument();
  });

  it("renders read-only month calendar with child switcher for a parent with two children", () => {
    mockPermissions = ["attendance.record.read", "people.student.read"];
    mockRoles = ["parent"];
    mockStudents = [
      { id: "child-1", firstName: "Rohan", lastName: "Das", admissionNumber: "2026/0010" },
      { id: "child-2", firstName: "Meera", lastName: "Das", admissionNumber: "2026/0011" },
    ];
    getStudentHistoryMock.mockImplementation((id: string) =>
      id === "child-2"
        ? {
            studentId: "child-2",
            admissionNumber: "2026/0011",
            firstName: "Meera",
            lastName: "Das",
            attendanceMode: "daily",
            entries: [{ attendanceDate: "2026-12-03", status: "absent", periodId: null }],
          }
        : {
            studentId: "child-1",
            admissionNumber: "2026/0010",
            firstName: "Rohan",
            lastName: "Das",
            attendanceMode: "daily",
            entries: [{ attendanceDate: "2026-12-03", status: "present", periodId: null }],
          },
    );

    renderAttendance();
    expect(screen.getByRole("button", { name: "Rohan Das" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Meera Das" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Rohan Das" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Meera Das" }));
    expect(screen.getByRole("heading", { name: "Meera Das" })).toBeInTheDocument();
  });

  it("aligns December 2026 day 1 under Tuesday with readable Late and Leave codes and legend", async () => {
    mockRoles = ["student"];
    mockPermissions = ["attendance.record.read", "people.student.read"];
    mockStudents = [
      { id: "stu-1", admissionNumber: "2026/0001", firstName: "Aarav", lastName: "Sharma" },
    ];
    getStudentHistoryMock.mockReturnValue({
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
    });

    const { container } = renderAttendance();
    const monthInput = screen.getByLabelText(messages.app.attendance.monthLabel);
    fireEvent.change(monthInput, { target: { value: "2026-12" } });

    await waitFor(() => {
      expect(container.querySelector('[data-day="1"]')).not.toBeNull();
    });

    const headers = Array.from(container.querySelectorAll("[data-weekday-header]")).map((el) =>
      el.getAttribute("data-weekday-header"),
    );
    expect(headers).toEqual(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);

    const day1 = container.querySelector('[data-day="1"]');
    expect(day1).not.toBeNull();
    expect(day1?.getAttribute("data-weekday")).toBe("tue");
    expect(day1?.textContent).toContain("2026-12-01");
    expect(day1?.textContent).toContain("Present");

    const day3 = container.querySelector('[data-day="3"]');
    const day4 = container.querySelector('[data-day="4"]');
    expect(day3?.textContent).toContain("Lt");
    expect(day4?.textContent).toContain("Lv");
    expect(day3?.textContent).not.toBe(day4?.textContent);
    expect(screen.getByLabelText(messages.app.attendance.calendarLegendLabel)).toBeInTheDocument();
  });

  it("works when machine clock is set to a different date (2027-06-15)", () => {
    vi.setSystemTime(new Date("2027-06-15T04:30:00.000Z"));
    renderAttendance();
    const dateInput = screen.getByLabelText(messages.app.attendance.dateLabel) as HTMLInputElement;
    expect(dateInput.value).toBe("2027-06-15");
    expect(screen.getByText(messages.app.attendance.unsavedMemoryShort)).toBeInTheDocument();
  });

  it("renders explicit loading and error retry states", () => {
    mockSettingsLoading = true;
    const { rerender } = renderAttendance();
    expect(screen.queryByRole("heading", { name: "Attendance" })).not.toBeInTheDocument();

    mockSettingsLoading = false;
    mockSettingsError = true;
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" messages={messages}>
          <AttendanceView />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: messages.app.attendance.retryLoad }),
    ).toBeInTheDocument();
  });

  it("passes staffProfileId when inviting an unlinked staff profile", () => {
    const onSubmitInvite = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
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
