import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TimetableView } from "@/components/timetable/timetable-view";
import { ApiProblemError } from "@/lib/api/client";
import { ErrorCode } from "@/lib/api/generated/model";
import messages from "../../messages/en.json";

let mockPermissions: string[] = [
  "timetable.slot.read",
  "timetable.slot.write",
  "timetable.leave.request",
  "timetable.leave.approve",
  "academic.class.read",
  "people.staff.read",
];

const createSlotMock = vi.fn();
const updateSlotMock = vi.fn();
const approveLeaveMock = vi.fn();

vi.mock("@/lib/auth/auth-context", () => ({
  useAuth: () => ({
    user: { id: "user-asha", email: "asha@school.edu", roles: ["principal"] },
  }),
}));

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
  useAcademicControllerListSubjects: () => ({
    data: [{ id: "sub-1", name: "Mathematics", code: "MATH" }],
  }),
}));

vi.mock("@/lib/api/generated/endpoints/people-directory/people-directory", () => ({
  usePeopleControllerListStaff: () => ({
    data: {
      items: [
        { id: "staff-1", userId: "user-asha", firstName: "Asha", lastName: "Rao" },
        { id: "staff-2", userId: "user-other", firstName: "Vikram", lastName: "Singh" },
      ],
    },
  }),
}));

vi.mock("@/lib/api/generated/endpoints/timetable/timetable", () => ({
  getTimetableControllerListPeriodsQueryKey: () => ["timetable", "periods"],
  getTimetableControllerListRoomsQueryKey: () => ["timetable", "rooms"],
  getTimetableControllerListSlotsQueryKey: () => ["timetable", "slots"],
  getTimetableControllerListLeavesQueryKey: () => ["timetable", "leaves"],
  getTimetableControllerListSubstitutionsQueryKey: () => ["timetable", "substitutions"],
  useTimetableControllerListPeriods: () => ({
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    data: [{ id: "per-1", name: "Period 1", startMinute: 540, endMinute: 585, sortOrder: 1 }],
  }),
  useTimetableControllerListRooms: () => ({
    data: [{ id: "room-1", name: "Room 101", building: [], capacity: 40, isActive: true }],
  }),
  useTimetableControllerListSlots: () => ({
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    data: [
      {
        id: "slot-1",
        sectionId: "sec-1",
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
      {
        id: "slot-2",
        sectionId: "sec-1",
        sectionName: "A",
        className: "VIII",
        subjectId: "sub-1",
        subjectName: "Science",
        subjectCode: "SCI",
        teacherStaffId: "staff-2",
        teacher: { firstName: "Vikram", lastName: "Singh" },
        roomId: null,
        roomName: [],
        periodId: "per-1",
        periodName: "Period 1",
        startMinute: 540,
        endMinute: 585,
        dayOfWeek: 2,
        effectiveFrom: "2026-04-01",
        effectiveTo: "2027-03-31",
      },
    ],
  }),
  useTimetableControllerListLeaves: () => ({
    data: [
      {
        id: "leave-1",
        staffName: "Asha Rao",
        status: "pending",
        startDate: "2026-05-01",
        endDate: "2026-05-02",
      },
    ],
  }),
  useTimetableControllerListSubstitutions: () => ({
    data: [],
  }),
  timetableControllerCreateSlot: (...args: unknown[]) => createSlotMock(...args),
  timetableControllerUpdateSlot: (...args: unknown[]) => updateSlotMock(...args),
  timetableControllerApproveLeave: (...args: unknown[]) => approveLeaveMock(...args),
}));

function renderTimetable() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <TimetableView />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("TimetableView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPermissions = [
      "timetable.slot.read",
      "timetable.slot.write",
      "timetable.leave.request",
      "timetable.leave.approve",
      "academic.class.read",
      "people.staff.read",
    ];
  });

  it("renders weekly schedule grid with period and slot details", () => {
    renderTimetable();
    expect(screen.getByText("Period 1")).toBeInTheDocument();
    expect(screen.getByText("09:00–09:45")).toBeInTheDocument();
    expect(screen.getByText("Mathematics")).toBeInTheDocument();
    expect(screen.getByText("Asha Rao · Room 101")).toBeInTheDocument();
  });

  it("hides write controls for read-only roles lacking timetable.slot.write", () => {
    mockPermissions = ["timetable.slot.read"];
    renderTimetable();
    expect(screen.getByText("Mathematics")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add slot/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit slot/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete slot/i })).not.toBeInTheDocument();
  });

  it("supports pointer-event drag and drop (touch/mouse) and keyboard move alternative", async () => {
    updateSlotMock.mockResolvedValue({ id: "slot-1" });
    const { container } = renderTimetable();

    // Pointer drag-and-drop: drag slot-1 handle to Wednesday (day 3) cell
    const targetCell = container.querySelector('[data-tt-cell="per-1:3"]') as HTMLElement;
    const origElemFromPoint = document.elementFromPoint;
    document.elementFromPoint = vi.fn().mockReturnValue(targetCell);

    try {
      const handles = screen.getAllByLabelText(messages.app.timetable.dragSlotHandle);
      fireEvent.pointerDown(handles[0] as HTMLElement, { pointerId: 1, clientX: 10, clientY: 10 });
      fireEvent.pointerMove(handles[0] as HTMLElement, { pointerId: 1, clientX: 200, clientY: 10 });
      fireEvent.pointerUp(handles[0] as HTMLElement, { pointerId: 1, clientX: 200, clientY: 10 });

      await waitFor(() => {
        expect(updateSlotMock).toHaveBeenCalledWith(
          "slot-1",
          expect.objectContaining({ periodId: "per-1", dayOfWeek: 3 }),
        );
      });
    } finally {
      document.elementFromPoint = origElemFromPoint;
    }

    // Keyboard alternative: Move slot button -> dialog -> select Thursday (4) -> Confirm
    updateSlotMock.mockClear();
    const moveButtons = screen.getAllByRole("button", { name: messages.app.timetable.moveSlot });
    fireEvent.click(moveButtons[0] as HTMLElement);
    fireEvent.change(screen.getByLabelText(messages.app.timetable.dayLabel), {
      target: { value: "4" },
    });
    fireEvent.click(screen.getByRole("button", { name: messages.app.timetable.confirm }));

    await waitFor(() => {
      expect(updateSlotMock).toHaveBeenCalledWith(
        "slot-1",
        expect.objectContaining({ periodId: "per-1", dayOfWeek: 4 }),
      );
    });
  });

  it("switches to Teacher View (My schedule) showing only the teacher's own slots", () => {
    renderTimetable();
    expect(screen.getByText("Mathematics")).toBeInTheDocument();
    expect(screen.getByText("Science")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: messages.app.timetable.viewTeacherSchedule }),
    );
    expect(screen.getByText("Mathematics")).toBeInTheDocument();
    expect(screen.queryByText("Science")).not.toBeInTheDocument();
  });

  it("shows conflict banner on 409 CONFLICT when creating a double-booked slot", async () => {
    createSlotMock.mockRejectedValueOnce(
      new ApiProblemError(409, { code: ErrorCode.CONFLICT, detail: "Teacher double booked" }),
    );
    renderTimetable();

    fireEvent.click(screen.getByRole("button", { name: /add slot/i }));
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(messages.app.timetable.errorConflict);
    });
  });

  it("allows principal with timetable.leave.approve to approve pending leave", async () => {
    approveLeaveMock.mockResolvedValueOnce({ id: "leave-1", status: "approved" });
    renderTimetable();

    fireEvent.click(screen.getByRole("tab", { name: /leave & substitutions/i }));
    fireEvent.click(screen.getByRole("button", { name: /^approve$/i }));

    await waitFor(() => {
      expect(approveLeaveMock).toHaveBeenCalledWith("leave-1", {});
    });
  });
});
