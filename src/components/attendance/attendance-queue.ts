import type {
  AttendanceRecordResponseDto,
  BulkMarkAttendanceDto,
  BulkMarkAttendanceDtoEntriesItemStatus,
} from "@/lib/api/generated/model";

export type AttendanceMarkStatus = BulkMarkAttendanceDtoEntriesItemStatus;

export interface ConflictDiffRow {
  studentId: string;
  studentName: string;
  admissionNumber: string;
  localStatus: AttendanceMarkStatus;
  serverStatus: AttendanceMarkStatus | null;
  serverVersion: number | null;
}

export interface MonthCalendarDay {
  day: number;
  dateStr: string;
  status: AttendanceMarkStatus | null;
}

export function getAsiaKolkataToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function getAsiaKolkataCurrentMonth(): string {
  return getAsiaKolkataToday().slice(0, 7);
}

/**
 * Generates an RFC 4122 v4 UUID using Web Crypto.
 * Never falls back to a constant string.
 */
export function createClientRequestId(): string {
  if (typeof crypto !== "undefined") {
    if (typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    if (typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
      bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  }
  throw new Error("Cryptographically secure random UUID generator is unavailable.");
}

export function computeBulkPayloadSignature(
  payload: Omit<BulkMarkAttendanceDto, "clientRequestId">,
): string {
  const normalizedEntries = [...payload.entries]
    .sort((a, b) => a.studentId.localeCompare(b.studentId))
    .map((e) => ({
      studentId: e.studentId,
      status: e.status,
      expectedVersion: e.expectedVersion ?? null,
    }));

  return JSON.stringify({
    academicYearId: payload.academicYearId,
    sectionId: payload.sectionId,
    attendanceDate: payload.attendanceDate,
    periodId: payload.periodId ?? null,
    overrideReason: payload.overrideReason ?? null,
    entries: normalizedEntries,
  });
}

export function buildAttendanceConflictDiff(
  localDraft: Record<string, AttendanceMarkStatus>,
  localExpectedVersions: Record<string, number | null>,
  serverRecords: readonly AttendanceRecordResponseDto[],
  students: ReadonlyArray<{
    id: string;
    firstName: string;
    lastName: string;
    admissionNumber: string;
  }>,
): ConflictDiffRow[] {
  const serverByStudent = new Map(serverRecords.map((r) => [r.studentId, r]));
  const studentById = new Map(students.map((s) => [s.id, s]));
  const diffs: ConflictDiffRow[] = [];

  for (const [studentId, localStatus] of Object.entries(localDraft)) {
    const serverRec = serverByStudent.get(studentId);
    const expectedVer = localExpectedVersions[studentId] ?? null;
    const serverVer = serverRec?.version ?? null;
    const serverStatus = (serverRec?.status as AttendanceMarkStatus | undefined) ?? null;

    if (serverVer !== expectedVer || (serverStatus !== null && serverStatus !== localStatus)) {
      const stu = studentById.get(studentId);
      diffs.push({
        studentId,
        studentName: stu
          ? `${stu.firstName} ${stu.lastName}`
          : (serverRec?.studentName ?? studentId),
        admissionNumber: stu?.admissionNumber ?? serverRec?.admissionNumber ?? "",
        localStatus,
        serverStatus,
        serverVersion: serverVer,
      });
    }
  }

  return diffs;
}

export function buildMonthCalendarDays(
  month: string,
  entries: ReadonlyArray<{ attendanceDate: string; status: string }>,
): MonthCalendarDay[] {
  const match = month.match(/^(\d{4})-(\d{2})$/);
  if (!match?.[1] || !match?.[2]) return [];
  const yearNum = Number.parseInt(match[1], 10);
  const monthNum = Number.parseInt(match[2], 10);
  const daysInMonth = new Date(yearNum, monthNum, 0).getDate();

  const statusByDate = new Map<string, AttendanceMarkStatus>();
  for (const entry of entries) {
    const dateKey = entry.attendanceDate.slice(0, 10);
    if (!statusByDate.has(dateKey)) {
      statusByDate.set(dateKey, entry.status as AttendanceMarkStatus);
    }
  }

  const days: MonthCalendarDay[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${match[1]}-${match[2]}-${String(d).padStart(2, "0")}`;
    days.push({
      day: d,
      dateStr,
      status: statusByDate.get(dateStr) ?? null,
    });
  }
  return days;
}

/**
 * Returns the number of leading empty cells (Monday = 0 .. Sunday = 6) before day 1 of `YYYY-MM`.
 */
export function getMonthLeadingEmptyDays(month: string): number {
  const match = month.match(/^(\d{4})-(\d{2})$/);
  if (!match?.[1] || !match?.[2]) return 0;
  const yearNum = Number.parseInt(match[1], 10);
  const monthNum = Number.parseInt(match[2], 10);
  const jsDay = new Date(yearNum, monthNum - 1, 1).getDay();
  return (jsDay + 6) % 7;
}
