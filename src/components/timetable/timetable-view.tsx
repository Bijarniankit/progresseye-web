"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowUpDown,
  CalendarClock,
  Check,
  GripVertical,
  Pencil,
  Plus,
  Printer,
  Trash2,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { useAppWorkspace } from "@/components/app/app-session-gate";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAcademicYear } from "@/lib/academic/academic-year-context";
import { ApiProblemError } from "@/lib/api/client";
import {
  useAcademicControllerListSections,
  useAcademicControllerListSubjects,
} from "@/lib/api/generated/endpoints/academic-structure/academic-structure";
import { usePeopleControllerListStaff } from "@/lib/api/generated/endpoints/people-directory/people-directory";
import {
  getTimetableControllerListLeavesQueryKey,
  getTimetableControllerListPeriodsQueryKey,
  getTimetableControllerListRoomsQueryKey,
  getTimetableControllerListSlotsQueryKey,
  getTimetableControllerListSubstitutionsQueryKey,
  timetableControllerApproveLeave,
  timetableControllerCancelLeave,
  timetableControllerCancelSubstitution,
  timetableControllerCreateLeaveRequest,
  timetableControllerCreatePeriod,
  timetableControllerCreateRoom,
  timetableControllerCreateSlot,
  timetableControllerCreateSubstitution,
  timetableControllerDeletePeriod,
  timetableControllerDeleteRoom,
  timetableControllerDeleteSlot,
  timetableControllerRejectLeave,
  timetableControllerRevokeLeave,
  timetableControllerUpdatePeriod,
  timetableControllerUpdateRoom,
  timetableControllerUpdateSlot,
  useTimetableControllerListLeaves,
  useTimetableControllerListPeriods,
  useTimetableControllerListRooms,
  useTimetableControllerListSlots,
  useTimetableControllerListSubstitutions,
} from "@/lib/api/generated/endpoints/timetable/timetable";
import type {
  TeacherLeaveResponseDto,
  TimetablePeriodResponseDto,
  TimetableRoomResponseDto,
  TimetableSlotResponseDto,
} from "@/lib/api/generated/model";
import { useAuth } from "@/lib/auth/auth-context";
import { cn } from "@/lib/utils";

type TimetableTab = "schedule" | "leaves" | "setup";

const WEEK_DAYS = [1, 2, 3, 4, 5, 6] as const;

function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function parseTimeToMinutes(value: string): number {
  const [hStr, mStr] = value.split(":");
  const h = Number.parseInt(hStr ?? "0", 10);
  const m = Number.parseInt(mStr ?? "0", 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return Math.max(0, Math.min(1440, h * 60 + m));
}

function mapTimetableError(
  err: unknown,
  t: ReturnType<typeof useTranslations<"app.timetable">>,
): string {
  if (err instanceof ApiProblemError) {
    const code = err.problem.code;
    if (code === "CONFLICT") return t("errorConflict");
    if (code === "VALIDATION_ERROR" || code === "BAD_REQUEST") return t("errorValidation");
    if (code === "FORBIDDEN_INSUFFICIENT_PERMISSIONS" || code === "FORBIDDEN") {
      return t("errorForbidden");
    }
    if (code === "NOT_FOUND") return t("errorNotFound");
    if (code === "RATE_LIMIT_EXCEEDED") return t("errorRateLimit");
  }
  return t("errorGeneric");
}

function getRoomLabel(roomName: string[] | string | null | undefined): string {
  if (Array.isArray(roomName)) return roomName[0] ?? "";
  return typeof roomName === "string" ? roomName : "";
}

export function TimetableView() {
  const t = useTranslations("app.timetable");
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { effectivePermissions, actorRoles } = useAppWorkspace();
  const { years, selectedYearId } = useAcademicYear();

  const permSet = React.useMemo(() => new Set(effectivePermissions), [effectivePermissions]);
  const canReadSlots = permSet.has("timetable.slot.read");
  const canWriteSlots = permSet.has("timetable.slot.write");
  const canRequestLeave = permSet.has("timetable.leave.request");
  const canApproveLeave = permSet.has("timetable.leave.approve");
  const canReadStaff = permSet.has("people.staff.read");
  const canReadAcademic = permSet.has("academic.class.read") || permSet.has("academic.year.manage");

  const activeYear = React.useMemo(
    () => years.find((y) => y.id === selectedYearId) ?? years.find((y) => y.isCurrent) ?? years[0],
    [years, selectedYearId],
  );
  const effectiveYearId = selectedYearId ?? activeYear?.id ?? "";

  const [tab, setTab] = React.useState<TimetableTab>(canReadSlots ? "schedule" : "leaves");
  const [scheduleView, setScheduleView] = React.useState<"all" | "teacher">(
    !canWriteSlots && actorRoles.includes("teacher") ? "teacher" : "all",
  );
  const hasAutoSelectedTabRef = React.useRef(false);
  React.useEffect(() => {
    if (canReadSlots && !hasAutoSelectedTabRef.current) {
      hasAutoSelectedTabRef.current = true;
      setTab("schedule");
    }
  }, [canReadSlots]);
  React.useEffect(() => {
    if (!canWriteSlots && actorRoles.includes("teacher")) {
      setScheduleView("teacher");
    }
  }, [canWriteSlots, actorRoles]);
  const [selectedSectionId, setSelectedSectionId] = React.useState<string>("");
  const [bannerError, setBannerError] = React.useState<string | null>(null);
  const [draggingSlot, setDraggingSlot] = React.useState<TimetableSlotResponseDto | null>(null);
  const [dragTargetCell, setDragTargetCell] = React.useState<string | null>(null);
  const [moveSlotTarget, setMoveSlotTarget] = React.useState<TimetableSlotResponseDto | null>(null);
  const [movePeriodId, setMovePeriodId] = React.useState("");
  const [moveDay, setMoveDay] = React.useState<number>(1);
  const [bannerSuccess, setBannerSuccess] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Queries
  const sectionsQuery = useAcademicControllerListSections(
    effectiveYearId ? { academicYearId: effectiveYearId } : undefined,
    { query: { enabled: canReadAcademic && Boolean(effectiveYearId), retry: false } },
  );
  const subjectsQuery = useAcademicControllerListSubjects(undefined, {
    query: { enabled: canReadAcademic, retry: false },
  });
  const staffQuery = usePeopleControllerListStaff(
    { limit: 100 },
    { query: { enabled: canReadStaff, retry: false } },
  );

  const periodsQuery = useTimetableControllerListPeriods(
    effectiveYearId ? { academicYearId: effectiveYearId } : undefined,
    { query: { enabled: canReadSlots, retry: false } },
  );
  const roomsQuery = useTimetableControllerListRooms(undefined, {
    query: { enabled: canReadSlots, retry: false },
  });
  const slotsQuery = useTimetableControllerListSlots(
    {
      ...(effectiveYearId ? { academicYearId: effectiveYearId } : {}),
      ...(selectedSectionId ? { sectionId: selectedSectionId } : {}),
    },
    { query: { enabled: canReadSlots, retry: false } },
  );
  const leavesQuery = useTimetableControllerListLeaves(undefined, {
    query: { enabled: canRequestLeave || canApproveLeave, retry: false },
  });
  const subsQuery = useTimetableControllerListSubstitutions(undefined, {
    query: { enabled: canReadSlots, retry: false },
  });

  const sections = sectionsQuery.data ?? [];
  const subjects = subjectsQuery.data ?? [];
  const staffList = staffQuery.data?.items ?? [];
  const periods = React.useMemo(
    () => [...(periodsQuery.data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder),
    [periodsQuery.data],
  );
  const rooms = roomsQuery.data ?? [];
  const slots = slotsQuery.data ?? [];
  const leaves = leavesQuery.data ?? [];
  const substitutions = subsQuery.data ?? [];

  const ownStaffId = React.useMemo(
    () => staffList.find((s) => s.userId === user?.id)?.id ?? null,
    [staffList, user?.id],
  );

  const displayedSlots = React.useMemo(() => {
    if (scheduleView === "teacher" && ownStaffId) {
      return slots.filter((s) => s.teacherStaffId === ownStaffId);
    }
    return slots;
  }, [scheduleView, ownStaffId, slots]);

  const handleMoveSlot = async (
    slot: TimetableSlotResponseDto,
    targetPeriodId: string,
    targetDay: number,
  ) => {
    if (slot.periodId === targetPeriodId && slot.dayOfWeek === targetDay) return;
    setBannerError(null);
    setBannerSuccess(null);
    setBusy(true);
    try {
      await timetableControllerUpdateSlot(slot.id, {
        subjectId: slot.subjectId,
        teacherStaffId: slot.teacherStaffId,
        roomId: typeof slot.roomId === "string" ? slot.roomId : null,
        periodId: targetPeriodId,
        dayOfWeek: targetDay,
        effectiveFrom: slot.effectiveFrom.slice(0, 10),
        effectiveTo: slot.effectiveTo.slice(0, 10),
      });
      await invalidateTimetable();
      setBannerSuccess(t("slotSaved"));
    } catch (err) {
      setBannerError(mapTimetableError(err, t));
    } finally {
      setBusy(false);
    }
  };

  React.useEffect(() => {
    if (!selectedSectionId && sections.length > 0 && canWriteSlots) {
      setSelectedSectionId(sections[0]?.id ?? "");
    }
  }, [sections, selectedSectionId, canWriteSlots]);

  // Slot dialog state
  const [slotDialogOpen, setSlotDialogOpen] = React.useState(false);
  const [editingSlot, setEditingSlot] = React.useState<TimetableSlotResponseDto | null>(null);
  const [slotSectionId, setSlotSectionId] = React.useState("");
  const [slotSubjectId, setSlotSubjectId] = React.useState("");
  const [slotTeacherId, setSlotTeacherId] = React.useState("");
  const [slotRoomId, setSlotRoomId] = React.useState("");
  const [slotPeriodId, setSlotPeriodId] = React.useState("");
  const [slotDay, setSlotDay] = React.useState<number>(1);
  const [slotFrom, setSlotFrom] = React.useState("");
  const [slotTo, setSlotTo] = React.useState("");

  // Period dialog state
  const [periodDialogOpen, setPeriodDialogOpen] = React.useState(false);
  const [editingPeriod, setEditingPeriod] = React.useState<TimetablePeriodResponseDto | null>(null);
  const [periodName, setPeriodName] = React.useState("");
  const [periodStart, setPeriodStart] = React.useState("09:00");
  const [periodEnd, setPeriodEnd] = React.useState("09:45");
  const [periodOrder, setPeriodOrder] = React.useState("1");

  // Room dialog state
  const [roomDialogOpen, setRoomDialogOpen] = React.useState(false);
  const [editingRoom, setEditingRoom] = React.useState<TimetableRoomResponseDto | null>(null);
  const [roomName, setRoomName] = React.useState("");
  const [roomCode, setRoomCode] = React.useState("");
  const [roomCapacity, setRoomCapacity] = React.useState("40");

  // Leave dialog state
  const [leaveDialogOpen, setLeaveDialogOpen] = React.useState(false);
  const [leaveStart, setLeaveStart] = React.useState("");
  const [leaveEnd, setLeaveEnd] = React.useState("");
  const [leaveReason, setLeaveReason] = React.useState("");
  const [leaveStaffId, setLeaveStaffId] = React.useState("");

  // Reject/Revoke note dialog
  const [leaveActionTarget, setLeaveActionTarget] = React.useState<{
    leave: TeacherLeaveResponseDto;
    mode: "reject" | "revoke";
  } | null>(null);
  const [leaveDecisionNote, setLeaveDecisionNote] = React.useState("");

  // Substitution dialog state
  const [subDialogOpen, setSubDialogOpen] = React.useState(false);
  const [subSlotId, setSubSlotId] = React.useState("");
  const [subDate, setSubDate] = React.useState("");
  const [subStaffId, setSubStaffId] = React.useState("");
  const [subLeaveId, setSubLeaveId] = React.useState("");
  const [subNotes, setSubNotes] = React.useState("");

  const openCreateSlot = (presetPeriodId?: string, presetDay?: number) => {
    setBannerError(null);
    setEditingSlot(null);
    setSlotSectionId(selectedSectionId || sections[0]?.id || "");
    setSlotSubjectId(subjects[0]?.id ?? "");
    setSlotTeacherId(staffList[0]?.id ?? "");
    setSlotRoomId("");
    setSlotPeriodId(presetPeriodId || periods[0]?.id || "");
    setSlotDay(presetDay ?? 1);
    setSlotFrom(activeYear?.startDate.slice(0, 10) ?? "2026-04-01");
    setSlotTo(activeYear?.endDate.slice(0, 10) ?? "2027-03-31");
    setSlotDialogOpen(true);
  };

  const openEditSlot = (slot: TimetableSlotResponseDto) => {
    setBannerError(null);
    setEditingSlot(slot);
    setSlotSectionId(slot.sectionId);
    setSlotSubjectId(slot.subjectId);
    setSlotTeacherId(slot.teacherStaffId);
    setSlotRoomId(typeof slot.roomId === "string" ? slot.roomId : "");
    setSlotPeriodId(slot.periodId);
    setSlotDay(slot.dayOfWeek);
    setSlotFrom(slot.effectiveFrom.slice(0, 10));
    setSlotTo(slot.effectiveTo.slice(0, 10));
    setSlotDialogOpen(true);
  };

  const invalidateTimetable = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getTimetableControllerListPeriodsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getTimetableControllerListRoomsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getTimetableControllerListSlotsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getTimetableControllerListLeavesQueryKey() }),
      queryClient.invalidateQueries({
        queryKey: getTimetableControllerListSubstitutionsQueryKey(),
      }),
    ]);
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError(null);
    setBannerSuccess(null);
    setBusy(true);
    try {
      if (editingSlot) {
        await timetableControllerUpdateSlot(editingSlot.id, {
          subjectId: slotSubjectId,
          teacherStaffId: slotTeacherId,
          roomId: slotRoomId || null,
          periodId: slotPeriodId,
          dayOfWeek: slotDay,
          effectiveFrom: slotFrom,
          effectiveTo: slotTo,
        });
      } else {
        await timetableControllerCreateSlot({
          academicYearId: effectiveYearId,
          sectionId: slotSectionId,
          subjectId: slotSubjectId,
          teacherStaffId: slotTeacherId,
          roomId: slotRoomId || null,
          periodId: slotPeriodId,
          dayOfWeek: slotDay,
          effectiveFrom: slotFrom,
          effectiveTo: slotTo,
        });
      }
      setSlotDialogOpen(false);
      await invalidateTimetable();
      setBannerSuccess(t("slotSaved"));
    } catch (err) {
      setBannerError(mapTimetableError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSlot = async (slotId: string) => {
    setBannerError(null);
    setBannerSuccess(null);
    setBusy(true);
    try {
      await timetableControllerDeleteSlot(slotId);
      await invalidateTimetable();
      setBannerSuccess(t("slotDeleted"));
    } catch (err) {
      setBannerError(mapTimetableError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleSavePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError(null);
    setBusy(true);
    try {
      const sortOrder = Number.parseInt(periodOrder, 10) || 1;
      const startMinute = parseTimeToMinutes(periodStart);
      const endMinute = parseTimeToMinutes(periodEnd);
      if (editingPeriod) {
        await timetableControllerUpdatePeriod(editingPeriod.id, {
          name: periodName.trim(),
          startMinute,
          endMinute,
          sortOrder,
        });
      } else {
        await timetableControllerCreatePeriod({
          academicYearId: effectiveYearId,
          name: periodName.trim(),
          startMinute,
          endMinute,
          sortOrder,
        });
      }
      setPeriodDialogOpen(false);
      await invalidateTimetable();
      setBannerSuccess(t("periodSaved"));
    } catch (err) {
      setBannerError(mapTimetableError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePeriod = async (id: string) => {
    setBannerError(null);
    setBusy(true);
    try {
      await timetableControllerDeletePeriod(id);
      await invalidateTimetable();
    } catch (err) {
      setBannerError(mapTimetableError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError(null);
    setBusy(true);
    try {
      const capacity = roomCapacity.trim() ? Number.parseInt(roomCapacity, 10) : null;
      if (editingRoom) {
        await timetableControllerUpdateRoom(editingRoom.id, {
          name: roomName.trim(),
          building: roomCode.trim() || null,
          capacity,
        });
      } else {
        await timetableControllerCreateRoom({
          name: roomName.trim(),
          building: roomCode.trim() || null,
          capacity,
        });
      }
      setRoomDialogOpen(false);
      await invalidateTimetable();
      setBannerSuccess(t("roomSaved"));
    } catch (err) {
      setBannerError(mapTimetableError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRoom = async (id: string) => {
    setBannerError(null);
    setBusy(true);
    try {
      await timetableControllerDeleteRoom(id);
      await invalidateTimetable();
    } catch (err) {
      setBannerError(mapTimetableError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError(null);
    setBusy(true);
    try {
      await timetableControllerCreateLeaveRequest({
        ...(leaveStaffId ? { staffProfileId: leaveStaffId } : {}),
        startDate: leaveStart,
        endDate: leaveEnd,
        reason: leaveReason.trim(),
      });
      setLeaveDialogOpen(false);
      setLeaveReason("");
      await invalidateTimetable();
      setBannerSuccess(t("leaveSubmitted"));
    } catch (err) {
      setBannerError(mapTimetableError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleApproveLeave = async (id: string) => {
    setBannerError(null);
    setBusy(true);
    try {
      await timetableControllerApproveLeave(id, {});
      await invalidateTimetable();
      setBannerSuccess(t("leaveUpdated"));
    } catch (err) {
      setBannerError(mapTimetableError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleCancelLeave = async (id: string) => {
    setBannerError(null);
    setBusy(true);
    try {
      await timetableControllerCancelLeave(id);
      await invalidateTimetable();
      setBannerSuccess(t("leaveUpdated"));
    } catch (err) {
      setBannerError(mapTimetableError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmLeaveNoteAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveActionTarget) return;
    setBannerError(null);
    setBusy(true);
    try {
      if (leaveActionTarget.mode === "reject") {
        await timetableControllerRejectLeave(leaveActionTarget.leave.id, {
          reviewNote: leaveDecisionNote.trim() || undefined,
        });
      } else {
        await timetableControllerRevokeLeave(leaveActionTarget.leave.id, {
          reviewNote: leaveDecisionNote.trim() || undefined,
        });
      }
      setLeaveActionTarget(null);
      setLeaveDecisionNote("");
      await invalidateTimetable();
      setBannerSuccess(t("leaveUpdated"));
    } catch (err) {
      setBannerError(mapTimetableError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSubstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError(null);
    setBusy(true);
    try {
      await timetableControllerCreateSubstitution({
        slotId: subSlotId,
        substituteDate: subDate,
        substituteStaffId: subStaffId,
        leaveRequestId: subLeaveId || null,
        notes: subNotes.trim() || null,
      });
      setSubDialogOpen(false);
      setSubNotes("");
      await invalidateTimetable();
      setBannerSuccess(t("substitutionSaved"));
    } catch (err) {
      setBannerError(mapTimetableError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleCancelSubstitution = async (id: string) => {
    setBannerError(null);
    setBusy(true);
    try {
      await timetableControllerCancelSubstitution(id);
      await invalidateTimetable();
      setBannerSuccess(t("substitutionCancelled"));
    } catch (err) {
      setBannerError(mapTimetableError(err, t));
    } finally {
      setBusy(false);
    }
  };

  if (canReadSlots && periodsQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-72 w-full rounded-[var(--radius-xl)]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="space-y-1">
          <h1 className="font-display text-xl font-semibold tracking-tight text-[var(--color-text)]">
            {t("title")}
          </h1>
          <p className="text-sm text-[var(--color-text-muted)]">{t("subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canReadSlots && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-1.5"
              onClick={() => window.print()}
            >
              <Printer className="h-4 w-4" />
              {t("print")}
            </Button>
          )}
          {canWriteSlots && (
            <Button type="button" className="min-h-11 gap-1.5" onClick={() => openCreateSlot()}>
              <Plus className="h-4 w-4" />
              {t("addSlot")}
            </Button>
          )}
        </div>
      </div>

      {bannerError && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-[var(--radius-lg)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] p-4 text-sm text-[var(--color-danger-text)] flex items-start gap-2.5 print:hidden"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{bannerError}</span>
        </div>
      )}

      {bannerSuccess && (
        <div
          role="status"
          className="rounded-[var(--radius-lg)] border border-[var(--color-badge-success-border)] bg-[var(--color-badge-success-bg)] p-4 text-sm text-[var(--color-badge-success-text)] print:hidden"
        >
          {bannerSuccess}
        </div>
      )}

      <div
        role="tablist"
        aria-label={t("title")}
        className="flex flex-wrap sm:flex-nowrap gap-1 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-1 print:hidden"
      >
        {canReadSlots && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "schedule"}
            onClick={() => setTab("schedule")}
            className={cn(
              "min-h-11 flex-1 min-w-[130px] sm:min-w-0 whitespace-nowrap rounded-[var(--radius-md)] px-3 text-xs sm:text-sm font-medium",
              tab === "schedule"
                ? "bg-[var(--color-brand)] text-[var(--color-brand-foreground)]"
                : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
            )}
          >
            {t("tabSchedule")}
          </button>
        )}
        {(canRequestLeave || canApproveLeave || canReadSlots) && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "leaves"}
            onClick={() => setTab("leaves")}
            className={cn(
              "min-h-11 flex-1 min-w-[160px] sm:min-w-0 whitespace-nowrap rounded-[var(--radius-md)] px-3 text-xs sm:text-sm font-medium",
              tab === "leaves"
                ? "bg-[var(--color-brand)] text-[var(--color-brand-foreground)]"
                : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
            )}
          >
            {t("tabLeavesSubs")}
          </button>
        )}
        {canWriteSlots && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "setup"}
            onClick={() => setTab("setup")}
            className={cn(
              "min-h-11 flex-1 min-w-[140px] sm:min-w-0 whitespace-nowrap rounded-[var(--radius-md)] px-3 text-xs sm:text-sm font-medium",
              tab === "setup"
                ? "bg-[var(--color-brand)] text-[var(--color-brand-foreground)]"
                : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
            )}
          >
            {t("tabPeriodsRooms")}
          </button>
        )}
      </div>

      {tab === "schedule" && canReadSlots && (
        <div role="tabpanel" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            {canReadAcademic && sections.length > 0 && scheduleView === "all" ? (
              <div className="flex flex-wrap items-center gap-3">
                <Label htmlFor="tt-section-filter">{t("sectionLabel")}</Label>
                <select
                  id="tt-section-filter"
                  value={selectedSectionId}
                  onChange={(e) => setSelectedSectionId(e.target.value)}
                  className="min-h-11 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
                >
                  <option value="">{t("allSections")}</option>
                  {sections.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.displayName}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div />
            )}
            <fieldset className="flex gap-1.5 border-0 p-0 m-0" aria-label={t("scheduleViewLabel")}>
              <Button
                type="button"
                size="sm"
                variant={scheduleView === "all" ? "default" : "outline"}
                className="min-h-11"
                onClick={() => setScheduleView("all")}
              >
                {t("viewAllSchedules")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={scheduleView === "teacher" ? "default" : "outline"}
                className="min-h-11"
                onClick={() => setScheduleView("teacher")}
              >
                {t("viewTeacherSchedule")}
              </Button>
            </fieldset>
          </div>

          {periodsQuery.isError || slotsQuery.isError ? (
            <div
              role="alert"
              className="rounded-[var(--radius-xl)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] p-5 flex items-center justify-between gap-3"
            >
              <span className="text-sm text-[var(--color-danger-text)]">{t("errorGeneric")}</span>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  void periodsQuery.refetch();
                  void slotsQuery.refetch();
                }}
              >
                {t("retryLoad")}
              </Button>
            </div>
          ) : periods.length === 0 ? (
            <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 text-sm text-[var(--color-text-muted)]">
              {t("noPeriods")}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)]">
              <table className="w-full min-w-[720px] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
                    <th className="p-3 font-semibold text-[var(--color-text)]">{t("periodCol")}</th>
                    {WEEK_DAYS.map((day) => (
                      <th key={day} className="p-3 font-semibold text-[var(--color-text)]">
                        {t(`day${day}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {periods.map((period) => (
                    <tr
                      key={period.id}
                      className="border-b border-[var(--color-border)] last:border-b-0 align-top"
                    >
                      <td className="p-3 font-medium text-[var(--color-text)] whitespace-nowrap">
                        <div>{period.name}</div>
                        <div className="text-xs text-[var(--color-text-muted)]">
                          {formatMinutes(period.startMinute)}–{formatMinutes(period.endMinute)}
                        </div>
                      </td>
                      {WEEK_DAYS.map((day) => {
                        const cellKey = `${period.id}:${day}`;
                        const cellSlots = displayedSlots.filter(
                          (s) => s.periodId === period.id && s.dayOfWeek === day,
                        );
                        return (
                          <td
                            key={day}
                            data-tt-cell={cellKey}
                            data-period-id={period.id}
                            data-day={String(day)}
                            className={cn(
                              "p-2 min-w-[130px] transition-colors",
                              dragTargetCell === cellKey && "bg-[var(--color-surface-subtle)]",
                            )}
                          >
                            <div className="space-y-1.5">
                              {cellSlots.map((slot) => {
                                const roomLbl = getRoomLabel(slot.roomName);
                                return (
                                  <div
                                    key={slot.id}
                                    data-slot-id={slot.id}
                                    className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-2 space-y-1"
                                  >
                                    <div className="flex items-start justify-between gap-1">
                                      <div className="font-semibold text-[var(--color-text)]">
                                        {slot.subjectName}
                                      </div>
                                      {canWriteSlots && (
                                        <button
                                          type="button"
                                          aria-label={t("dragSlotHandle")}
                                          className="touch-none cursor-grab select-none text-[var(--color-text-muted)] p-1 print:hidden"
                                          onPointerDown={(e) => {
                                            e.currentTarget.setPointerCapture?.(e.pointerId);
                                            setDraggingSlot(slot);
                                            setDragTargetCell(cellKey);
                                          }}
                                          onPointerMove={(e) => {
                                            if (!draggingSlot) return;
                                            const el = document.elementFromPoint(
                                              e.clientX,
                                              e.clientY,
                                            );
                                            const cell = el?.closest?.("[data-tt-cell]");
                                            const nextKey = cell?.getAttribute("data-tt-cell");
                                            if (nextKey) setDragTargetCell(nextKey);
                                          }}
                                          onPointerUp={(e) => {
                                            if (!draggingSlot) return;
                                            const el = document.elementFromPoint(
                                              e.clientX,
                                              e.clientY,
                                            );
                                            const cell = el?.closest?.("[data-tt-cell]");
                                            const pId = cell?.getAttribute("data-period-id");
                                            const dStr = cell?.getAttribute("data-day");
                                            const targetDay = dStr ? Number.parseInt(dStr, 10) : 0;
                                            const activeSlot = draggingSlot;
                                            setDraggingSlot(null);
                                            setDragTargetCell(null);
                                            if (pId && targetDay >= 1 && targetDay <= 7) {
                                              void handleMoveSlot(activeSlot, pId, targetDay);
                                            }
                                          }}
                                          onPointerCancel={() => {
                                            setDraggingSlot(null);
                                            setDragTargetCell(null);
                                          }}
                                        >
                                          <GripVertical
                                            className="h-3.5 w-3.5"
                                            aria-hidden="true"
                                          />
                                        </button>
                                      )}
                                    </div>
                                    <div className="text-xs text-[var(--color-text-muted)]">
                                      {slot.className}-{slot.sectionName}
                                    </div>
                                    <div className="text-xs text-[var(--color-text-muted)]">
                                      {slot.teacher.firstName} {slot.teacher.lastName}
                                      {roomLbl ? ` · ${roomLbl}` : ""}
                                    </div>
                                    {canWriteSlots && (
                                      <div className="flex gap-1 pt-1 print:hidden">
                                        <button
                                          type="button"
                                          aria-label={t("moveSlot")}
                                          onClick={() => {
                                            setMoveSlotTarget(slot);
                                            setMovePeriodId(slot.periodId);
                                            setMoveDay(slot.dayOfWeek);
                                          }}
                                          className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
                                        >
                                          <ArrowUpDown className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          aria-label={t("editSlot")}
                                          onClick={() => openEditSlot(slot)}
                                          className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
                                        >
                                          <Pencil className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          aria-label={t("deleteSlot")}
                                          disabled={busy}
                                          onClick={() => handleDeleteSlot(slot.id)}
                                          className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--color-border)] text-[var(--color-danger-text)]"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                              {canWriteSlots && (
                                <button
                                  type="button"
                                  onClick={() => openCreateSlot(period.id, day)}
                                  className="w-full min-h-9 rounded-[var(--radius-md)] border border-dashed border-[var(--color-border)] text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text)] print:hidden"
                                >
                                  + {t("assignSlotShort")}
                                </button>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "leaves" && (
        <div role="tabpanel" className="space-y-6">
          {(canRequestLeave || canApproveLeave) && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-[var(--color-text)]">
                  {t("leavesTitle")}
                </h2>
                {canRequestLeave && (
                  <Button
                    type="button"
                    className="min-h-11 gap-1.5"
                    onClick={() => {
                      setLeaveStart("");
                      setLeaveEnd("");
                      setLeaveReason("");
                      setLeaveStaffId("");
                      setLeaveDialogOpen(true);
                    }}
                  >
                    <CalendarClock className="h-4 w-4" />
                    {t("requestLeave")}
                  </Button>
                )}
              </div>

              {leaves.length === 0 ? (
                <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-5 text-sm text-[var(--color-text-muted)]">
                  {t("leavesEmpty")}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {leaves.map((lv) => (
                    <div
                      key={lv.id}
                      className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-[var(--color-text)]">
                            {lv.staffName}
                          </span>
                          <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text-muted)]">
                            {lv.status}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--color-text-muted)]">
                          {lv.startDate.slice(0, 10)} → {lv.endDate.slice(0, 10)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {canApproveLeave && lv.status === "pending" && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              className="min-h-11 gap-1"
                              disabled={busy}
                              onClick={() => handleApproveLeave(lv.id)}
                            >
                              <Check className="h-3.5 w-3.5" />
                              {t("approve")}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="min-h-11 gap-1"
                              disabled={busy}
                              onClick={() => {
                                setLeaveDecisionNote("");
                                setLeaveActionTarget({ leave: lv, mode: "reject" });
                              }}
                            >
                              <X className="h-3.5 w-3.5" />
                              {t("reject")}
                            </Button>
                          </>
                        )}
                        {canApproveLeave && lv.status === "approved" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="min-h-11"
                            disabled={busy}
                            onClick={() => {
                              setLeaveDecisionNote("");
                              setLeaveActionTarget({ leave: lv, mode: "revoke" });
                            }}
                          >
                            {t("revoke")}
                          </Button>
                        )}
                        {canRequestLeave && lv.status === "pending" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="min-h-11"
                            disabled={busy}
                            onClick={() => handleCancelLeave(lv.id)}
                          >
                            {t("cancelLeave")}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {canReadSlots && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-[var(--color-text)]">
                  {t("substitutionsTitle")}
                </h2>
                {canWriteSlots && slots.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 gap-1.5"
                    onClick={() => {
                      setSubSlotId(slots[0]?.id ?? "");
                      setSubDate("");
                      setSubStaffId(staffList[0]?.id ?? "");
                      setSubLeaveId("");
                      setSubNotes("");
                      setSubDialogOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4" />
                    {t("assignSubstitute")}
                  </Button>
                )}
              </div>

              {substitutions.length === 0 ? (
                <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-5 text-sm text-[var(--color-text-muted)]">
                  {t("substitutionsEmpty")}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {substitutions.map((sub) => (
                    <div
                      key={sub.id}
                      className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="text-sm font-semibold text-[var(--color-text)]">
                          {sub.substituteStaffName} · {sub.subjectName} ({sub.periodName})
                        </div>
                        <div className="text-xs text-[var(--color-text-muted)]">
                          {sub.substituteDate.slice(0, 10)} · {sub.status}
                        </div>
                      </div>
                      {canWriteSlots && sub.status === "assigned" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="min-h-11"
                          disabled={busy}
                          onClick={() => handleCancelSubstitution(sub.id)}
                        >
                          {t("cancelSubstitution")}
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {tab === "setup" && canWriteSlots && (
        <div role="tabpanel" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[var(--color-text)]">
                {t("periodsTitle")}
              </h2>
              <Button
                type="button"
                size="sm"
                className="min-h-11 gap-1"
                onClick={() => {
                  setEditingPeriod(null);
                  setPeriodName("");
                  setPeriodStart("09:00");
                  setPeriodEnd("09:45");
                  setPeriodOrder(String(periods.length + 1));
                  setPeriodDialogOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                {t("addPeriod")}
              </Button>
            </div>
            <div className="space-y-2">
              {periods.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] p-3"
                >
                  <div>
                    <div className="text-sm font-medium text-[var(--color-text)]">{p.name}</div>
                    <div className="text-xs text-[var(--color-text-muted)]">
                      {formatMinutes(p.startMinute)}–{formatMinutes(p.endMinute)}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => {
                        setEditingPeriod(p);
                        setPeriodName(p.name);
                        setPeriodStart(formatMinutes(p.startMinute));
                        setPeriodEnd(formatMinutes(p.endMinute));
                        setPeriodOrder(String(p.sortOrder));
                        setPeriodDialogOpen(true);
                      }}
                    >
                      {t("edit")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-11 text-[var(--color-danger-text)]"
                      disabled={busy}
                      onClick={() => handleDeletePeriod(p.id)}
                    >
                      {t("delete")}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[var(--color-text)]">
                {t("roomsTitle")}
              </h2>
              <Button
                type="button"
                size="sm"
                className="min-h-11 gap-1"
                onClick={() => {
                  setEditingRoom(null);
                  setRoomName("");
                  setRoomCode("");
                  setRoomCapacity("40");
                  setRoomDialogOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                {t("addRoom")}
              </Button>
            </div>
            <div className="space-y-2">
              {rooms.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] p-3"
                >
                  <div>
                    <div className="text-sm font-medium text-[var(--color-text)]">{r.name}</div>
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => {
                        setEditingRoom(r);
                        setRoomName(r.name);
                        setRoomCode(r.building[0] ?? "");
                        setRoomCapacity(r.capacity ? String(r.capacity) : "40");
                        setRoomDialogOpen(true);
                      }}
                    >
                      {t("edit")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-11 text-[var(--color-danger-text)]"
                      disabled={busy}
                      onClick={() => handleDeleteRoom(r.id)}
                    >
                      {t("delete")}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Slot Dialog */}
      <Dialog open={slotDialogOpen} onOpenChange={setSlotDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingSlot ? t("editSlot") : t("addSlot")}</DialogTitle>
          </DialogHeader>
          {bannerError && (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] p-3 text-xs text-[var(--color-danger-text)]"
            >
              {bannerError}
            </div>
          )}
          <form onSubmit={handleSaveSlot} className="space-y-3">
            {!editingSlot && (
              <div className="space-y-1">
                <Label htmlFor="slot-section">{t("sectionLabel")}</Label>
                <select
                  id="slot-section"
                  required
                  value={slotSectionId}
                  onChange={(e) => setSlotSectionId(e.target.value)}
                  className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
                >
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.displayName}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="slot-subject">{t("subjectLabel")}</Label>
              <select
                id="slot-subject"
                required
                value={slotSubjectId}
                onChange={(e) => setSlotSubjectId(e.target.value)}
                className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
              >
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name} ({sub.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="slot-teacher">{t("teacherLabel")}</Label>
              <select
                id="slot-teacher"
                required
                value={slotTeacherId}
                onChange={(e) => setSlotTeacherId(e.target.value)}
                className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
              >
                {staffList.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.firstName} {st.lastName}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="slot-period">{t("periodCol")}</Label>
                <select
                  id="slot-period"
                  required
                  value={slotPeriodId}
                  onChange={(e) => setSlotPeriodId(e.target.value)}
                  className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
                >
                  {periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="slot-day">{t("dayLabel")}</Label>
                <select
                  id="slot-day"
                  value={slotDay}
                  onChange={(e) => setSlotDay(Number(e.target.value))}
                  className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
                >
                  {WEEK_DAYS.map((d) => (
                    <option key={d} value={d}>
                      {t(`day${d}`)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="slot-room">{t("roomLabel")}</Label>
              <select
                id="slot-room"
                value={slotRoomId}
                onChange={(e) => setSlotRoomId(e.target.value)}
                className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
              >
                <option value="">{t("roomNone")}</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="slot-from">{t("effectiveFrom")}</Label>
                <Input
                  id="slot-from"
                  type="date"
                  required
                  value={slotFrom}
                  onChange={(e) => setSlotFrom(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="slot-to">{t("effectiveTo")}</Label>
                <Input
                  id="slot-to"
                  type="date"
                  required
                  value={slotTo}
                  onChange={(e) => setSlotTo(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setSlotDialogOpen(false)}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" className="min-h-11" disabled={busy}>
                {t("save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Period Dialog */}
      <Dialog open={periodDialogOpen} onOpenChange={setPeriodDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingPeriod ? t("editPeriod") : t("addPeriod")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSavePeriod} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="period-name">{t("periodName")}</Label>
              <Input
                id="period-name"
                required
                value={periodName}
                onChange={(e) => setPeriodName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="period-start">{t("startTime")}</Label>
                <Input
                  id="period-start"
                  required
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="period-end">{t("endTime")}</Label>
                <Input
                  id="period-end"
                  required
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="period-order">{t("sortOrder")}</Label>
              <Input
                id="period-order"
                type="number"
                min={1}
                required
                value={periodOrder}
                onChange={(e) => setPeriodOrder(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setPeriodDialogOpen(false)}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" className="min-h-11" disabled={busy}>
                {t("save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Room Dialog */}
      <Dialog open={roomDialogOpen} onOpenChange={setRoomDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingRoom ? t("editRoom") : t("addRoom")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveRoom} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="room-name">{t("roomName")}</Label>
              <Input
                id="room-name"
                required
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="room-code">{t("roomCode")}</Label>
              <Input
                id="room-code"
                required
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="room-cap">{t("roomCapacity")}</Label>
              <Input
                id="room-cap"
                type="number"
                min={1}
                value={roomCapacity}
                onChange={(e) => setRoomCapacity(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setRoomDialogOpen(false)}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" className="min-h-11" disabled={busy}>
                {t("save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Leave Request Dialog */}
      <Dialog open={leaveDialogOpen} onOpenChange={setLeaveDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("requestLeave")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateLeave} className="space-y-3">
            {canApproveLeave && staffList.length > 0 && (
              <div className="space-y-1">
                <Label htmlFor="leave-staff">{t("teacherLabel")}</Label>
                <select
                  id="leave-staff"
                  value={leaveStaffId}
                  onChange={(e) => setLeaveStaffId(e.target.value)}
                  className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
                >
                  <option value="">{t("leaveSelf")}</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="leave-start">{t("startDate")}</Label>
                <Input
                  id="leave-start"
                  type="date"
                  required
                  value={leaveStart}
                  onChange={(e) => setLeaveStart(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="leave-end">{t("endDate")}</Label>
                <Input
                  id="leave-end"
                  type="date"
                  required
                  value={leaveEnd}
                  onChange={(e) => setLeaveEnd(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="leave-reason">{t("leaveReason")}</Label>
              <Input
                id="leave-reason"
                required
                minLength={3}
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setLeaveDialogOpen(false)}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" className="min-h-11" disabled={busy}>
                {t("submit")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reject/Revoke Leave Dialog */}
      <Dialog
        open={Boolean(leaveActionTarget)}
        onOpenChange={(open) => !open && setLeaveActionTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {leaveActionTarget?.mode === "reject" ? t("rejectLeaveTitle") : t("revokeLeaveTitle")}
            </DialogTitle>
            <DialogDescription>{t("leaveActionNoteDesc")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmLeaveNoteAction} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="leave-decision-note">{t("reviewNote")}</Label>
              <Input
                id="leave-decision-note"
                value={leaveDecisionNote}
                onChange={(e) => setLeaveDecisionNote(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setLeaveActionTarget(null)}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" className="min-h-11" disabled={busy}>
                {t("confirm")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Substitution Dialog */}
      <Dialog open={subDialogOpen} onOpenChange={setSubDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("assignSubstitute")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateSubstitution} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="sub-slot">{t("slotLabel")}</Label>
              <select
                id="sub-slot"
                required
                value={subSlotId}
                onChange={(e) => setSubSlotId(e.target.value)}
                className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
              >
                {slots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.className}-{s.sectionName} · {s.subjectName} ({s.periodName})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sub-date">{t("substituteDate")}</Label>
              <Input
                id="sub-date"
                type="date"
                required
                value={subDate}
                onChange={(e) => setSubDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="sub-staff">{t("substituteTeacher")}</Label>
              <select
                id="sub-staff"
                required
                value={subStaffId}
                onChange={(e) => setSubStaffId(e.target.value)}
                className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
              >
                {staffList.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.firstName} {st.lastName}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sub-notes">{t("notesLabel")}</Label>
              <Input
                id="sub-notes"
                value={subNotes}
                onChange={(e) => setSubNotes(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setSubDialogOpen(false)}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" className="min-h-11" disabled={busy}>
                {t("save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Keyboard Move Slot Dialog */}
      <Dialog
        open={Boolean(moveSlotTarget)}
        onOpenChange={(open) => !open && setMoveSlotTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("moveSlot")}</DialogTitle>
            <DialogDescription>{t("moveSlotDesc")}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!moveSlotTarget) return;
              const target = moveSlotTarget;
              setMoveSlotTarget(null);
              await handleMoveSlot(target, movePeriodId, moveDay);
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label htmlFor="move-slot-period">{t("periodCol")}</Label>
              <select
                id="move-slot-period"
                value={movePeriodId}
                onChange={(e) => setMovePeriodId(e.target.value)}
                className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
              >
                {periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="move-slot-day">{t("dayLabel")}</Label>
              <select
                id="move-slot-day"
                value={moveDay}
                onChange={(e) => setMoveDay(Number(e.target.value))}
                className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
              >
                {WEEK_DAYS.map((d) => (
                  <option key={d} value={d}>
                    {t(`day${d}`)}
                  </option>
                ))}
              </select>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setMoveSlotTarget(null)}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" className="min-h-11" disabled={busy}>
                {t("confirm")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
