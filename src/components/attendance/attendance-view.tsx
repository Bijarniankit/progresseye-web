"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { useAppWorkspace } from "@/components/app/app-session-gate";
import {
  type AttendanceMarkStatus,
  buildAttendanceConflictDiff,
  type ConflictDiffRow,
  computeBulkPayloadSignature,
  createClientRequestId,
  getAsiaKolkataCurrentMonth,
  getAsiaKolkataToday,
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
import { useTimetableControllerListPeriods } from "@/lib/api/generated/endpoints/timetable/timetable";
import type { BulkMarkAttendanceDto } from "@/lib/api/generated/model";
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

interface PendingQueueState {
  clientRequestId: string;
  signature: string;
  payload: BulkMarkAttendanceDto;
  status: "submitting" | "failed";
}

function mapAttendanceError(
  err: unknown,
  t: ReturnType<typeof useTranslations<"app.attendance">>,
): string {
  if (err instanceof ApiProblemError) {
    const code = err.problem.code;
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

export function AttendanceView() {
  const t = useTranslations("app.attendance");
  const queryClient = useQueryClient();
  const { effectivePermissions } = useAppWorkspace();
  const { years, selectedYearId } = useAcademicYear();

  const permSet = React.useMemo(() => new Set(effectivePermissions), [effectivePermissions]);
  const canRead = permSet.has("attendance.record.read");
  const canWrite = permSet.has("attendance.record.write");
  const canOverride = permSet.has("attendance.override.manage");
  const canReadStudents = permSet.has("people.student.read");
  const canReadAcademic = permSet.has("academic.class.read") || permSet.has("academic.year.manage");
  const canReadPeriods = permSet.has("timetable.slot.read");

  const activeYear = React.useMemo(
    () => years.find((y) => y.id === selectedYearId) ?? years.find((y) => y.isCurrent) ?? years[0],
    [years, selectedYearId],
  );
  const effectiveYearId = selectedYearId ?? activeYear?.id ?? "";
  const todayIst = React.useMemo(() => getAsiaKolkataToday(), []);

  const [tab, setTab] = React.useState<AttendanceTab>(canWrite ? "mark" : "history");
  const [sectionId, setSectionId] = React.useState("");
  const [attendanceDate, setAttendanceDate] = React.useState(todayIst);
  const [periodId, setPeriodId] = React.useState("");
  const [overrideReason, setOverrideReason] = React.useState("");

  // Draft state per student + expected server version
  const [draftMarks, setDraftMarks] = React.useState<Record<string, AttendanceMarkStatus>>({});
  const [expectedVersions, setExpectedVersions] = React.useState<Record<string, number | null>>({});

  // React-state-only pending/retry queue (zero storage/cookies/URL/console)
  const [pendingQueue, setPendingQueue] = React.useState<PendingQueueState | null>(null);
  const activeRequestIdRef = React.useRef<string | null>(null);

  // 409 conflict diff resolution state
  const [conflictRows, setConflictRows] = React.useState<ConflictDiffRow[] | null>(null);

  const [bannerError, setBannerError] = React.useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = React.useState<string | null>(null);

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
    { query: { enabled: canReadAcademic && Boolean(effectiveYearId), retry: false } },
  );
  const periodsQuery = useTimetableControllerListPeriods(
    effectiveYearId ? { academicYearId: effectiveYearId } : undefined,
    { query: { enabled: canReadPeriods, retry: false } },
  );
  const studentsQuery = usePeopleControllerListStudents(
    {
      limit: 100,
      ...(effectiveYearId ? { academicYearId: effectiveYearId } : {}),
      ...(sectionId ? { sectionId } : {}),
    },
    { query: { enabled: canReadStudents, retry: false } },
  );

  const attendanceMode = settingsQuery.data?.attendanceMode ?? "daily";
  const sections = sectionsQuery.data ?? EMPTY_SECTIONS;
  const periods = React.useMemo(
    () => [...(periodsQuery.data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder),
    [periodsQuery.data],
  );
  const students = studentsQuery.data?.items ?? EMPTY_STUDENTS;

  React.useEffect(() => {
    if (!sectionId && sections.length > 0) {
      setSectionId(sections[0]?.id ?? "");
    }
  }, [sections, sectionId]);

  React.useEffect(() => {
    if (attendanceMode === "period" && !periodId && periods.length > 0) {
      setPeriodId(periods[0]?.id ?? "");
    }
  }, [attendanceMode, periods, periodId]);

  React.useEffect(() => {
    if (!historyStudentId && students.length > 0) {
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
        enabled: canRead && tab === "reports" && Boolean(reportMonth) && Boolean(effectiveYearId),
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
        enabled: canRead && tab === "history" && Boolean(historyStudentId) && Boolean(historyMonth),
        retry: false,
      },
    },
  );

  const devicesQuery = useAttendanceControllerListDevices({
    query: { enabled: canOverride && tab === "devices", retry: false },
  });

  // Sync draft marks & expected versions whenever server records or student list updates
  // (unless teacher currently has an unresolved conflict or failed pending submission)
  const serverRecords = recordsQuery.data ?? EMPTY_RECORDS;
  const conflictRowsRef = React.useRef(conflictRows);
  conflictRowsRef.current = conflictRows;
  const pendingStatusRef = React.useRef(pendingQueue?.status);
  pendingStatusRef.current = pendingQueue?.status;
  const lastSyncKeyRef = React.useRef<string>("");

  const syncKey = React.useMemo(() => {
    const recPart = serverRecords.map((r) => `${r.studentId}:${r.status}:${r.version}`).join(",");
    const stuPart = students.map((s) => s.id).join(",");
    return `${recPart}|${stuPart}`;
  }, [serverRecords, students]);

  React.useEffect(() => {
    if (lastSyncKeyRef.current === syncKey) return;
    if (conflictRowsRef.current || pendingStatusRef.current === "failed") return;
    lastSyncKeyRef.current = syncKey;
    const byStudent = new Map(serverRecords.map((r) => [r.studentId, r]));
    const nextMarks: Record<string, AttendanceMarkStatus> = {};
    const nextVersions: Record<string, number | null> = {};
    for (const stu of students) {
      const rec = byStudent.get(stu.id);
      if (rec) {
        nextMarks[stu.id] = rec.status as AttendanceMarkStatus;
        nextVersions[stu.id] = rec.version;
      } else {
        nextVersions[stu.id] = null;
      }
    }
    setDraftMarks(nextMarks);
    setExpectedVersions(nextVersions);
  }, [syncKey, serverRecords, students]);

  // Supersede pending/failed submission whenever marks or override reason are edited
  const supersedePendingIfNeeded = React.useCallback(() => {
    if (pendingQueue) {
      activeRequestIdRef.current = null;
      setPendingQueue(null);
    }
  }, [pendingQueue]);

  const handleToggleStudentMark = (studentId: string, status: AttendanceMarkStatus) => {
    supersedePendingIfNeeded();
    setBannerSuccess(null);
    setDraftMarks((prev) => ({ ...prev, [studentId]: status }));
  };

  const handleMarkAllPresent = () => {
    supersedePendingIfNeeded();
    setBannerSuccess(null);
    const all: Record<string, AttendanceMarkStatus> = {};
    for (const stu of students) {
      all[stu.id] = "present";
    }
    setDraftMarks(all);
  };

  const executeBulkSubmit = async (payload: BulkMarkAttendanceDto, signature: string) => {
    setBannerError(null);
    setBannerSuccess(null);
    setConflictRows(null);
    activeRequestIdRef.current = payload.clientRequestId;
    setPendingQueue({
      clientRequestId: payload.clientRequestId,
      signature,
      payload,
      status: "submitting",
    });

    try {
      await attendanceControllerBulkMark(payload);
      // Only clear queue & show success if this submission was not superseded by a newer edit
      if (activeRequestIdRef.current === payload.clientRequestId) {
        activeRequestIdRef.current = null;
        setPendingQueue(null);
        setBannerSuccess(t("saveSuccess"));
        await queryClient.invalidateQueries({
          queryKey: getAttendanceControllerListRecordsQueryKey(),
        });
        await queryClient.invalidateQueries({
          queryKey: getAttendanceControllerGetMonthlyReportQueryKey(),
        });
      }
    } catch (err) {
      // If superseded while in-flight by a mark edit, ignore stale error
      if (activeRequestIdRef.current !== payload.clientRequestId) {
        return;
      }
      if (err instanceof ApiProblemError && err.status === 409) {
        activeRequestIdRef.current = null;
        setPendingQueue(null);
        const latestRecords = await attendanceControllerListRecords({
          academicYearId: effectiveYearId,
          sectionId,
          attendanceDate,
          ...(attendanceMode === "period" && periodId ? { periodId } : {}),
        });
        const diffs = buildAttendanceConflictDiff(
          draftMarks,
          expectedVersions,
          latestRecords,
          students,
        );
        setConflictRows(diffs);
        setBannerError(t("errorConflict"));
        return;
      }

      setPendingQueue({
        clientRequestId: payload.clientRequestId,
        signature,
        payload,
        status: "failed",
      });
      setBannerError(mapAttendanceError(err, t));
    }
  };

  const handleSaveAttendance = async () => {
    if (!effectiveYearId || !sectionId) return;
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

    // Reuse existing clientRequestId ONLY if payload signature is identical
    const clientRequestId =
      pendingQueue && pendingQueue.signature === nextSignature
        ? pendingQueue.clientRequestId
        : createClientRequestId();

    await executeBulkSubmit({ ...basePayload, clientRequestId }, nextSignature);
  };

  const handleRetryPending = async () => {
    if (!pendingQueue || pendingQueue.status !== "failed") return;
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

  if (canRead && settingsQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-72 w-full rounded-[var(--radius-xl)]" />
      </div>
    );
  }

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
          role="alert"
          aria-live="assertive"
          className="rounded-[var(--radius-lg)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] p-4 text-sm text-[var(--color-danger-text)] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{bannerError}</span>
          </div>
          {pendingQueue?.status === "failed" && (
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
        className="flex gap-1 overflow-x-auto rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-1"
      >
        {canWrite && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "mark"}
            onClick={() => setTab("mark")}
            className={cn(
              "min-h-11 flex-1 whitespace-nowrap rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors",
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
            onClick={() => setTab("history")}
            className={cn(
              "min-h-11 flex-1 whitespace-nowrap rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors",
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
            onClick={() => setTab("reports")}
            className={cn(
              "min-h-11 flex-1 whitespace-nowrap rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors",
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
            onClick={() => setTab("devices")}
            className={cn(
              "min-h-11 flex-1 whitespace-nowrap rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors",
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
        <div role="tabpanel" className="space-y-4">
          <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="att-section">{t("sectionLabel")}</Label>
              <select
                id="att-section"
                value={sectionId}
                onChange={(e) => {
                  supersedePendingIfNeeded();
                  setSectionId(e.target.value);
                }}
                className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
              >
                {sections.map((sec) => (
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
                  supersedePendingIfNeeded();
                  setAttendanceDate(e.target.value);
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
                    supersedePendingIfNeeded();
                    setPeriodId(e.target.value);
                  }}
                  className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
                >
                  {periods.map((p) => (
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
                onChange={(e) => {
                  supersedePendingIfNeeded();
                  setOverrideReason(e.target.value);
                }}
                placeholder={t("overrideReasonPlaceholder")}
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={handleMarkAllPresent}
            >
              {t("markAllPresent")}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={pendingQueue?.status === "submitting" || students.length === 0}
              onClick={handleSaveAttendance}
            >
              {pendingQueue?.status === "submitting" ? t("saving") : t("saveAttendance")}
            </Button>
          </div>

          {students.length === 0 ? (
            <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 text-sm text-[var(--color-text-muted)]">
              {t("noStudentsInSection")}
            </div>
          ) : (
            <div className="space-y-2.5">
              {students.map((stu) => {
                const current = draftMarks[stu.id];
                return (
                  <div
                    key={stu.id}
                    className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--color-text)]">
                        {stu.firstName} {stu.lastName}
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
                          onClick={() => handleToggleStudentMark(stu.id, st)}
                          className={cn(
                            "min-h-11 rounded-[var(--radius-md)] border px-2.5 text-xs font-medium transition-colors",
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

          {studentHistoryQuery.data && (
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
            {sections.length > 0 && (
              <div className="space-y-1">
                <Label htmlFor="rep-section">{t("sectionLabel")}</Label>
                <select
                  id="rep-section"
                  value={reportSectionId}
                  onChange={(e) => setReportSectionId(e.target.value)}
                  className="min-h-11 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm"
                >
                  <option value="">{t("allSections")}</option>
                  {sections.map((s) => (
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
            <div className="flex items-center justify-between gap-2">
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
            <div className="space-y-2.5">
              {(devicesQuery.data ?? []).map((dev) => (
                <div
                  key={dev.id}
                  className="rounded-[var(--radius-lg)] border border-[var(--color-border)] p-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="text-sm font-semibold text-[var(--color-text)]">{dev.name}</div>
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
          </section>
        </div>
      )}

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
