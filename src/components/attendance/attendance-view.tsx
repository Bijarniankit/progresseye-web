"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CalendarOff,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  KeyRound,
  Plus,
  RefreshCw,
  Trash2,
  WifiOff,
} from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { useAppWorkspace } from "@/components/app/app-session-gate";
import { useUnsavedChanges } from "@/components/app/unsaved-changes-context";
import {
  type AttendanceMarkStatus,
  buildAttendanceConflictDiff,
  buildMonthCalendarDays,
  type ConflictDiffRow,
  computeBulkPayloadSignature,
  createClientRequestId,
  getAsiaKolkataCurrentMonth,
  getAsiaKolkataToday,
  getMonthLeadingEmptyDays,
} from "@/components/attendance/attendance-queue";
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
import { useAcademicControllerListSections } from "@/lib/api/generated/endpoints/academic-structure/academic-structure";
import {
  attendanceControllerBulkMark,
  attendanceControllerDeleteDevice,
  attendanceControllerExportMonthlyReport,
  attendanceControllerListRecords,
  attendanceControllerRegisterDevice,
  attendanceControllerRevokeSecondaryKey,
  attendanceControllerRotateDeviceKey,
  attendanceControllerUpdateSettings,
  getAttendanceControllerGetMonthlyReportQueryKey,
  getAttendanceControllerGetSettingsQueryKey,
  getAttendanceControllerListDevicesQueryKey,
  getAttendanceControllerListRecordsQueryKey,
  useAttendanceControllerGetMonthlyReport,
  useAttendanceControllerGetSettings,
  useAttendanceControllerGetStudentHistory,
  useAttendanceControllerListDevices,
  useAttendanceControllerListRecords,
} from "@/lib/api/generated/endpoints/attendance/attendance";
import { usePeopleControllerListStudents } from "@/lib/api/generated/endpoints/people-directory/people-directory";
import {
  useTimetableControllerListPeriods,
  useTimetableControllerListSlots,
  useTimetableControllerListSubstitutions,
} from "@/lib/api/generated/endpoints/timetable/timetable";
import type { BulkMarkAttendanceDto } from "@/lib/api/generated/model";
import { useAuth } from "@/lib/auth/auth-context";
import { cn } from "@/lib/utils";

type AttendanceTab = "mark" | "history" | "reports" | "devices";

const STATUS_OPTIONS: readonly AttendanceMarkStatus[] = [
  "present",
  "absent",
  "late",
  "leave",
] as const;
const EMPTY_SECTIONS: never[] = [];
const EMPTY_STUDENTS: never[] = [];
const EMPTY_RECORDS: never[] = [];
const EMPTY_SLOTS: never[] = [];
const EMPTY_SUBS: never[] = [];

interface PendingQueueState {
  clientRequestId: string;
  signature: string;
  payload: BulkMarkAttendanceDto;
  status: "submitting" | "failed";
  retryable: boolean;
  sessionExpired?: boolean;
}

function mapAttendanceError(
  err: unknown,
  t: ReturnType<typeof useTranslations<"app.attendance">>,
): string {
  if (err instanceof ApiProblemError) {
    const code = err.problem.code;
    if (err.status === 401) return t("errorSessionExpired");
    if (code === "CONFLICT") return t("errorConflict");
    if (code === "VALIDATION_ERROR" || code === "BAD_REQUEST") return t("errorValidation");
    if (code === "FORBIDDEN_INSUFFICIENT_PERMISSIONS" || code === "FORBIDDEN") {
      return t("errorForbidden");
    }
    if (code === "RATE_LIMIT_EXCEEDED") return t("errorRateLimit");
    if (code === "NOT_FOUND") return t("errorNotFound");
  }
  return t("errorGeneric");
}

function isRetryableFailure(err: unknown): { retryable: boolean; sessionExpired: boolean } {
  if (err instanceof ApiProblemError) {
    if (
      err.status === 401 ||
      err.problem.code === "TWO_FACTOR_PENDING" ||
      err.problem.code === "TWO_FACTOR_REQUIRED" ||
      err.problem.code === "PASSWORD_CHANGE_REQUIRED"
    ) {
      return { retryable: false, sessionExpired: true };
    }
    if (err.status === 400 || err.status === 403 || err.status === 404 || err.status === 409) {
      return { retryable: false, sessionExpired: false };
    }
  }
  return { retryable: true, sessionExpired: false };
}

export function AttendanceView() {
  const t = useTranslations("app.attendance");
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { setUnsavedState } = useUnsavedChanges();
  const { effectivePermissions, actorRoles } = useAppWorkspace();
  const { years, selectedYearId } = useAcademicYear();

  const permSet = React.useMemo(() => new Set(effectivePermissions), [effectivePermissions]);
  const canRead = permSet.has("attendance.record.read");
  const canWrite = permSet.has("attendance.record.write");
  const canOverride = permSet.has("attendance.override.manage");
  const canReadStudents = permSet.has("people.student.read");
  const canReadAcademic = permSet.has("academic.class.read") || permSet.has("academic.year.manage");
  const canReadPeriods = permSet.has("timetable.slot.read");

  const isParentOrStudentOnly =
    !canWrite && !canOverride && (actorRoles.includes("parent") || actorRoles.includes("student"));

  const activeYear = React.useMemo(
    () => years.find((y) => y.id === selectedYearId) ?? years.find((y) => y.isCurrent) ?? years[0],
    [years, selectedYearId],
  );
  const effectiveYearId = selectedYearId ?? activeYear?.id ?? "";
  const todayIst = React.useMemo(() => getAsiaKolkataToday(), []);

  const [tab, setTab] = React.useState<AttendanceTab>(canWrite ? "mark" : "history");
  const hasAutoSelectedTabRef = React.useRef(false);
  React.useEffect(() => {
    if (canWrite && !hasAutoSelectedTabRef.current) {
      hasAutoSelectedTabRef.current = true;
      setTab("mark");
    }
  }, [canWrite]);
  const [sectionId, setSectionId] = React.useState("");
  const [attendanceDate, setAttendanceDate] = React.useState(todayIst);
  const [periodId, setPeriodId] = React.useState("");
  const [overrideReason, setOverrideReason] = React.useState("");

  // Draft state per student + expected server version + dirty tracking
  const [draftMarks, setDraftMarks] = React.useState<Record<string, AttendanceMarkStatus>>({});
  const [expectedVersions, setExpectedVersions] = React.useState<Record<string, number | null>>({});
  const [dirtyStudents, setDirtyStudents] = React.useState<Record<string, true>>({});
  const isDirty = Object.keys(dirtyStudents).length > 0;

  // Monotonic edit epochs per student so edits during an in-flight save are never overwritten
  const studentEditEpochRef = React.useRef<Record<string, number>>({});
  const inFlightRef = React.useRef(false);
  const queuedFollowUpRef = React.useRef(false);

  // React-state-only pending/retry queue (zero storage/cookies/URL/console)
  const [pendingQueue, setPendingQueue] = React.useState<PendingQueueState | null>(null);
  const [conflictRows, setConflictRows] = React.useState<ConflictDiffRow[] | null>(null);
  const [pendingLeaveAction, setPendingLeaveAction] = React.useState<(() => void) | null>(null);

  const [bannerError, setBannerError] = React.useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = React.useState<string | null>(null);
  const errorBannerRef = React.useRef<HTMLDivElement | null>(null);
  const conflictSectionRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (conflictRows && conflictRows.length > 0) {
      conflictSectionRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    } else if (bannerError) {
      errorBannerRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    }
  }, [bannerError, conflictRows]);

  // Reports & History state
  const [reportMonth, setReportMonth] = React.useState(() => getAsiaKolkataCurrentMonth());
  const [reportSectionId, setReportSectionId] = React.useState("");
  const [historyStudentId, setHistoryStudentId] = React.useState("");
  const [historyMonth, setHistoryMonth] = React.useState(() => getAsiaKolkataCurrentMonth());
  const [exporting, setExporting] = React.useState(false);

  // Devices & Settings state
  const [deviceDialogOpen, setDeviceDialogOpen] = React.useState(false);
  const [deviceName, setDeviceName] = React.useState("");
  const [deviceLocation, setDeviceLocation] = React.useState("");
  const [revealedSecret, setRevealedSecret] = React.useState<string | null>(null);
  const [deviceBusy, setDeviceBusy] = React.useState(false);

  // Queries
  const settingsQuery = useAttendanceControllerGetSettings({
    query: { enabled: canRead, retry: false },
  });
  const sectionsQuery = useAcademicControllerListSections(
    effectiveYearId ? { academicYearId: effectiveYearId } : undefined,
    {
      query: {
        enabled: canReadAcademic && Boolean(effectiveYearId) && !isParentOrStudentOnly,
        retry: false,
      },
    },
  );
  const periodsQuery = useTimetableControllerListPeriods(
    effectiveYearId ? { academicYearId: effectiveYearId } : undefined,
    { query: { enabled: canReadPeriods && !isParentOrStudentOnly, retry: false } },
  );
  const slotsQuery = useTimetableControllerListSlots(
    effectiveYearId ? { academicYearId: effectiveYearId } : undefined,
    { query: { enabled: canReadPeriods && !canOverride && !isParentOrStudentOnly, retry: false } },
  );
  const subsQuery = useTimetableControllerListSubstitutions(
    attendanceDate ? { date: attendanceDate } : undefined,
    { query: { enabled: canReadPeriods && !canOverride && !isParentOrStudentOnly, retry: false } },
  );

  // For parent/student read-only view: never filter by sectionId so students outside first section are returned
  const studentsQuery = usePeopleControllerListStudents(
    isParentOrStudentOnly
      ? { limit: 100 }
      : {
          limit: 100,
          ...(effectiveYearId ? { academicYearId: effectiveYearId } : {}),
          ...(sectionId ? { sectionId } : {}),
        },
    { query: { enabled: canReadStudents, retry: false } },
  );

  const attendanceMode = settingsQuery.data?.attendanceMode ?? "daily";
  const allSections = sectionsQuery.data ?? EMPTY_SECTIONS;
  const allPeriods = React.useMemo(
    () => [...(periodsQuery.data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder),
    [periodsQuery.data],
  );
  const teacherSlots = slotsQuery.data ?? EMPTY_SLOTS;
  const activeSubs = (subsQuery.data ?? EMPTY_SUBS).filter(
    (s) => s.status === "assigned" && s.substituteDate.slice(0, 10) === attendanceDate,
  );

  // Item 5: Teachers without override permission see only sections (and periods) they can mark
  const markableSections = React.useMemo(() => {
    if (canOverride || isParentOrStudentOnly) return allSections;
    const subSectionIds = new Set(activeSubs.map((s) => s.sectionId));
    if (attendanceMode === "period") {
      const slotSectionIds = new Set(teacherSlots.map((s) => s.sectionId));
      return allSections.filter((sec) => slotSectionIds.has(sec.id) || subSectionIds.has(sec.id));
    }
    return allSections.filter(
      (sec) => sec.classTeacher?.id === user?.id || subSectionIds.has(sec.id),
    );
  }, [
    canOverride,
    isParentOrStudentOnly,
    allSections,
    attendanceMode,
    teacherSlots,
    activeSubs,
    user?.id,
  ]);

  const markablePeriods = React.useMemo(() => {
    if (canOverride || attendanceMode !== "period") return allPeriods;
    const allowedPeriodIds = new Set<string>();
    for (const s of teacherSlots) {
      if (!sectionId || s.sectionId === sectionId) allowedPeriodIds.add(s.periodId);
    }
    for (const sub of activeSubs) {
      if (!sectionId || sub.sectionId === sectionId) allowedPeriodIds.add(sub.periodId);
    }
    return allPeriods.filter((p) => allowedPeriodIds.has(p.id));
  }, [canOverride, attendanceMode, allPeriods, teacherSlots, activeSubs, sectionId]);

  const students = studentsQuery.data?.items ?? EMPTY_STUDENTS;

  React.useEffect(() => {
    if (markableSections.length === 0) return;
    if (!sectionId || !markableSections.some((s) => s.id === sectionId)) {
      setSectionId(markableSections[0]?.id ?? "");
    }
  }, [markableSections, sectionId]);

  React.useEffect(() => {
    if (attendanceMode !== "period" || markablePeriods.length === 0) return;
    if (!periodId || !markablePeriods.some((p) => p.id === periodId)) {
      setPeriodId(markablePeriods[0]?.id ?? "");
    }
  }, [attendanceMode, markablePeriods, periodId]);

  React.useEffect(() => {
    if (
      students.length > 0 &&
      (!historyStudentId || !students.some((s) => s.id === historyStudentId))
    ) {
      setHistoryStudentId(students[0]?.id ?? "");
    }
  }, [students, historyStudentId]);

  const recordsQuery = useAttendanceControllerListRecords(
    {
      ...(effectiveYearId ? { academicYearId: effectiveYearId } : {}),
      ...(sectionId ? { sectionId } : {}),
      ...(attendanceDate ? { attendanceDate } : {}),
      ...(attendanceMode === "period" && periodId ? { periodId } : {}),
    },
    {
      query: {
        enabled:
          canRead &&
          !isParentOrStudentOnly &&
          Boolean(effectiveYearId) &&
          Boolean(sectionId) &&
          Boolean(attendanceDate) &&
          (attendanceMode === "daily" || Boolean(periodId)),
        retry: false,
      },
    },
  );

  const monthlyReportQuery = useAttendanceControllerGetMonthlyReport(
    {
      month: reportMonth,
      academicYearId: effectiveYearId,
      ...(reportSectionId ? { sectionId: reportSectionId } : {}),
    },
    {
      query: {
        enabled:
          canRead &&
          !isParentOrStudentOnly &&
          tab === "reports" &&
          Boolean(reportMonth) &&
          Boolean(effectiveYearId),
        retry: false,
      },
    },
  );

  const studentHistoryQuery = useAttendanceControllerGetStudentHistory(
    historyStudentId,
    {
      month: historyMonth,
      ...(effectiveYearId ? { academicYearId: effectiveYearId } : {}),
    },
    {
      query: {
        enabled:
          canRead &&
          (isParentOrStudentOnly || tab === "history") &&
          Boolean(historyStudentId) &&
          Boolean(historyMonth),
        retry: false,
      },
    },
  );

  const devicesQuery = useAttendanceControllerListDevices({
    query: { enabled: canOverride && tab === "devices", retry: false },
  });

  // Item 1: Sync server records ONLY for non-dirty students; never silently overwrite unsaved marks!
  const serverRecords = recordsQuery.data ?? EMPTY_RECORDS;
  const dirtyRef = React.useRef(dirtyStudents);
  dirtyRef.current = dirtyStudents;
  const conflictRowsRef = React.useRef(conflictRows);
  conflictRowsRef.current = conflictRows;
  const lastSyncKeyRef = React.useRef<string>("");

  const syncKey = React.useMemo(() => {
    const recPart = serverRecords.map((r) => `${r.studentId}:${r.status}:${r.version}`).join(",");
    const stuPart = students.map((s) => s.id).join(",");
    return `${sectionId}|${attendanceDate}|${periodId}|${recPart}|${stuPart}`;
  }, [sectionId, attendanceDate, periodId, serverRecords, students]);

  React.useEffect(() => {
    if (lastSyncKeyRef.current === syncKey) return;
    if (conflictRowsRef.current) return;
    lastSyncKeyRef.current = syncKey;

    const byStudent = new Map(serverRecords.map((r) => [r.studentId, r]));
    const dirtyMap = dirtyRef.current;

    setDraftMarks((prev) => {
      const next: Record<string, AttendanceMarkStatus> = {};
      for (const stu of students) {
        if (dirtyMap[stu.id] && prev[stu.id]) {
          next[stu.id] = prev[stu.id];
        } else {
          const rec = byStudent.get(stu.id);
          if (rec) next[stu.id] = rec.status as AttendanceMarkStatus;
        }
      }
      return next;
    });

    setExpectedVersions((prev) => {
      const next: Record<string, number | null> = {};
      for (const stu of students) {
        if (dirtyMap[stu.id] && stu.id in prev) {
          next[stu.id] = prev[stu.id] ?? null;
        } else {
          const rec = byStudent.get(stu.id);
          next[stu.id] = rec ? rec.version : null;
        }
      }
      return next;
    });
  }, [syncKey, serverRecords, students]);

  // Warn before closing/reloading tab AND guard in-app navigation / Back / year switch
  React.useEffect(() => {
    const dirty = isDirty || pendingQueue !== null;
    setUnsavedState(dirty, () => {
      setDirtyStudents({});
      setPendingQueue(null);
      lastSyncKeyRef.current = "";
    });
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty, pendingQueue, setUnsavedState]);

  React.useEffect(() => {
    return () => setUnsavedState(false);
  }, [setUnsavedState]);

  // Guard context switches (section, date, period, tab) when dirty
  const guardUnsavedChange = (action: () => void) => {
    if (isDirty) {
      setPendingLeaveAction(() => action);
      return;
    }
    action();
  };

  const handleToggleStudentMark = (studentId: string, status: AttendanceMarkStatus) => {
    studentEditEpochRef.current[studentId] = (studentEditEpochRef.current[studentId] ?? 0) + 1;
    if (inFlightRef.current) {
      queuedFollowUpRef.current = true;
    } else if (pendingQueue) {
      setPendingQueue(null);
    }
    setBannerSuccess(null);
    setDirtyStudents((prev) => ({ ...prev, [studentId]: true }));
    setDraftMarks((prev) => ({ ...prev, [studentId]: status }));
  };

  const handleMarkAllPresent = () => {
    if (inFlightRef.current) {
      queuedFollowUpRef.current = true;
    } else if (pendingQueue) {
      setPendingQueue(null);
    }
    setBannerSuccess(null);
    const all: Record<string, AttendanceMarkStatus> = {};
    const dirty: Record<string, true> = {};
    for (const stu of students) {
      studentEditEpochRef.current[stu.id] = (studentEditEpochRef.current[stu.id] ?? 0) + 1;
      all[stu.id] = "present";
      dirty[stu.id] = true;
    }
    setDraftMarks(all);
    setDirtyStudents(dirty);
  };

  // Ref-accessible state for follow-up save after in-flight edit
  const latestStateRef = React.useRef({
    effectiveYearId,
    sectionId,
    attendanceDate,
    attendanceMode,
    periodId,
    overrideReason,
    students,
    draftMarks,
    expectedVersions,
  });
  latestStateRef.current = {
    effectiveYearId,
    sectionId,
    attendanceDate,
    attendanceMode,
    periodId,
    overrideReason,
    students,
    draftMarks,
    expectedVersions,
  };

  const executeBulkSubmit = React.useCallback(
    async (payload: BulkMarkAttendanceDto, signature: string) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      queuedFollowUpRef.current = false;

      const epochSnapshot: Record<string, number> = {};
      for (const entry of payload.entries) {
        epochSnapshot[entry.studentId] = studentEditEpochRef.current[entry.studentId] ?? 0;
      }

      setBannerError(null);
      setBannerSuccess(null);
      setConflictRows(null);
      setPendingQueue({
        clientRequestId: payload.clientRequestId,
        signature,
        payload,
        status: "submitting",
        retryable: false,
      });

      try {
        const res = await attendanceControllerBulkMark(payload);
        const returnedRecords = res?.records ?? [];
        const returnedByStudent = new Map(returnedRecords.map((r) => [r.studentId, r]));

        // Item 2: Apply returned versions before any next save; preserve any edits made while in-flight
        const nextVersions = { ...latestStateRef.current.expectedVersions };
        let hasPostSubmitEdit = false;

        for (const entry of payload.entries) {
          const ret = returnedByStudent.get(entry.studentId);
          if (ret) {
            nextVersions[entry.studentId] = ret.version;
          }
        }
        setExpectedVersions(nextVersions);

        setDirtyStudents((prev) => {
          const next = { ...prev };
          for (const entry of payload.entries) {
            const currentEpoch = studentEditEpochRef.current[entry.studentId] ?? 0;
            if (currentEpoch === epochSnapshot[entry.studentId]) {
              delete next[entry.studentId];
            } else {
              hasPostSubmitEdit = true;
            }
          }
          return next;
        });

        inFlightRef.current = false;
        setPendingQueue(null);

        if (queuedFollowUpRef.current || hasPostSubmitEdit) {
          queuedFollowUpRef.current = false;
          const snap = latestStateRef.current;
          const followEntries = snap.students
            .filter((s) => Boolean(snap.draftMarks[s.id]))
            .map((s) => ({
              studentId: s.id,
              status: snap.draftMarks[s.id] as AttendanceMarkStatus,
              expectedVersion: nextVersions[s.id] ?? null,
            }));
          if (followEntries.length > 0) {
            const followBase: Omit<BulkMarkAttendanceDto, "clientRequestId"> = {
              academicYearId: snap.effectiveYearId,
              sectionId: snap.sectionId,
              attendanceDate: snap.attendanceDate,
              periodId: snap.attendanceMode === "period" ? snap.periodId || null : null,
              overrideReason: snap.overrideReason.trim() || null,
              entries: followEntries,
            };
            const followId = createClientRequestId();
            void executeBulkSubmit(
              { ...followBase, clientRequestId: followId },
              computeBulkPayloadSignature(followBase),
            );
            return;
          }
        }

        setBannerSuccess(t("saveSuccess"));
        await queryClient.invalidateQueries({
          queryKey: getAttendanceControllerListRecordsQueryKey(),
        });
        await queryClient.invalidateQueries({
          queryKey: getAttendanceControllerGetMonthlyReportQueryKey(),
        });
      } catch (err) {
        inFlightRef.current = false;
        if (err instanceof ApiProblemError && err.status === 409) {
          setPendingQueue(null);
          const snap = latestStateRef.current;
          const latestRecords = await attendanceControllerListRecords({
            academicYearId: snap.effectiveYearId,
            sectionId: snap.sectionId,
            attendanceDate: snap.attendanceDate,
            ...(snap.attendanceMode === "period" && snap.periodId
              ? { periodId: snap.periodId }
              : {}),
          });
          const diffs = buildAttendanceConflictDiff(
            snap.draftMarks,
            snap.expectedVersions,
            latestRecords,
            snap.students,
          );
          setConflictRows(diffs);
          setBannerError(t("errorConflict"));
          return;
        }

        const failureInfo = isRetryableFailure(err);
        setPendingQueue({
          clientRequestId: payload.clientRequestId,
          signature,
          payload,
          status: "failed",
          retryable: failureInfo.retryable,
          sessionExpired: failureInfo.sessionExpired,
        });
        setBannerError(mapAttendanceError(err, t));
      }
    },
    [queryClient, t],
  );

  // Item 3: Automatically retry on reconnect with the exact same clientRequestId and payload
  React.useEffect(() => {
    if (pendingQueue?.status !== "failed" || !pendingQueue.retryable) return;
    const handleOnline = () => {
      if (inFlightRef.current) return;
      void executeBulkSubmit(pendingQueue.payload, pendingQueue.signature);
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [pendingQueue, executeBulkSubmit]);

  const handleSaveAttendance = async () => {
    if (inFlightRef.current || !effectiveYearId || !sectionId) return;
    const entries = students
      .filter((s) => Boolean(draftMarks[s.id]))
      .map((s) => ({
        studentId: s.id,
        status: draftMarks[s.id] as AttendanceMarkStatus,
        expectedVersion: expectedVersions[s.id] ?? null,
      }));

    if (entries.length === 0) {
      setBannerError(t("noMarksSelected"));
      return;
    }

    const basePayload: Omit<BulkMarkAttendanceDto, "clientRequestId"> = {
      academicYearId: effectiveYearId,
      sectionId,
      attendanceDate,
      periodId: attendanceMode === "period" ? periodId || null : null,
      overrideReason: overrideReason.trim() || null,
      entries,
    };
    const nextSignature = computeBulkPayloadSignature(basePayload);

    const clientRequestId =
      pendingQueue && pendingQueue.signature === nextSignature
        ? pendingQueue.clientRequestId
        : createClientRequestId();

    await executeBulkSubmit({ ...basePayload, clientRequestId }, nextSignature);
  };

  const handleRetryPending = async () => {
    if (pendingQueue?.status !== "failed" || inFlightRef.current) return;
    await executeBulkSubmit(pendingQueue.payload, pendingQueue.signature);
  };

  const handleConflictKeepMine = async () => {
    if (!conflictRows) return;
    const nextVersions = { ...expectedVersions };
    for (const row of conflictRows) {
      nextVersions[row.studentId] = row.serverVersion;
    }
    setExpectedVersions(nextVersions);
    setConflictRows(null);

    const entries = students
      .filter((s) => Boolean(draftMarks[s.id]))
      .map((s) => ({
        studentId: s.id,
        status: draftMarks[s.id] as AttendanceMarkStatus,
        expectedVersion: nextVersions[s.id] ?? null,
      }));
    const basePayload: Omit<BulkMarkAttendanceDto, "clientRequestId"> = {
      academicYearId: effectiveYearId,
      sectionId,
      attendanceDate,
      periodId: attendanceMode === "period" ? periodId || null : null,
      overrideReason: overrideReason.trim() || null,
      entries,
    };
    await executeBulkSubmit(
      { ...basePayload, clientRequestId: createClientRequestId() },
      computeBulkPayloadSignature(basePayload),
    );
  };

  const handleConflictAcceptServer = async () => {
    setConflictRows(null);
    setBannerError(null);
    setDirtyStudents({});
    lastSyncKeyRef.current = "";
    await queryClient.invalidateQueries({
      queryKey: getAttendanceControllerListRecordsQueryKey(),
    });
  };

  const handleExport = async (format: "csv" | "xlsx") => {
    if (!effectiveYearId) return;
    setBannerError(null);
    setExporting(true);
    try {
      const result = (await attendanceControllerExportMonthlyReport({
        month: reportMonth,
        format,
        academicYearId: effectiveYearId,
        ...(reportSectionId ? { sectionId: reportSectionId } : {}),
      })) as unknown;
      const blob =
        result instanceof Blob
          ? result
          : new Blob([typeof result === "string" ? result : JSON.stringify(result)], {
              type: format === "csv" ? "text/csv;charset=utf-8" : "application/octet-stream",
            });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `attendance-${reportMonth}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setBannerError(mapAttendanceError(err, t));
    } finally {
      setExporting(false);
    }
  };

  const handleModeChange = async (mode: "daily" | "period") => {
    setBannerError(null);
    setDeviceBusy(true);
    try {
      await attendanceControllerUpdateSettings({ attendanceMode: mode });
      await queryClient.invalidateQueries({
        queryKey: getAttendanceControllerGetSettingsQueryKey(),
      });
      setBannerSuccess(t("settingsSaved"));
    } catch (err) {
      setBannerError(mapAttendanceError(err, t));
    } finally {
      setDeviceBusy(false);
    }
  };

  const handleRegisterDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError(null);
    setDeviceBusy(true);
    try {
      const res = await attendanceControllerRegisterDevice({
        name: deviceName.trim(),
        location: deviceLocation.trim() || null,
      });
      setRevealedSecret(res.primarySecret);
      setDeviceName("");
      setDeviceLocation("");
      setDeviceDialogOpen(false);
      await queryClient.invalidateQueries({
        queryKey: getAttendanceControllerListDevicesQueryKey(),
      });
    } catch (err) {
      setBannerError(mapAttendanceError(err, t));
    } finally {
      setDeviceBusy(false);
    }
  };

  // Item 8: Explicit Loading & Error states
  if (canRead && settingsQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-72 w-full rounded-[var(--radius-xl)]" />
      </div>
    );
  }

  if (canRead && settingsQuery.isError) {
    return (
      <div
        role="alert"
        className="rounded-[var(--radius-xl)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] p-5 flex flex-wrap items-center justify-between gap-3"
      >
        <span className="text-sm text-[var(--color-danger-text)]">{t("errorGeneric")}</span>
        <Button type="button" variant="outline" onClick={() => void settingsQuery.refetch()}>
          {t("retryLoad")}
        </Button>
      </div>
    );
  }

  // Item 6: Dedicated read-only Month Calendar view for Parents and Students
  if (isParentOrStudentOnly) {
    const calendarDays = buildMonthCalendarDays(
      historyMonth,
      studentHistoryQuery.data?.entries ?? [],
    );
    const leadingEmptyDays = getMonthLeadingEmptyDays(historyMonth);
    const weekdayKeys = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
    const presentTotal = calendarDays.filter((d) => d.status === "present").length;
    const absentTotal = calendarDays.filter((d) => d.status === "absent").length;
    const lateTotal = calendarDays.filter((d) => d.status === "late").length;
    const leaveTotal = calendarDays.filter((d) => d.status === "leave").length;

    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-xl font-semibold tracking-tight text-[var(--color-text)]">
            {t("title")}
          </h1>
          <p className="text-sm text-[var(--color-text-muted)]">{t("familySubtitle")}</p>
        </div>

        {actorRoles.includes("parent") && students.length > 1 && (
          <fieldset
            className="flex flex-wrap gap-2 border-0 p-0 m-0"
            aria-label={t("selectChildLabel")}
          >
            {students.map((child) => (
              <Button
                key={child.id}
                type="button"
                variant={historyStudentId === child.id ? "default" : "outline"}
                className="min-h-11"
                onClick={() => setHistoryStudentId(child.id)}
              >
                {child.firstName} {child.lastName}
              </Button>
            ))}
          </fieldset>
        )}

        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="family-month">{t("monthLabel")}</Label>
            <Input
              id="family-month"
              type="month"
              value={historyMonth}
              onChange={(e) => setHistoryMonth(e.target.value)}
            />
          </div>
        </div>

        {studentsQuery.isLoading || studentHistoryQuery.isLoading ? (
          <Skeleton className="h-64 w-full rounded-[var(--radius-xl)]" />
        ) : studentsQuery.isError || studentHistoryQuery.isError ? (
          <div
            role="alert"
            className="rounded-[var(--radius-xl)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] p-5 flex items-center justify-between gap-3"
          >
            <span className="text-sm text-[var(--color-danger-text)]">{t("errorGeneric")}</span>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                void studentsQuery.refetch();
                void studentHistoryQuery.refetch();
              }}
            >
              {t("retryLoad")}
            </Button>
          </div>
        ) : students.length === 0 ? (
          <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 text-sm text-[var(--color-text-muted)]">
            {t("noLinkedStudents")}
          </div>
        ) : (
          <section className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 sm:p-5 space-y-4">
            {studentHistoryQuery.data?.firstName && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-[var(--color-text)]">
                  {studentHistoryQuery.data.firstName} {studentHistoryQuery.data.lastName}
                </h2>
                <div className="flex flex-wrap gap-2 text-xs text-[var(--color-text-muted)]">
                  <span>
                    {t("status_present")}: {presentTotal}
                  </span>
                  <span>
                    {t("status_absent")}: {absentTotal}
                  </span>
                  <span>
                    {t("status_late")}: {lateTotal}
                  </span>
                  <span>
                    {t("status_leave")}: {leaveTotal}
                  </span>
                </div>
              </div>
            )}

            <section
              aria-label={t("calendarLegendLabel")}
              className="flex flex-wrap items-center gap-2 text-xs"
            >
              <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-badge-success-border)] bg-[var(--color-badge-success-bg)] px-2 py-0.5 font-medium text-[var(--color-badge-success-text)]">
                {t("short_present")} = {t("status_present")}
              </span>
              <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] px-2 py-0.5 font-medium text-[var(--color-danger-text)]">
                {t("short_absent")} = {t("status_absent")}
              </span>
              <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-badge-warning-border)] bg-[var(--color-badge-warning-bg)] px-2 py-0.5 font-medium text-[var(--color-badge-warning-text)]">
                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                {t("short_late")} = {t("status_late")}
              </span>
              <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-badge-info-border)] bg-[var(--color-badge-info-bg)] px-2 py-0.5 font-medium text-[var(--color-badge-info-text)]">
                <CalendarOff className="h-3 w-3 shrink-0" aria-hidden="true" />
                {t("short_leave")} = {t("status_leave")}
              </span>
            </section>

            {(() => {
              const allCells: Array<(typeof calendarDays)[number] | null> = [
                ...Array.from({ length: leadingEmptyDays }, () => null),
                ...calendarDays,
              ];
              while (allCells.length % 7 !== 0) {
                allCells.push(null);
              }
              const weeks: Array<Array<(typeof calendarDays)[number] | null>> = [];
              for (let i = 0; i < allCells.length; i += 7) {
                weeks.push(allCells.slice(i, i + 7));
              }
              return (
                <table
                  aria-label={t("monthCalendarLabel")}
                  className="w-full table-fixed border-separate border-spacing-1 sm:border-spacing-2"
                >
                  <thead>
                    <tr>
                      {weekdayKeys.map((wk) => (
                        <th
                          key={wk}
                          scope="col"
                          data-weekday-header={wk}
                          className="py-1 text-center text-[11px] font-semibold text-[var(--color-text-muted)]"
                        >
                          {t(`weekday_${wk}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {weeks.map((week, wIdx) => (
                      <tr key={`week-${String(wIdx)}`}>
                        {week.map((day, dIdx) => {
                          if (!day) {
                            return (
                              <td
                                key={`empty-${String(wIdx)}-${String(dIdx)}`}
                                className="p-0"
                                aria-hidden="true"
                              />
                            );
                          }
                          const weekdayKey = weekdayKeys[dIdx] ?? "mon";
                          const statusLabel = day.status
                            ? t(`status_${day.status}`)
                            : t("unmarked");
                          return (
                            <td key={day.dateStr} className="p-0 align-top">
                              <div
                                data-day={day.day}
                                data-weekday={weekdayKey}
                                className={cn(
                                  "rounded-[var(--radius-md)] border p-1.5 sm:p-2 text-center text-xs flex flex-col items-center justify-center gap-0.5 min-h-12",
                                  day.status === "present"
                                    ? "border-[var(--color-badge-success-border)] bg-[var(--color-badge-success-bg)] text-[var(--color-badge-success-text)]"
                                    : day.status === "absent"
                                      ? "border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] text-[var(--color-danger-text)]"
                                      : day.status === "late"
                                        ? "border-[var(--color-badge-warning-border)] bg-[var(--color-badge-warning-bg)] text-[var(--color-badge-warning-text)]"
                                        : day.status === "leave"
                                          ? "border-[var(--color-badge-info-border)] bg-[var(--color-badge-info-bg)] text-[var(--color-badge-info-text)]"
                                          : "border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-muted)]",
                                )}
                              >
                                <span className="sr-only">{`${day.dateStr}, ${statusLabel}`}</span>
                                <div className="font-semibold leading-none" aria-hidden="true">
                                  {day.day}
                                </div>
                                <div
                                  className="inline-flex items-center justify-center gap-0.5 text-[11px] font-semibold leading-tight"
                                  aria-hidden="true"
                                >
                                  {day.status === "late" && (
                                    <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  )}
                                  {day.status === "leave" && (
                                    <CalendarOff className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  )}
                                  <span>{day.status ? t(`short_${day.status}`) : "—"}</span>
                                </div>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              );
            })()}
          </section>
        )}
      </div>
    );
  }

  const dirtyCount = Object.keys(dirtyStudents).length;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-xl font-semibold tracking-tight text-[var(--color-text)]">
          {t("title")}
        </h1>
        <p className="text-sm text-[var(--color-text-muted)]">{t("subtitle")}</p>
      </div>

      {bannerError && (
        <div
          ref={errorBannerRef}
          role="alert"
          aria-live="assertive"
          className="rounded-[var(--radius-lg)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] p-4 text-sm text-[var(--color-danger-text)] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{bannerError}</span>
          </div>
          {pendingQueue?.status === "failed" && pendingQueue.retryable && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-11 gap-1.5"
              onClick={handleRetryPending}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t("retrySave")}
            </Button>
          )}
        </div>
      )}

      {bannerSuccess && (
        <div
          role="status"
          className="rounded-[var(--radius-lg)] border border-[var(--color-badge-success-border)] bg-[var(--color-badge-success-bg)] p-4 text-sm text-[var(--color-badge-success-text)] flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{bannerSuccess}</span>
        </div>
      )}

      {conflictRows && conflictRows.length > 0 && (
        <section
          ref={conflictSectionRef}
          aria-label={t("conflictTitle")}
          className="rounded-[var(--radius-xl)] border border-[var(--color-status-danger)] bg-[var(--color-surface-card)] p-5 space-y-4"
        >
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-[var(--color-danger-text)]">
              {t("conflictTitle")}
            </h2>
            <p className="text-xs text-[var(--color-text-muted)]">{t("conflictBody")}</p>
          </div>
          <div className="space-y-2">
            {conflictRows.map((row) => (
              <div
                key={row.studentId}
                className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
              >
                <div>
                  <span className="font-semibold text-[var(--color-text)]">{row.studentName}</span>{" "}
                  <span className="text-[var(--color-text-muted)]">({row.admissionNumber})</span>
                </div>
                <div className="flex flex-wrap gap-3">
                  <span>
                    {t("yourMark")}: <strong>{t(`status_${row.localStatus}`)}</strong>
                  </span>
                  <span>
                    {t("serverMark")}:{" "}
                    <strong>
                      {row.serverStatus ? t(`status_${row.serverStatus}`) : t("unmarked")}
                    </strong>
                  </span>
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11" onClick={handleConflictKeepMine}>
              {t("keepMyMarks")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={handleConflictAcceptServer}
            >
              {t("acceptServerMarks")}
            </Button>
          </div>
        </section>
      )}

      <div
        role="tablist"
        aria-label={t("title")}
        className="grid grid-cols-2 sm:flex gap-1 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-1"
      >
        {canWrite && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "mark"}
            onClick={() => guardUnsavedChange(() => setTab("mark"))}
            className={cn(
              "min-h-11 flex-1 whitespace-nowrap rounded-[var(--radius-md)] px-3 text-xs sm:text-sm font-medium",
              tab === "mark"
                ? "bg-[var(--color-brand)] text-[var(--color-brand-foreground)]"
                : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
            )}
          >
            {t("tabMark")}
          </button>
        )}
        {canRead && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "history"}
            onClick={() => guardUnsavedChange(() => setTab("history"))}
            className={cn(
              "min-h-11 flex-1 whitespace-nowrap rounded-[var(--radius-md)] px-3 text-xs sm:text-sm font-medium",
              tab === "history"
                ? "bg-[var(--color-brand)] text-[var(--color-brand-foreground)]"
                : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
            )}
          >
            {t("tabHistory")}
          </button>
        )}
        {canRead && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "reports"}
            onClick={() => guardUnsavedChange(() => setTab("reports"))}
            className={cn(
              "min-h-11 flex-1 whitespace-nowrap rounded-[var(--radius-md)] px-3 text-xs sm:text-sm font-medium",
              tab === "reports"
                ? "bg-[var(--color-brand)] text-[var(--color-brand-foreground)]"
                : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
            )}
          >
            {t("tabReports")}
          </button>
        )}
        {canOverride && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "devices"}
            onClick={() => guardUnsavedChange(() => setTab("devices"))}
            className={cn(
              "min-h-11 flex-1 whitespace-nowrap rounded-[var(--radius-md)] px-3 text-xs sm:text-sm font-medium",
              tab === "devices"
                ? "bg-[var(--color-brand)] text-[var(--color-brand-foreground)]"
                : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
            )}
          >
            {t("tabDevices")}
          </button>
        )}
      </div>

      {tab === "mark" && canWrite && (
        <div role="tabpanel" className={cn("space-y-4", students.length > 0 && "pb-36 sm:pb-28")}>
          <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="att-section">{t("sectionLabel")}</Label>
              <select
                id="att-section"
                value={sectionId}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  guardUnsavedChange(() => {
                    setPendingQueue(null);
                    setSectionId(nextVal);
                  });
                }}
                className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
              >
                {markableSections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.displayName}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="att-date">{t("dateLabel")}</Label>
              <Input
                id="att-date"
                type="date"
                max={todayIst}
                value={attendanceDate}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  guardUnsavedChange(() => {
                    setPendingQueue(null);
                    setAttendanceDate(nextDate);
                  });
                }}
              />
            </div>
            {attendanceMode === "period" && (
              <div className="space-y-1">
                <Label htmlFor="att-period">{t("periodLabel")}</Label>
                <select
                  id="att-period"
                  value={periodId}
                  onChange={(e) => {
                    const nextPeriod = e.target.value;
                    guardUnsavedChange(() => {
                      setPendingQueue(null);
                      setPeriodId(nextPeriod);
                    });
                  }}
                  className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
                >
                  {markablePeriods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {canOverride && attendanceDate !== todayIst && (
            <div className="space-y-1">
              <Label htmlFor="att-override-reason">{t("overrideReasonLabel")}</Label>
              <Input
                id="att-override-reason"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder={t("overrideReasonPlaceholder")}
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={students.length === 0}
              onClick={handleMarkAllPresent}
            >
              {t("markAllPresent")}
            </Button>
          </div>

          {sectionsQuery.isLoading || studentsQuery.isLoading || recordsQuery.isLoading ? (
            <Skeleton className="h-48 w-full rounded-[var(--radius-xl)]" />
          ) : sectionsQuery.isError || studentsQuery.isError || recordsQuery.isError ? (
            <div
              role="alert"
              className="rounded-[var(--radius-xl)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] p-5 flex items-center justify-between gap-3"
            >
              <span className="text-sm text-[var(--color-danger-text)]">{t("errorGeneric")}</span>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  void sectionsQuery.refetch();
                  void studentsQuery.refetch();
                  void recordsQuery.refetch();
                }}
              >
                {t("retryLoad")}
              </Button>
            </div>
          ) : markableSections.length === 0 ? (
            <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 text-sm text-[var(--color-text-muted)]">
              {t("noMarkableSections")}
            </div>
          ) : students.length === 0 ? (
            <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 text-sm text-[var(--color-text-muted)]">
              {t("noStudentsInSection")}
            </div>
          ) : (
            <div className="space-y-2.5">
              {students.map((stu) => {
                const current = draftMarks[stu.id];
                const stuDirty = Boolean(dirtyStudents[stu.id]);
                return (
                  <div
                    key={stu.id}
                    className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex min-h-6 flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold leading-5 text-[var(--color-text)]">
                          {stu.firstName} {stu.lastName}
                        </span>
                        {stuDirty && (
                          <span className="inline-flex h-5 items-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-[11px] leading-none text-[var(--color-text-muted)]">
                            {t("notSavedBadge")}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--color-text-muted)]">
                        {stu.admissionNumber}
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap">
                      {STATUS_OPTIONS.map((st) => (
                        <button
                          key={st}
                          type="button"
                          aria-pressed={current === st}
                          aria-label={`${stu.firstName} ${stu.lastName} ${t(`status_${st}`)}`}
                          onClick={() => handleToggleStudentMark(stu.id, st)}
                          className={cn(
                            "min-h-11 rounded-[var(--radius-md)] border px-2 text-xs font-medium transition-colors",
                            current === st
                              ? "border-[var(--color-brand)] bg-[var(--color-brand)] text-[var(--color-brand-foreground)]"
                              : "border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
                          )}
                        >
                          {t(`status_${st}`)}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {students.length > 0 && (
            <section
              data-testid="attendance-save-bar"
              aria-label={t("saveAttendance")}
              className="fixed bottom-0 inset-x-0 z-30 border-t border-[var(--color-border)] bg-[var(--color-surface-card)]/95 backdrop-blur px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
            >
              <div className="mx-auto max-w-5xl flex flex-wrap items-center justify-between gap-2">
                <div role="status" className="min-w-0 flex-1 text-xs sm:text-sm">
                  {conflictRows && conflictRows.length > 0 ? (
                    <span className="font-medium text-[var(--color-danger-text)]">
                      {t("conflictShort")}
                    </span>
                  ) : pendingQueue?.status === "failed" && pendingQueue.retryable ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--color-text)]">
                      <WifiOff className="h-4 w-4 shrink-0" />
                      <span>
                        {dirtyCount > 0 ? `${t("unsavedCount", { count: dirtyCount })} · ` : ""}
                        {t("unsavedOfflineNotice")}
                      </span>
                    </span>
                  ) : bannerError ? (
                    <span className="font-medium text-[var(--color-danger-text)]">
                      {t("saveErrorShort")}
                    </span>
                  ) : isDirty ? (
                    <span className="font-medium text-[var(--color-text)]">
                      {t("unsavedCount", { count: dirtyCount })} · {t("unsavedMemoryShort")}
                    </span>
                  ) : (
                    <span className="text-[var(--color-text-muted)]">
                      {t("unsavedMemoryShort")}
                    </span>
                  )}
                </div>
                <Button
                  type="button"
                  className="min-h-11 shrink-0"
                  disabled={pendingQueue?.status === "submitting" || students.length === 0}
                  onClick={handleSaveAttendance}
                >
                  {pendingQueue?.status === "submitting" ? t("saving") : t("saveAttendance")}
                </Button>
              </div>
            </section>
          )}
        </div>
      )}

      {tab === "history" && canRead && (
        <div role="tabpanel" className="space-y-4">
          <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="hist-student">{t("studentLabel")}</Label>
              <select
                id="hist-student"
                value={historyStudentId}
                onChange={(e) => setHistoryStudentId(e.target.value)}
                className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.firstName} {s.lastName} ({s.admissionNumber})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="hist-month">{t("monthLabel")}</Label>
              <Input
                id="hist-month"
                type="month"
                value={historyMonth}
                onChange={(e) => setHistoryMonth(e.target.value)}
              />
            </div>
          </div>

          {studentHistoryQuery.isLoading ? (
            <Skeleton className="h-40 w-full rounded-[var(--radius-xl)]" />
          ) : studentHistoryQuery.isError ? (
            <div
              role="alert"
              className="rounded-[var(--radius-xl)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] p-5 flex items-center justify-between gap-3"
            >
              <span className="text-sm text-[var(--color-danger-text)]">{t("errorGeneric")}</span>
              <Button
                type="button"
                variant="outline"
                onClick={() => void studentHistoryQuery.refetch()}
              >
                {t("retryLoad")}
              </Button>
            </div>
          ) : studentHistoryQuery.data ? (
            <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 space-y-3">
              <h2 className="font-display text-base font-semibold text-[var(--color-text)]">
                {studentHistoryQuery.data.firstName
                  ? `${studentHistoryQuery.data.firstName} ${studentHistoryQuery.data.lastName}`
                  : t("tabHistory")}
              </h2>
              {(studentHistoryQuery.data.entries ?? []).length === 0 ? (
                <p className="text-sm text-[var(--color-text-muted)]">{t("historyEmpty")}</p>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6">
                  {studentHistoryQuery.data.entries.map((entry) => (
                    <div
                      key={`${entry.attendanceDate}-${entry.periodId ?? "daily"}`}
                      className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-2.5 text-xs"
                    >
                      <div className="font-medium text-[var(--color-text)]">
                        {entry.attendanceDate.slice(0, 10)}
                      </div>
                      <div className="text-[var(--color-text-muted)]">
                        {t(`status_${entry.status}`)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 text-sm text-[var(--color-text-muted)]">
              {t("historyEmpty")}
            </div>
          )}
        </div>
      )}

      {tab === "reports" && canRead && (
        <div role="tabpanel" className="space-y-4">
          <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="rep-month">{t("monthLabel")}</Label>
              <Input
                id="rep-month"
                type="month"
                value={reportMonth}
                onChange={(e) => setReportMonth(e.target.value)}
              />
            </div>
            {allSections.length > 0 && (
              <div className="space-y-1">
                <Label htmlFor="rep-section">{t("sectionLabel")}</Label>
                <select
                  id="rep-section"
                  value={reportSectionId}
                  onChange={(e) => setReportSectionId(e.target.value)}
                  className="min-h-11 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
                >
                  <option value="">{t("allSections")}</option>
                  {allSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.displayName}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-1.5"
              disabled={exporting}
              onClick={() => handleExport("csv")}
            >
              <Download className="h-4 w-4" />
              {t("exportCsv")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-1.5"
              disabled={exporting}
              onClick={() => handleExport("xlsx")}
            >
              <Download className="h-4 w-4" />
              {t("exportXlsx")}
            </Button>
          </div>

          {monthlyReportQuery.isLoading ? (
            <Skeleton className="h-40 w-full rounded-[var(--radius-xl)]" />
          ) : monthlyReportQuery.isError ? (
            <div
              role="alert"
              className="rounded-[var(--radius-xl)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] p-5 flex items-center justify-between gap-3"
            >
              <span className="text-sm text-[var(--color-danger-text)]">{t("errorGeneric")}</span>
              <Button
                type="button"
                variant="outline"
                onClick={() => void monthlyReportQuery.refetch()}
              >
                {t("retryLoad")}
              </Button>
            </div>
          ) : (monthlyReportQuery.data ?? []).length === 0 ? (
            <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 text-sm text-[var(--color-text-muted)]">
              {t("reportsEmpty")}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)]">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
                    <th className="p-3 font-semibold">{t("studentLabel")}</th>
                    <th className="p-3 font-semibold">{t("status_present")}</th>
                    <th className="p-3 font-semibold">{t("status_absent")}</th>
                    <th className="p-3 font-semibold">{t("status_late")}</th>
                    <th className="p-3 font-semibold">{t("status_leave")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(monthlyReportQuery.data ?? []).map((row) => (
                    <tr
                      key={row.studentId}
                      className="border-b border-[var(--color-border)] last:border-b-0"
                    >
                      <td className="p-3">
                        <div className="font-medium text-[var(--color-text)]">
                          {row.firstName} {row.lastName}
                        </div>
                        <div className="text-xs text-[var(--color-text-muted)]">
                          {row.admissionNumber}
                        </div>
                      </td>
                      <td className="p-3">{row.presentCount}</td>
                      <td className="p-3">{row.absentCount}</td>
                      <td className="p-3">{row.lateCount}</td>
                      <td className="p-3">{row.leaveCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "devices" && canOverride && (
        <div role="tabpanel" className="space-y-6">
          <section className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-[var(--color-text)]">
              {t("settingsTitle")}
            </h2>
            <div className="flex flex-wrap gap-2">
              {(["daily", "period"] as const).map((mode) => (
                <Button
                  key={mode}
                  type="button"
                  variant={attendanceMode === mode ? "default" : "outline"}
                  className="min-h-11"
                  disabled={deviceBusy}
                  onClick={() => handleModeChange(mode)}
                >
                  {t(`mode_${mode}`)}
                </Button>
              ))}
            </div>
          </section>

          {revealedSecret && (
            <div
              role="status"
              className="rounded-[var(--radius-xl)] border border-[var(--color-badge-success-border)] bg-[var(--color-badge-success-bg)] p-4 space-y-2"
            >
              <p className="text-sm font-semibold text-[var(--color-badge-success-text)]">
                {t("secretRevealTitle")}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded bg-[var(--color-surface)] px-2.5 py-1 text-xs font-mono text-[var(--color-text)]">
                  {revealedSecret}
                </code>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-11 gap-1"
                  onClick={() => {
                    void navigator.clipboard?.writeText(revealedSecret);
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  {t("copySecret")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setRevealedSecret(null)}
                >
                  {t("dismissSecret")}
                </Button>
              </div>
            </div>
          )}

          <section className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[var(--color-text)]">
                {t("devicesTitle")}
              </h2>
              <Button
                type="button"
                className="min-h-11 gap-1.5"
                onClick={() => setDeviceDialogOpen(true)}
              >
                <Plus className="h-4 w-4" />
                {t("registerDevice")}
              </Button>
            </div>
            {devicesQuery.isLoading ? (
              <Skeleton className="h-24 w-full rounded-[var(--radius-lg)]" />
            ) : devicesQuery.isError ? (
              <div
                role="alert"
                className="rounded-[var(--radius-lg)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] p-4 flex items-center justify-between gap-2"
              >
                <span className="text-sm text-[var(--color-danger-text)]">{t("errorGeneric")}</span>
                <Button type="button" variant="outline" onClick={() => void devicesQuery.refetch()}>
                  {t("retryLoad")}
                </Button>
              </div>
            ) : (devicesQuery.data ?? []).length === 0 ? (
              <p className="text-sm text-[var(--color-text-muted)]">{t("devicesEmpty")}</p>
            ) : (
              <div className="space-y-2.5">
                {(devicesQuery.data ?? []).map((dev) => (
                  <div
                    key={dev.id}
                    className="rounded-[var(--radius-lg)] border border-[var(--color-border)] p-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[var(--color-text)]">
                        {dev.name}
                      </div>
                      <div className="text-xs text-[var(--color-text-muted)]">
                        {dev.id} · {dev.hasSecondaryKey ? t("rotationActive") : t("singleKey")}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-11 gap-1"
                        disabled={deviceBusy}
                        onClick={async () => {
                          setDeviceBusy(true);
                          try {
                            const res = await attendanceControllerRotateDeviceKey(dev.id);
                            setRevealedSecret(res.primarySecret);
                            await queryClient.invalidateQueries({
                              queryKey: getAttendanceControllerListDevicesQueryKey(),
                            });
                          } catch (err) {
                            setBannerError(mapAttendanceError(err, t));
                          } finally {
                            setDeviceBusy(false);
                          }
                        }}
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        {t("rotateKey")}
                      </Button>
                      {dev.hasSecondaryKey && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="min-h-11"
                          disabled={deviceBusy}
                          onClick={async () => {
                            setDeviceBusy(true);
                            try {
                              await attendanceControllerRevokeSecondaryKey(dev.id);
                              await queryClient.invalidateQueries({
                                queryKey: getAttendanceControllerListDevicesQueryKey(),
                              });
                            } catch (err) {
                              setBannerError(mapAttendanceError(err, t));
                            } finally {
                              setDeviceBusy(false);
                            }
                          }}
                        >
                          {t("revokeSecondary")}
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={t("deleteDevice")}
                        className="min-h-11 text-[var(--color-danger-text)]"
                        disabled={deviceBusy}
                        onClick={async () => {
                          setDeviceBusy(true);
                          try {
                            await attendanceControllerDeleteDevice(dev.id);
                            await queryClient.invalidateQueries({
                              queryKey: getAttendanceControllerListDevicesQueryKey(),
                            });
                          } catch (err) {
                            setBannerError(mapAttendanceError(err, t));
                          } finally {
                            setDeviceBusy(false);
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Confirm Discard Unsaved Marks Dialog */}
      <Dialog
        open={Boolean(pendingLeaveAction)}
        onOpenChange={(open) => !open && setPendingLeaveAction(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("unsavedDialogTitle")}</DialogTitle>
            <DialogDescription>{t("unsavedDialogBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setPendingLeaveAction(null)}
            >
              {t("stayOnPage")}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              onClick={() => {
                const act = pendingLeaveAction;
                setPendingLeaveAction(null);
                setDirtyStudents({});
                setPendingQueue(null);
                lastSyncKeyRef.current = "";
                act?.();
              }}
            >
              {t("discardMarks")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Register Device Dialog */}
      <Dialog open={deviceDialogOpen} onOpenChange={setDeviceDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("registerDevice")}</DialogTitle>
            <DialogDescription>{t("registerDeviceDesc")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRegisterDevice} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="dev-name">{t("deviceName")}</Label>
              <Input
                id="dev-name"
                required
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="dev-location">{t("deviceLocation")}</Label>
              <Input
                id="dev-location"
                value={deviceLocation}
                onChange={(e) => setDeviceLocation(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setDeviceDialogOpen(false)}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" className="min-h-11" disabled={deviceBusy}>
                {t("save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
