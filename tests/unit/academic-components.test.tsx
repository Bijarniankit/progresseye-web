import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { TeacherAssignmentCell } from "@/components/academic/academic-shared";
import { AcademicYearsView } from "@/components/academic/academic-years-view";
import { ApiProblemError } from "@/lib/api/client";
import { ErrorCode } from "@/lib/api/generated/model";
import messages from "../../messages/en.json";

const createYearMock = vi.fn();
const deleteYearMock = vi.fn();
const refetchYearsMock = vi.fn();

vi.mock("@/components/app/app-session-gate", () => ({
  useAppWorkspace: () => ({
    effectivePermissions: ["academic.year.manage", "academic.class.read", "academic.class.write"],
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
    activeYear: {
      id: "11111111-1111-4111-8111-111111111001",
      name: "AY 2026-27",
      startDate: "2026-04-01",
      endDate: "2027-03-31",
      isCurrent: true,
      createdAt: "2026-04-01T00:00:00.000Z",
      updatedAt: "2026-04-01T00:00:00.000Z",
    },
    selectedYear: {
      id: "11111111-1111-4111-8111-111111111001",
      name: "AY 2026-27",
      startDate: "2026-04-01",
      endDate: "2027-03-31",
      isCurrent: true,
      createdAt: "2026-04-01T00:00:00.000Z",
      updatedAt: "2026-04-01T00:00:00.000Z",
    },
    selectedYearId: "11111111-1111-4111-8111-111111111001",
    setSelectedYearId: vi.fn(),
    isLoading: false,
    canViewYears: true,
    refetchYears: refetchYearsMock,
  }),
}));

vi.mock("@/lib/api/generated/endpoints/academic-structure/academic-structure", () => ({
  useAcademicControllerListTerms: () => ({ data: [], refetch: vi.fn() }),
  getAcademicControllerListTermsQueryKey: () => ["/api/v1/academic/terms"],
  academicControllerCreateYear: (...args: unknown[]) => createYearMock(...args),
  academicControllerUpdateYear: vi.fn(),
  academicControllerActivateYear: vi.fn(),
  academicControllerDeleteYear: (...args: unknown[]) => deleteYearMock(...args),
  academicControllerCreateTerm: vi.fn(),
  academicControllerUpdateTerm: vi.fn(),
  academicControllerDeleteTerm: vi.fn(),
}));

function renderWithIntl(ui: React.ReactNode) {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={messages}>
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("Phase 15a Academic UI Components", () => {
  it("pre-fills April to March default dates when opening Add academic year dialog and maps STRUCTURE_IN_USE", async () => {
    deleteYearMock.mockRejectedValueOnce(
      new ApiProblemError(409, {
        code: ErrorCode.STRUCTURE_IN_USE,
        detail: "Cannot delete active year",
      }),
    );

    renderWithIntl(<AcademicYearsView />);
    fireEvent.click(screen.getByRole("button", { name: /Add academic year/i }));

    const startInput = screen.getByLabelText("Start date") as HTMLInputElement;
    const endInput = screen.getByLabelText("End date") as HTMLInputElement;
    expect(startInput.value).toMatch(/^\d{4}-04-01$/);
    expect(endInput.value).toMatch(/^\d{4}-03-31$/);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: /Delete/i }));
    const confirmButtons = screen.getAllByRole("button", { name: "Delete" });
    const confirmButton = confirmButtons[confirmButtons.length - 1];
    if (!confirmButton) throw new Error("Expected delete confirm button");
    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Cannot delete this record while active child records exist or it is currently active.",
      );
    });
    expect(screen.getByText("AY 2026-27")).toBeInTheDocument();
    expect(screen.getByText("1 Apr 2026")).toBeInTheDocument();
    expect(screen.getByText("31 Mar 2027")).toBeInTheDocument();
    expect(screen.getByText("1 April 2026 to 31 March 2027")).toBeInTheDocument();
  });

  it("keeps Add academic year dialog open, shows validation error, and preserves typed values when saving fails", async () => {
    createYearMock.mockRejectedValueOnce(
      new ApiProblemError(400, {
        code: ErrorCode.VALIDATION_ERROR,
        detail: "Validation failed",
        invalidParams: [{ name: "endDate", reason: "End date must be after start date" }],
      }),
    );

    renderWithIntl(<AcademicYearsView />);
    fireEvent.click(screen.getByRole("button", { name: /Add academic year/i }));

    const nameInput = screen.getByLabelText("Academic year name") as HTMLInputElement;
    const startInput = screen.getByLabelText("Start date") as HTMLInputElement;
    const endInput = screen.getByLabelText("End date") as HTMLInputElement;

    fireEvent.change(nameInput, { target: { value: "AY 2028-29" } });
    fireEvent.change(startInput, { target: { value: "2028-04-01" } });
    fireEvent.change(endInput, { target: { value: "2028-03-01" } });

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("End date must be after start date");
    });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(nameInput.value).toBe("AY 2028-29");
    expect(startInput.value).toBe("2028-04-01");
    expect(endInput.value).toBe("2028-03-01");
  });

  it("renders unavailable teacher warnings for inactive, deleted, and role_removed states with Reassign action", () => {
    const onAssign = vi.fn();
    const { rerender } = render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <TeacherAssignmentCell
          teacher={{
            id: "11111111-1111-4111-8111-111111111099",
            firstName: "Ravi",
            lastName: "Kumar",
            isAvailable: false,
            unavailableReason: "inactive",
          }}
          canWrite={true}
          onAssignClick={onAssign}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(/Assigned teacher account is inactive/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reassign" })).toBeInTheDocument();

    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <TeacherAssignmentCell
          teacher={{
            id: "11111111-1111-4111-8111-111111111099",
            firstName: "Ravi",
            lastName: "Kumar",
            isAvailable: false,
            unavailableReason: "deleted",
          }}
          canWrite={true}
          onAssignClick={onAssign}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(/Assigned teacher account was deleted/i)).toBeInTheDocument();

    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <TeacherAssignmentCell
          teacher={{
            id: "11111111-1111-4111-8111-111111111099",
            firstName: "Ravi",
            lastName: "Kumar",
            isAvailable: false,
            unavailableReason: "role_removed",
          }}
          canWrite={true}
          onAssignClick={onAssign}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(/Teacher role was removed/i)).toBeInTheDocument();
  });
});
