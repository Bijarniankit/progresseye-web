import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import {
  UnsavedChangesProvider,
  useUnsavedChanges,
} from "@/components/app/unsaved-changes-context";
import { MarksGrid, type MarksGridRow } from "@/components/assessment/marks-grid";
import enMessages from "../../messages/en.json";

function buildRows(count: number): MarksGridRow[] {
  return Array.from({ length: count }, (_, idx) => ({
    studentId: `stu-${idx + 1}`,
    admissionNumber: `2026/${String(idx + 1).padStart(4, "0")}`,
    studentName: `Student ${idx + 1}`,
    status: "present",
    marksObtained: null,
    version: null,
    isLocked: false,
  }));
}

function NavProbe() {
  const { requestLeave } = useUnsavedChanges();
  const [navigated, setNavigated] = React.useState(false);
  return (
    <div>
      <button type="button" onClick={() => requestLeave(() => setNavigated(true))}>
        Leave Grid
      </button>
      {navigated ? <span>Navigated away</span> : null}
    </div>
  );
}

function renderWithProviders(ui: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <UnsavedChangesProvider>{ui}</UnsavedChangesProvider>
    </NextIntlClientProvider>,
  );
}

describe("Assessment MarksGrid (Phase 17)", () => {
  it("enters marks for 40 students using keyboard only (Enter/ArrowDown) and saves all 40", async () => {
    const onSave = vi.fn().mockResolvedValue({ ok: true });
    renderWithProviders(
      <MarksGrid rows={buildRows(40)} maxMarks={100} canEdit={true} onSave={onSave} />,
    );

    const firstInput = screen.getByLabelText("Marks for Student 1") as HTMLInputElement;
    firstInput.focus();
    expect(document.activeElement).toBe(firstInput);

    for (let i = 0; i < 40; i++) {
      const active = document.activeElement as HTMLInputElement;
      expect(active).toBe(screen.getByLabelText(`Marks for Student ${i + 1}`));
      fireEvent.change(active, { target: { value: String(50 + (i % 50)) } });
      if (i < 39) {
        fireEvent.keyDown(active, { key: "Enter" });
      }
    }

    const saveBtn = screen.getByRole("button", { name: /Save Marks/i });
    fireEvent.click(saveBtn);

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]?.[0]).toHaveLength(40);
  });

  it("allows only one save in flight at a time", async () => {
    let resolveSave!: (val: { ok: true }) => void;
    const onSave = vi.fn(
      () =>
        new Promise<{ ok: true }>((resolve) => {
          resolveSave = resolve;
        }),
    );

    renderWithProviders(
      <MarksGrid rows={buildRows(2)} maxMarks={100} canEdit={true} onSave={onSave} />,
    );

    fireEvent.change(screen.getByLabelText("Marks for Student 1"), { target: { value: "80" } });
    const saveBtn = screen.getByRole("button", { name: /Save Marks/i });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /Saving/i })).toBeDisabled();

    resolveSave({ ok: true });
    await waitFor(() => expect(screen.getByRole("button", { name: /Save Marks/i })).toBeDisabled());
  });

  it("shows both user and server values on 409 conflict and lets user keep or accept", async () => {
    const onSave = vi.fn().mockResolvedValue({
      ok: false,
      errorMessage: "Marks changed on the server",
      conflicts: [
        {
          studentId: "stu-1",
          studentName: "Student 1",
          yoursStatus: "present",
          yoursMarks: "85",
          serverStatus: "present",
          serverMarks: 88,
          serverVersion: 2,
        },
      ],
    });

    renderWithProviders(
      <MarksGrid rows={buildRows(1)} maxMarks={100} canEdit={true} onSave={onSave} />,
    );

    fireEvent.change(screen.getByLabelText("Marks for Student 1"), { target: { value: "85" } });
    fireEvent.click(screen.getByRole("button", { name: /Save Marks/i }));

    await waitFor(() => expect(screen.getByText(/Your value/i)).toBeInTheDocument());
    expect(screen.getByText("85")).toBeInTheDocument();
    expect(screen.getByText("88")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Keep mine/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Accept server/i })).toBeInTheDocument();
  });

  it("protects unsaved marks on navigation until discarded", async () => {
    const onSave = vi.fn().mockResolvedValue({ ok: true });
    renderWithProviders(
      <>
        <NavProbe />
        <MarksGrid rows={buildRows(1)} maxMarks={100} canEdit={true} onSave={onSave} />
      </>,
    );

    fireEvent.change(screen.getByLabelText("Marks for Student 1"), { target: { value: "90" } });
    fireEvent.click(screen.getByRole("button", { name: "Leave Grid" }));

    expect(screen.getByText("Unsaved attendance marks")).toBeInTheDocument();
    expect(screen.queryByText("Navigated away")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Discard unsaved marks/i }));
    await waitFor(() => expect(screen.getByText("Navigated away")).toBeInTheDocument());
  });
});
