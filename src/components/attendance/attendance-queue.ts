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

export function createClientRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "00000000-0000-4000-8000-000000000000";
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
