"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
} from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { useAppWorkspace } from "@/components/app/app-session-gate";
import { useUnsavedChanges } from "@/components/app/unsaved-changes-context";
import {
  type AssessmentMarkStatus,
  type MarksConflictDiff,
  MarksGrid,
  type MarksGridRow,
} from "@/components/assessment/marks-grid";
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
import { ApiProblemError, customFetchInstance } from "@/lib/api/client";
import {
  useAcademicControllerListClasses,
  useAcademicControllerListSections,
  useAcademicControllerListSubjects,
  useAcademicControllerListTerms,
} from "@/lib/api/generated/endpoints/academic-structure/academic-structure";
import {
  assessmentControllerConfirmLogoUpload,
  assessmentControllerCreateExam,
  assessmentControllerCreateLogoIntent,
  assessmentControllerCreateModeration,
  assessmentControllerCreateScheme,
  assessmentControllerDeleteExamSubject,
  assessmentControllerDeleteLogo,
  assessmentControllerExcludeExamSubject,
  assessmentControllerGenerateReportCards,
  assessmentControllerGetExam,
  assessmentControllerGetReportCardJob,
  assessmentControllerGetReportCardPdf,
  assessmentControllerGetResults,
  assessmentControllerGetTermResults,
  assessmentControllerListMarks,
  assessmentControllerLockMarks,
  assessmentControllerPublishClass,
  assessmentControllerRaiseDispute,
  assessmentControllerReleaseSchedule,
  assessmentControllerResolveDispute,
  assessmentControllerRetryReportCardJob,
  assessmentControllerReviewModeration,
  assessmentControllerSaveMarks,
  assessmentControllerSeedTemplates,
  assessmentControllerSetTermGradingScheme,
  assessmentControllerUnlockMarks,
  assessmentControllerUnpublishClass,
  assessmentControllerUpdateScheme,
  assessmentControllerUpsertExamSubject,
  getAssessmentControllerListExamsQueryKey,
  getAssessmentControllerListSchemesQueryKey,
  useAssessmentControllerListDisputes,
  useAssessmentControllerListExams,
  useAssessmentControllerListModerations,
  useAssessmentControllerListSchemes,
} from "@/lib/api/generated/endpoints/assessment/assessment";
import { usePeopleControllerListStudents } from "@/lib/api/generated/endpoints/people-directory/people-directory";
import { useAuth } from "@/lib/auth/auth-context";
import { cn } from "@/lib/utils";

type AssessmentTab = "exams" | "marks" | "publish" | "results";

interface SchemeBand {
  label: string;
  minPercentage: number | string;
  gradePoint: number | string;
  remark?: string | null;
}

interface SchemeItem {
  id: string;
  name: string;
  templateSource: string;
  isStartingTemplate: boolean;
  passPercentage: number | string;
  bands?: SchemeBand[];
}

const DEFAULT_BANDS_TEXT = "A1:91:10\nA2:81:9\nB1:71:8\nC:50:6\nD:33:4\nE:0:0";

function parseBandsText(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [label = "", min = "0", gp = "0"] = line.split(":").map((p) => p.trim());
      return {
        label: label || "G",
        minPercentage: Number(min),
        gradePoint: Number(gp),
      };
    });
}

interface ExamItem {
  id: string;
  name: string;
  examType: string;
  termId: string;
  academicYearId: string;
  weightage: number | string;
  scheduleReleasedAt: string | null;
  classReleases?: Array<{ id: string; classId: string; status: string }>;
  subjects?: Array<{
    id: string;
    sectionId: string;
    subjectId: string;
    examDate: string;
    startMinute: number;
    endMinute: number;
    maxMarks: number | string;
    passMarks: number | string | null;
    section?: { id: string; name: string; classId: string };
    subject?: { id: string; name: string; code: string | null };
  }>;
}

interface StudentListItem {
  id: string;
  admissionNumber: string;
  firstName: string;
  lastName: string;
  sectionId?: string;
  classId?: string;
}

interface MarkRowApi {
  id: string;
  studentId: string;
  status: AssessmentMarkStatus;
  marksObtained: number | string | null;
  version: number;
  isLocked: boolean;
}

interface ReportCardJobItem {
  id: string;
  status: "queued" | "processing" | "completed" | "failed";
  totalCount: number;
  generatedCount: number;
  errorMessage?: string | null;
}

function mapAssessmentError(
  err: unknown,
  t: ReturnType<typeof useTranslations<"app.assessment">>,
): string {
  if (err instanceof ApiProblemError) {
    if (err.problem.detail) return err.problem.detail;
    const code = err.problem.code;
    if (code === "TWO_FACTOR_REQUIRED") return t("errorTwoFactorRequired");
    if (code === "MARKS_LOCKED") return t("errorMarksLocked");
    if (code === "STRUCTURE_IN_USE") return t("errorStructureInUse");
    if (code === "FORBIDDEN_INSUFFICIENT_PERMISSIONS" || code === "FORBIDDEN") {
      return t("errorForbidden");
    }
  }
  return t("errorGeneric");
}

function formatMinute(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function AssessmentWorkspace() {
  const t = useTranslations("app.assessment");
  const queryClient = useQueryClient();
  const { accessToken } = useAuth();
  const { effectivePermissions: permissions, actorRoles: roles } = useAppWorkspace();
  const { selectedYearId } = useAcademicYear();
  const { requestLeave } = useUnsavedChanges();
  const canWriteExams = permissions.includes("assessment.exam.write");
  const canManageMarks = permissions.includes("assessment.grade.manage");
  const canUnlockMarks = permissions.includes("assessment.grade.unlock");
  const isStaffAdmin = roles.includes("principal") || roles.includes("exam_coordinator");
  const isTeacher = !isStaffAdmin && roles.includes("teacher");
  const isFamilyOnly =
    !isStaffAdmin && !isTeacher && (roles.includes("parent") || roles.includes("student"));

  const availableTabs = React.useMemo<AssessmentTab[]>(() => {
    const tabs: AssessmentTab[] = ["exams"];
    if (!isFamilyOnly && (canManageMarks || canUnlockMarks || isTeacher || isStaffAdmin)) {
      tabs.push("marks");
    }
    if (!isFamilyOnly && canWriteExams) {
      tabs.push("publish");
    }
    tabs.push("results");
    return tabs;
  }, [canManageMarks, canUnlockMarks, canWriteExams, isFamilyOnly, isStaffAdmin, isTeacher]);

  const [activeTab, setActiveTab] = React.useState<AssessmentTab>("exams");
  const [selectedExamId, setSelectedExamId] = React.useState<string>("");
  const [selectedSubjectId, setSelectedSubjectId] = React.useState<string>("");
  const [selectedClassId, setSelectedClassId] = React.useState<string>("");
  const [selectedTermId, setSelectedTermId] = React.useState<string>("");
  const [selectedChildId, setSelectedChildId] = React.useState<string>("");

  const [actionError, setActionError] = React.useState<string | null>(null);
  const [actionNotice, setActionNotice] = React.useState<string | null>(null);

  // Queries
  const schemesQuery = useAssessmentControllerListSchemes({
    query: { enabled: !isFamilyOnly },
  });
  const examsQuery = useAssessmentControllerListExams(
    selectedYearId ? { academicYearId: selectedYearId } : undefined,
  );
  const termsQuery = useAcademicControllerListTerms(selectedYearId ?? "", {
    query: { enabled: Boolean(selectedYearId) },
  });
  const classesQuery = useAcademicControllerListClasses(undefined, {
    query: { enabled: !isFamilyOnly || true },
  });
  const sectionsQuery = useAcademicControllerListSections(
    selectedYearId ? { academicYearId: selectedYearId } : undefined,
  );
  const subjectsQuery = useAcademicControllerListSubjects(undefined, {
    query: { enabled: !isFamilyOnly },
  });
  const studentsQuery = usePeopleControllerListStudents({ limit: 100 });
  const moderationsQuery = useAssessmentControllerListModerations({
    query: { enabled: !isFamilyOnly && (canManageMarks || canUnlockMarks) },
  });
  const disputesQuery = useAssessmentControllerListDisputes();

  const schemes = (schemesQuery.data as unknown as SchemeItem[] | undefined) ?? [];
  const exams = (examsQuery.data as unknown as ExamItem[] | undefined) ?? [];
  const terms =
    (termsQuery.data as unknown as Array<{ id: string; name: string }> | undefined) ?? [];
  const classes =
    (classesQuery.data as unknown as Array<{ id: string; name: string }> | undefined) ?? [];
  const sections =
    (sectionsQuery.data as unknown as
      | Array<{ id: string; name: string; classId: string }>
      | undefined) ?? [];
  const subjects =
    (subjectsQuery.data as unknown as
      | Array<{ id: string; name: string; code: string | null }>
      | undefined) ?? [];
  const studentsRaw = studentsQuery.data as unknown as
    | { items?: StudentListItem[] }
    | StudentListItem[]
    | undefined;
  const students: StudentListItem[] = Array.isArray(studentsRaw)
    ? studentsRaw
    : (studentsRaw?.items ?? []);

  // Auto-select defaults
  React.useEffect(() => {
    if (!selectedExamId && exams.length > 0 && exams[0]) {
      setSelectedExamId(exams[0].id);
    }
  }, [exams, selectedExamId]);

  React.useEffect(() => {
    if (!selectedTermId && terms.length > 0 && terms[0]) {
      setSelectedTermId(terms[0].id);
    } else if (!selectedTermId && exams.length > 0 && exams[0]?.termId) {
      setSelectedTermId(exams[0].termId);
    }
  }, [terms, exams, selectedTermId]);

  React.useEffect(() => {
    if (!selectedClassId && classes.length > 0 && classes[0]) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  React.useEffect(() => {
    if (!selectedChildId && students.length > 0 && students[0]) {
      setSelectedChildId(students[0].id);
    }
  }, [students, selectedChildId]);

  // Exam detail
  const [examDetail, setExamDetail] = React.useState<ExamItem | null>(null);
  const refreshExamDetail = React.useCallback(async () => {
    if (!selectedExamId) {
      setExamDetail(null);
      return;
    }
    try {
      const detail = (await assessmentControllerGetExam(selectedExamId)) as unknown as ExamItem;
      setExamDetail(detail);
      if (detail.subjects && detail.subjects.length > 0 && !selectedSubjectId) {
        setSelectedSubjectId(detail.subjects[0].id);
      }
    } catch {
      setExamDetail(null);
    }
  }, [selectedExamId, selectedSubjectId]);

  React.useEffect(() => {
    void refreshExamDetail();
  }, [refreshExamDetail]);

  // Create exam form state
  const [newExamName, setNewExamName] = React.useState("");
  const [newExamType, setNewExamType] = React.useState<"unit_test" | "mid_term" | "final">(
    "mid_term",
  );
  const [newExamWeight, setNewExamWeight] = React.useState("100");
  const [newExamSchemeId, setNewExamSchemeId] = React.useState("");

  React.useEffect(() => {
    if (!newExamSchemeId && schemes.length > 0 && schemes[0]) {
      setNewExamSchemeId(schemes[0].id);
    }
  }, [schemes, newExamSchemeId]);

  // Schedule subject form state
  const [schedSectionId, setSchedSectionId] = React.useState("");
  const [schedSubjectId, setSchedSubjectId] = React.useState("");
  const [schedDate, setSchedDate] = React.useState("2026-09-15");
  const [schedMax, setSchedMax] = React.useState("100");
  const [schedPass, setSchedPass] = React.useState("33");
  const [excludeReason, setExcludeReason] = React.useState("");

  // Marks grid state
  const [marksRows, setMarksRows] = React.useState<MarksGridRow[]>([]);
  const [marksLoading, setMarksLoading] = React.useState(false);
  const [unlockReason, setUnlockReason] = React.useState("");

  const activeExamSubject = React.useMemo(
    () => examDetail?.subjects?.find((s) => s.id === selectedSubjectId) ?? null,
    [examDetail, selectedSubjectId],
  );

  const loadSubjectMarks = React.useCallback(async () => {
    if (!selectedExamId || !selectedSubjectId || !activeExamSubject) {
      setMarksRows([]);
      return;
    }
    setMarksLoading(true);
    try {
      const serverMarks = (await assessmentControllerListMarks(
        selectedExamId,
        selectedSubjectId,
      )) as unknown as MarkRowApi[];
      const markByStudent = new Map(serverMarks.map((m) => [m.studentId, m]));
      const sectionStudents = students.filter(
        (st) => !st.sectionId || st.sectionId === activeExamSubject.sectionId,
      );
      const nextRows: MarksGridRow[] = sectionStudents.map((st) => {
        const m = markByStudent.get(st.id);
        return {
          markId: m?.id,
          studentId: st.id,
          admissionNumber: st.admissionNumber,
          studentName: `${st.firstName} ${st.lastName}`,
          status: m?.status ?? "present",
          marksObtained:
            m?.marksObtained !== null && m?.marksObtained !== undefined
              ? Number(m.marksObtained)
              : null,
          version: m?.version ?? null,
          isLocked: m?.isLocked ?? false,
        };
      });
      setMarksRows(nextRows);
    } catch (err) {
      setActionError(mapAssessmentError(err, t));
    } finally {
      setMarksLoading(false);
    }
  }, [activeExamSubject, selectedExamId, selectedSubjectId, students, t]);

  React.useEffect(() => {
    if (activeTab === "marks") {
      void loadSubjectMarks();
    }
  }, [activeTab, loadSubjectMarks]);

  // Grading scheme dialog state
  const [schemeDialogOpen, setSchemeDialogOpen] = React.useState(false);
  const [editingSchemeId, setEditingSchemeId] = React.useState<string | null>(null);
  const [schemeName, setSchemeName] = React.useState("");
  const [schemePassPct, setSchemePassPct] = React.useState("33");
  const [schemeBandsText, setSchemeBandsText] = React.useState(DEFAULT_BANDS_TEXT);

  // Delete exam subject confirm dialog state
  const [deleteSubjectTarget, setDeleteSubjectTarget] = React.useState<{
    id: string;
    label: string;
  } | null>(null);

  // Moderation request dialog state
  const [moderationTargetRow, setModerationTargetRow] = React.useState<MarksGridRow | null>(null);
  const [modProposedStatus, setModProposedStatus] = React.useState<AssessmentMarkStatus>("present");
  const [modProposedMarks, setModProposedMarks] = React.useState("");
  const [modReason, setModReason] = React.useState("");

  // Resolve dispute dialog state
  const [disputeTarget, setDisputeTarget] = React.useState<{
    id: string;
    reason: string;
  } | null>(null);
  const [disputeAction, setDisputeAction] = React.useState<"propose_moderation" | "reject">(
    "propose_moderation",
  );
  const [disputeProposedStatus, setDisputeProposedStatus] =
    React.useState<AssessmentMarkStatus>("present");
  const [disputeProposedMarks, setDisputeProposedMarks] = React.useState("");
  const [disputeResolutionNote, setDisputeResolutionNote] = React.useState("");

  const anyMarksLocked = React.useMemo(() => marksRows.some((r) => r.isLocked), [marksRows]);

  // Publish & Report Cards state
  const [publishBlockers, setPublishBlockers] = React.useState<string | null>(null);
  const [unpublishReason, setUnpublishReason] = React.useState("");
  const [reportCardJob, setReportCardJob] = React.useState<ReportCardJobItem | null>(null);

  React.useEffect(() => {
    if (
      !reportCardJob ||
      (reportCardJob.status !== "queued" && reportCardJob.status !== "processing")
    ) {
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const latest = (await assessmentControllerGetReportCardJob(
          reportCardJob.id,
        )) as unknown as ReportCardJobItem;
        setReportCardJob(latest);
      } catch {
        // Keep polling until terminal or unmount
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [reportCardJob]);

  // Results state
  const [examResultsData, setExamResultsData] = React.useState<{
    releaseStatus: "unpublished" | "published" | "revision_required";
    message?: string | null;
    results: Array<{
      studentId: string;
      totalObtained: number | string;
      totalMax: number | string;
      percentage: number | string | null;
      grade: string | null;
      passed: boolean;
      sectionRank: number | null;
      classRank: number | null;
    }>;
  } | null>(null);
  const [examResultsError, setExamResultsError] = React.useState<{
    code?: string;
    message: string;
  } | null>(null);

  const [termResultsData, setTermResultsData] = React.useState<{
    termStatus: "incomplete" | "complete";
    message?: string | null;
    publishedExamCount: number;
    totalExamCount: number;
    results: Array<{
      studentId: string;
      weightedPercentage: number | null;
      grade: string | null;
      passed: boolean;
      rank: number | null;
    }>;
  } | null>(null);

  const selectedChild = React.useMemo(
    () => students.find((s) => s.id === selectedChildId) ?? null,
    [selectedChildId, students],
  );
  const effectiveResultsClassId =
    isFamilyOnly && selectedChild?.classId ? selectedChild.classId : selectedClassId;

  const loadResults = React.useCallback(async () => {
    if (!selectedExamId || !effectiveResultsClassId) return;
    setExamResultsError(null);
    try {
      const data = (await assessmentControllerGetResults(selectedExamId, {
        classId: effectiveResultsClassId,
      })) as unknown as typeof examResultsData;
      setExamResultsData(data);
    } catch (err) {
      setExamResultsData(null);
      if (err instanceof ApiProblemError) {
        setExamResultsError({
          code: err.problem.code,
          message: err.problem.detail ?? mapAssessmentError(err, t),
        });
      } else {
        setExamResultsError({ message: t("errorGeneric") });
      }
    }

    if (selectedTermId) {
      try {
        const tData = (await assessmentControllerGetTermResults(selectedTermId, {
          classId: effectiveResultsClassId,
        })) as unknown as typeof termResultsData;
        setTermResultsData(tData);
      } catch {
        setTermResultsData(null);
      }
    }
  }, [effectiveResultsClassId, selectedExamId, selectedTermId, t]);

  React.useEffect(() => {
    if (activeTab === "results") {
      void loadResults();
    }
  }, [activeTab, loadResults]);

  // Logo upload
  const [logoStatus, setLogoStatus] = React.useState<string | null>(null);
  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setActionError(null);
    setActionNotice(null);
    if (file.type !== "image/png" && file.type !== "image/jpeg") {
      setActionError("School logo must be a PNG or JPEG image (SVG is not allowed).");
      return;
    }
    try {
      const intent = (await assessmentControllerCreateLogoIntent({
        contentType: file.type,
      })) as unknown as {
        objectKey: string;
        uploadUrl: string;
        fields: Record<string, string>;
      };
      const form = new FormData();
      for (const [k, v] of Object.entries(intent.fields)) {
        form.append(k, v);
      }
      form.append("file", file);
      const uploadRes = await fetch(intent.uploadUrl, { method: "POST", body: form });
      if (!uploadRes.ok) {
        throw new Error("Failed to upload logo to storage.");
      }
      await assessmentControllerConfirmLogoUpload({ objectKey: intent.objectKey });
      setLogoStatus(file.name);
      setActionNotice("School logo updated.");
    } catch (err) {
      setActionError(mapAssessmentError(err, t));
    }
  };

  const handleDownloadHallTicket = async (params: { studentId?: string; sectionId?: string }) => {
    if (!selectedExamId) return;
    setActionError(null);
    try {
      const qs = new URLSearchParams();
      if (params.studentId) qs.set("studentId", params.studentId);
      if (params.sectionId) qs.set("sectionId", params.sectionId);
      const res = await fetch(
        `/api/v1/assessment/exams/${selectedExamId}/hall-tickets/pdf?${qs.toString()}`,
        {
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        },
      );
      if (!res.ok) {
        throw new Error(`Hall ticket download failed (${res.status}).`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `hall-ticket-${selectedExamId}.pdf`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  const handleDownloadReportCard = async (studentId: string) => {
    if (!selectedExamId) return;
    setActionError(null);
    try {
      const res = (await assessmentControllerGetReportCardPdf(
        selectedExamId,
        studentId,
      )) as unknown as { url: string };
      window.open(res.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setActionError(mapAssessmentError(err, t));
    }
  };

  const [disputeReason, setDisputeReason] = React.useState("");
  const [disputeMarkId, setDisputeMarkId] = React.useState("");

  if (examsQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-[var(--color-text-muted)]">
        {isFamilyOnly ? t("familySubtitle") : t("subtitle")}
      </p>

      {/* Compact tab bar (all tabs visible without clipping at 360px) */}
      <div
        role="tablist"
        aria-label={t("pageTitle")}
        className="flex flex-wrap gap-1.5 border-b border-[var(--color-border)] pb-2 sm:gap-2"
      >
        {availableTabs.map((tab) => {
          const label =
            tab === "exams"
              ? t("tabExams")
              : tab === "marks"
                ? t("tabMarks")
                : tab === "publish"
                  ? t("tabPublish")
                  : t("tabResults");
          const isActive = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => requestLeave(() => setActiveTab(tab))}
              className={cn(
                "min-h-11 shrink-0 rounded-md px-2.5 py-2 text-xs font-medium sm:px-3.5 sm:text-sm",
                isActive
                  ? "bg-[var(--color-brand)] text-[var(--color-brand-foreground)] shadow-[var(--shadow-e1)]"
                  : "border border-[var(--color-border)] bg-[var(--color-surface-card)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-text)]",
              )}
            >
              {label}
            </button>
          );
        })}
      </div>

      {actionError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {actionNotice ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-md border border-primary/40 bg-primary/10 p-3 text-sm text-foreground"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <span>{actionNotice}</span>
        </div>
      ) : null}

      {/* Shared Exam selector */}
      {exams.length > 0 ? (
        <div className="flex flex-wrap items-end gap-3 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-3">
          <div className="min-w-[200px] flex-1">
            <Label htmlFor="assessment-exam-select">{t("selectExam")}</Label>
            <select
              id="assessment-exam-select"
              value={selectedExamId}
              onChange={(e) => requestLeave(() => setSelectedExamId(e.target.value))}
              className="mt-1 min-h-11 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] px-3 text-sm"
            >
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          </div>
          {isFamilyOnly && students.length > 1 ? (
            <div className="min-w-[180px] flex-1">
              <Label htmlFor="assessment-child-select">{t("selectChild")}</Label>
              <select
                id="assessment-child-select"
                value={selectedChildId}
                onChange={(e) => setSelectedChildId(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] px-3 text-sm"
              >
                {students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.firstName} {st.lastName} ({st.admissionNumber})
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* TAB 1: EXAMS & SCHEDULES */}
      {activeTab === "exams" ? (
        <div className="space-y-6">
          {!isFamilyOnly ? (
            <section className="space-y-3 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">{t("schemesHeading")}</h2>
                {canWriteExams ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      className="min-h-11"
                      onClick={() => {
                        setEditingSchemeId(null);
                        setSchemeName("");
                        setSchemePassPct("33");
                        setSchemeBandsText(DEFAULT_BANDS_TEXT);
                        setSchemeDialogOpen(true);
                      }}
                    >
                      <Plus className="mr-2 size-4" />
                      {t("createScheme")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      onClick={async () => {
                        setActionError(null);
                        try {
                          await assessmentControllerSeedTemplates();
                          await queryClient.invalidateQueries({
                            queryKey: getAssessmentControllerListSchemesQueryKey(),
                          });
                          setActionNotice("Seeded CBSE-style and ICSE-style starting templates.");
                        } catch (err) {
                          setActionError(mapAssessmentError(err, t));
                        }
                      }}
                    >
                      <Sparkles className="mr-2 size-4" />
                      {t("seedTemplates")}
                    </Button>
                  </div>
                ) : null}
              </div>
              {schemes.length === 0 ? (
                <p className="text-sm text-[var(--color-text-muted)]">{t("schemesEmpty")}</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {schemes.map((sc) => (
                    <div
                      key={sc.id}
                      className="rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{sc.name}</span>
                        <div className="flex items-center gap-2">
                          {sc.isStartingTemplate ? (
                            <span className="rounded bg-[var(--color-surface-muted)] px-2 py-0.5 text-xs">
                              {t("templateBadge")}
                            </span>
                          ) : null}
                          {canWriteExams ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="min-h-9"
                              aria-label={`${t("editScheme")}: ${sc.name}`}
                              onClick={() => {
                                setEditingSchemeId(sc.id);
                                setSchemeName(sc.name);
                                setSchemePassPct(String(sc.passPercentage));
                                setSchemeBandsText(
                                  sc.bands && sc.bands.length > 0
                                    ? sc.bands
                                        .map((b) => `${b.label}:${b.minPercentage}:${b.gradePoint}`)
                                        .join("\n")
                                    : DEFAULT_BANDS_TEXT,
                                );
                                setSchemeDialogOpen(true);
                              }}
                            >
                              <Pencil className="mr-1 size-3.5" />
                              {t("editScheme")}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                        Pass: {sc.passPercentage}%
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : null}

          {canWriteExams ? (
            <section className="space-y-3 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4">
              <h2 className="text-base font-semibold">{t("createExam")}</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <Label htmlFor="new-exam-name">{t("examNameLabel")}</Label>
                  <Input
                    id="new-exam-name"
                    className="mt-1 min-h-11"
                    value={newExamName}
                    onChange={(e) => setNewExamName(e.target.value)}
                    placeholder="Mid-Term Exam"
                  />
                </div>
                <div>
                  <Label htmlFor="new-exam-type">{t("examTypeLabel")}</Label>
                  <select
                    id="new-exam-type"
                    value={newExamType}
                    onChange={(e) =>
                      setNewExamType(e.target.value as "unit_test" | "mid_term" | "final")
                    }
                    className="mt-1 min-h-11 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] px-3 text-sm"
                  >
                    <option value="unit_test">Unit Test</option>
                    <option value="mid_term">Mid Term</option>
                    <option value="final">Final</option>
                  </select>
                </div>
                <div>
                  <Label htmlFor="new-exam-term">{t("termLabel")}</Label>
                  <select
                    id="new-exam-term"
                    value={selectedTermId}
                    onChange={(e) => setSelectedTermId(e.target.value)}
                    className="mt-1 min-h-11 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] px-3 text-sm"
                  >
                    {terms.map((tm) => (
                      <option key={tm.id} value={tm.id}>
                        {tm.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="new-exam-scheme">{t("schemeLabel")}</Label>
                  <select
                    id="new-exam-scheme"
                    value={newExamSchemeId}
                    onChange={(e) => setNewExamSchemeId(e.target.value)}
                    className="mt-1 min-h-11 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] px-3 text-sm"
                  >
                    {schemes.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-32">
                  <Label htmlFor="new-exam-weight">{t("weightageLabel")}</Label>
                  <Input
                    id="new-exam-weight"
                    type="number"
                    className="mt-1 min-h-11"
                    value={newExamWeight}
                    onChange={(e) => setNewExamWeight(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  className="min-h-11"
                  disabled={
                    !selectedYearId || !selectedTermId || !newExamSchemeId || !newExamName.trim()
                  }
                  onClick={async () => {
                    setActionError(null);
                    if (!selectedYearId) return;
                    try {
                      await assessmentControllerCreateExam({
                        academicYearId: selectedYearId,
                        termId: selectedTermId,
                        gradingSchemeId: newExamSchemeId,
                        name: newExamName.trim(),
                        examType: newExamType,
                        weightage: Number(newExamWeight),
                      });
                      setNewExamName("");
                      await queryClient.invalidateQueries({
                        queryKey: getAssessmentControllerListExamsQueryKey(),
                      });
                      setActionNotice("Exam created.");
                    } catch (err) {
                      setActionError(mapAssessmentError(err, t));
                    }
                  }}
                >
                  {t("createExam")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={!selectedTermId || !newExamSchemeId}
                  onClick={async () => {
                    setActionError(null);
                    try {
                      await assessmentControllerSetTermGradingScheme(selectedTermId, {
                        gradingSchemeId: newExamSchemeId,
                      });
                      setActionNotice("Term grading scheme snapshotted.");
                    } catch (err) {
                      setActionError(mapAssessmentError(err, t));
                    }
                  }}
                >
                  Set Term Grading Scheme
                </Button>
              </div>
            </section>
          ) : null}

          {/* Selected Exam Schedule & Hall Tickets */}
          {examDetail ? (
            <section className="space-y-4 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold">{examDetail.name}</h2>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    {examDetail.scheduleReleasedAt
                      ? t("scheduleReleased")
                      : t("scheduleUnreleased")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canWriteExams && !examDetail.scheduleReleasedAt ? (
                    <Button
                      type="button"
                      className="min-h-11"
                      onClick={async () => {
                        setActionError(null);
                        try {
                          await assessmentControllerReleaseSchedule(examDetail.id);
                          await refreshExamDetail();
                          setActionNotice("Exam schedule released.");
                        } catch (err) {
                          setActionError(mapAssessmentError(err, t));
                        }
                      }}
                    >
                      {t("releaseSchedule")}
                    </Button>
                  ) : null}
                  {examDetail.scheduleReleasedAt && isFamilyOnly && selectedChildId ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => void handleDownloadHallTicket({ studentId: selectedChildId })}
                    >
                      <Download className="mr-2 size-4" />
                      {t("hallTicketDownload")}
                    </Button>
                  ) : null}
                </div>
              </div>

              {examDetail.subjects && examDetail.subjects.length > 0 ? (
                <div className="rounded border border-[var(--color-border)]">
                  <div className="divide-y divide-[var(--color-border)] sm:hidden">
                    {examDetail.subjects.map((sub) => (
                      <div key={sub.id} className="space-y-2 p-3 text-sm">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-medium">{sub.subject?.name ?? sub.subjectId}</div>
                            <div className="text-xs text-[var(--color-text-muted)]">
                              Section {sub.section?.name ?? sub.sectionId} · Max {sub.maxMarks}
                            </div>
                          </div>
                          {canWriteExams ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="min-h-11 shrink-0"
                              aria-label={`${t("deleteSubject")} ${sub.subject?.name ?? sub.subjectId}`}
                              onClick={() =>
                                setDeleteSubjectTarget({
                                  id: sub.id,
                                  label: `${sub.subject?.name ?? sub.subjectId} (${sub.section?.name ?? sub.sectionId})`,
                                })
                              }
                            >
                              <Trash2 className="mr-1 size-3.5" />
                              {t("deleteSubject")}
                            </Button>
                          ) : null}
                        </div>
                        <div className="text-xs text-[var(--color-text-muted)]">
                          {sub.examDate.slice(0, 10)} · {formatMinute(sub.startMinute)} -{" "}
                          {formatMinute(sub.endMinute)}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="hidden overflow-x-auto sm:block">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] text-left text-xs uppercase text-[var(--color-text-muted)]">
                          <th className="px-3 py-2">Subject</th>
                          <th className="px-3 py-2">Section</th>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Time</th>
                          <th className="px-3 py-2 text-right">Max</th>
                          {canWriteExams ? <th className="px-3 py-2 text-right">Actions</th> : null}
                        </tr>
                      </thead>
                      <tbody>
                        {examDetail.subjects.map((sub) => (
                          <tr
                            key={sub.id}
                            className="border-b border-[var(--color-border)] last:border-b-0"
                          >
                            <td className="px-3 py-2 font-medium">
                              {sub.subject?.name ?? sub.subjectId}
                            </td>
                            <td className="px-3 py-2">{sub.section?.name ?? sub.sectionId}</td>
                            <td className="px-3 py-2">{sub.examDate.slice(0, 10)}</td>
                            <td className="px-3 py-2">
                              {formatMinute(sub.startMinute)} - {formatMinute(sub.endMinute)}
                            </td>
                            <td className="px-3 py-2 text-right">{sub.maxMarks}</td>
                            {canWriteExams ? (
                              <td className="px-3 py-2 text-right">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="min-h-9"
                                  aria-label={`${t("deleteSubject")} ${sub.subject?.name ?? sub.subjectId}`}
                                  onClick={() =>
                                    setDeleteSubjectTarget({
                                      id: sub.id,
                                      label: `${sub.subject?.name ?? sub.subjectId} (${sub.section?.name ?? sub.sectionId})`,
                                    })
                                  }
                                >
                                  <Trash2 className="mr-1 size-3.5" />
                                  {t("deleteSubject")}
                                </Button>
                              </td>
                            ) : null}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[var(--color-text-muted)]">{t("examsEmpty")}</p>
              )}

              {canWriteExams ? (
                <div className="space-y-3 border-t pt-3">
                  <h3 className="text-sm font-medium">{t("scheduleSubject")}</h3>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                    <select
                      aria-label={t("selectSection")}
                      value={schedSectionId}
                      onChange={(e) => setSchedSectionId(e.target.value)}
                      className="min-h-11 rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] px-2 text-sm"
                    >
                      <option value="">{t("selectSection")}</option>
                      {sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={t("selectSubject")}
                      value={schedSubjectId}
                      onChange={(e) => setSchedSubjectId(e.target.value)}
                      className="min-h-11 rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] px-2 text-sm"
                    >
                      <option value="">{t("selectSubject")}</option>
                      {subjects.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.name}
                        </option>
                      ))}
                    </select>
                    <Input
                      type="date"
                      aria-label="Exam date"
                      className="min-h-11"
                      value={schedDate}
                      onChange={(e) => setSchedDate(e.target.value)}
                    />
                    <Input
                      type="number"
                      aria-label="Max marks"
                      className="min-h-11"
                      value={schedMax}
                      onChange={(e) => setSchedMax(e.target.value)}
                      placeholder="Max marks"
                    />
                    <Button
                      type="button"
                      className="min-h-11"
                      disabled={!schedSectionId || !schedSubjectId}
                      onClick={async () => {
                        setActionError(null);
                        try {
                          await assessmentControllerUpsertExamSubject(examDetail.id, {
                            sectionId: schedSectionId,
                            subjectId: schedSubjectId,
                            examDate: schedDate,
                            startMinute: 540,
                            endMinute: 660,
                            maxMarks: Number(schedMax),
                            passMarks: Number(schedPass),
                          });
                          await refreshExamDetail();
                          setActionNotice("Exam subject scheduled.");
                        } catch (err) {
                          setActionError(mapAssessmentError(err, t));
                        }
                      }}
                    >
                      {t("scheduleSubject")}
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      className="min-h-11 max-w-xs"
                      placeholder={t("exclusionReason")}
                      value={excludeReason}
                      onChange={(e) => setExcludeReason(e.target.value)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      disabled={!schedSectionId || !schedSubjectId || !excludeReason.trim()}
                      onClick={async () => {
                        setActionError(null);
                        try {
                          await assessmentControllerExcludeExamSubject(examDetail.id, {
                            sectionId: schedSectionId,
                            subjectId: schedSubjectId,
                            reason: excludeReason.trim(),
                          });
                          setExcludeReason("");
                          setActionNotice("Subject excluded from exam for section.");
                        } catch (err) {
                          setActionError(mapAssessmentError(err, t));
                        }
                      }}
                    >
                      {t("excludeSubject")}
                    </Button>
                    {examDetail.scheduleReleasedAt && schedSectionId ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        onClick={() => void handleDownloadHallTicket({ sectionId: schedSectionId })}
                      >
                        <Download className="mr-2 size-4" />
                        {t("hallTicketDownload")}
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          {canWriteExams ? (
            <section className="space-y-2 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4">
              <h2 className="text-base font-semibold">{t("schoolLogoHeading")}</h2>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted">
                  <Upload className="size-4" />
                  <span>{t("uploadLogo")}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    className="sr-only"
                    onChange={(e) => void handleLogoFileChange(e)}
                  />
                </label>
                {logoStatus ? (
                  <span className="text-xs text-[var(--color-text-muted)]">{logoStatus}</span>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11"
                  onClick={async () => {
                    await assessmentControllerDeleteLogo();
                    setLogoStatus(null);
                    setActionNotice("School logo removed.");
                  }}
                >
                  {t("deleteLogo")}
                </Button>
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {/* TAB 2: MARKS ENTRY */}
      {activeTab === "marks" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-3">
            <div className="min-w-[200px] flex-1">
              <Label htmlFor="marks-subject-select">{t("selectSubject")}</Label>
              <select
                id="marks-subject-select"
                value={selectedSubjectId}
                onChange={(e) => requestLeave(() => setSelectedSubjectId(e.target.value))}
                className="mt-1 min-h-11 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] px-3 text-sm"
              >
                <option value="">{t("selectSubject")}</option>
                {(examDetail?.subjects ?? []).map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.subject?.name ?? sub.subjectId} ({sub.section?.name ?? sub.sectionId})
                  </option>
                ))}
              </select>
            </div>
            {canManageMarks && selectedExamId && selectedSubjectId ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={async () => {
                  setActionError(null);
                  try {
                    await assessmentControllerLockMarks(selectedExamId, selectedSubjectId, {});
                    await loadSubjectMarks();
                    setActionNotice("Subject marks locked.");
                  } catch (err) {
                    setActionError(mapAssessmentError(err, t));
                  }
                }}
              >
                <Lock className="mr-2 size-4" />
                {t("lockMarks")}
              </Button>
            ) : null}
          </div>

          {canUnlockMarks && selectedExamId && selectedSubjectId && anyMarksLocked ? (
            <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-3">
              <Input
                aria-label={t("unlockReason")}
                className="min-h-11 max-w-sm"
                placeholder={t("unlockReason")}
                value={unlockReason}
                onChange={(e) => setUnlockReason(e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={unlockReason.trim().length < 3}
                onClick={async () => {
                  setActionError(null);
                  try {
                    await assessmentControllerUnlockMarks(selectedExamId, selectedSubjectId, {
                      reason: unlockReason.trim(),
                    });
                    setUnlockReason("");
                    await loadSubjectMarks();
                    setActionNotice("Marks unlocked.");
                  } catch (err) {
                    setActionError(mapAssessmentError(err, t));
                  }
                }}
              >
                <Unlock className="mr-2 size-4" />
                {t("unlockMarks")}
              </Button>
            </div>
          ) : null}

          {marksLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : activeExamSubject ? (
            <MarksGrid
              rows={marksRows}
              maxMarks={Number(activeExamSubject.maxMarks)}
              canEdit={canManageMarks}
              onRequestModeration={
                canManageMarks || isTeacher
                  ? (row) => {
                      setModerationTargetRow(row);
                      setModProposedStatus(row.status);
                      setModProposedMarks(
                        row.marksObtained !== null ? String(row.marksObtained) : "",
                      );
                      setModReason("");
                    }
                  : undefined
              }
              onSave={async (entries) => {
                try {
                  await assessmentControllerSaveMarks(selectedExamId, selectedSubjectId, {
                    entries,
                  });
                  await loadSubjectMarks();
                  return { ok: true };
                } catch (err) {
                  if (
                    err instanceof ApiProblemError &&
                    err.status === 409 &&
                    err.problem.code === "CONFLICT"
                  ) {
                    const latestServer = (await assessmentControllerListMarks(
                      selectedExamId,
                      selectedSubjectId,
                    )) as unknown as MarkRowApi[];
                    const serverByStu = new Map(latestServer.map((m) => [m.studentId, m]));
                    const conflicts: MarksConflictDiff[] = entries
                      .map((entry) => {
                        const srv = serverByStu.get(entry.studentId);
                        const row = marksRows.find((r) => r.studentId === entry.studentId);
                        if (!srv) return null;
                        return {
                          studentId: entry.studentId,
                          studentName: row?.studentName ?? entry.studentId,
                          yoursStatus: entry.status,
                          yoursMarks:
                            entry.marksObtained !== null ? String(entry.marksObtained) : "",
                          serverStatus: srv.status,
                          serverMarks:
                            srv.marksObtained !== null ? Number(srv.marksObtained) : null,
                          serverVersion: srv.version,
                        };
                      })
                      .filter((x): x is MarksConflictDiff => Boolean(x));
                    return {
                      ok: false,
                      conflicts,
                      errorMessage: t("conflictTitle"),
                    };
                  }
                  return { ok: false, errorMessage: mapAssessmentError(err, t) };
                }
              }}
            />
          ) : null}

          {/* Moderations list & review (visible to teachers & principal) */}
          {(canUnlockMarks || canManageMarks || isTeacher) &&
          Array.isArray(moderationsQuery.data) &&
          moderationsQuery.data.length > 0 ? (
            <section className="space-y-2 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4">
              <h2 className="text-sm font-semibold">{t("moderationsTitle")}</h2>
              {(
                moderationsQuery.data as unknown as Array<{
                  id: string;
                  status: "pending" | "approved" | "rejected" | string;
                  reason: string;
                  proposedStatus: string;
                  proposedMarks: number | string | null;
                }>
              ).map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border)] pt-2 text-sm"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "rounded px-2 py-0.5 text-xs font-medium",
                        m.status === "approved"
                          ? "bg-[var(--color-badge-success-bg)] text-[var(--color-badge-success-text)]"
                          : m.status === "rejected"
                            ? "bg-[var(--color-status-danger-bg)] text-[var(--color-status-danger-text)]"
                            : "bg-[var(--color-badge-warning-bg)] text-[var(--color-badge-warning-text)]",
                      )}
                    >
                      {m.status === "approved"
                        ? t("moderationStatusApproved")
                        : m.status === "rejected"
                          ? t("moderationStatusRejected")
                          : t("moderationStatusPending")}
                    </span>
                    <span className="font-medium">
                      {m.proposedStatus} {m.proposedMarks ?? ""}
                    </span>{" "}
                    <span className="text-[var(--color-text-muted)]">— {m.reason}</span>
                  </div>
                  {canUnlockMarks && m.status === "pending" ? (
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-11"
                        onClick={async () => {
                          setActionError(null);
                          try {
                            await assessmentControllerReviewModeration(m.id, {
                              decision: "approved",
                            });
                            await moderationsQuery.refetch();
                            setActionNotice("Moderation approved.");
                          } catch (err) {
                            setActionError(mapAssessmentError(err, t));
                          }
                        }}
                      >
                        {t("approveModeration")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-11"
                        onClick={async () => {
                          setActionError(null);
                          try {
                            await assessmentControllerReviewModeration(m.id, {
                              decision: "rejected",
                            });
                            await moderationsQuery.refetch();
                            setActionNotice("Moderation rejected.");
                          } catch (err) {
                            setActionError(mapAssessmentError(err, t));
                          }
                        }}
                      >
                        {t("rejectModeration")}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </section>
          ) : null}
        </div>
      ) : null}

      {/* TAB 3: PUBLISH & REPORT CARDS */}
      {activeTab === "publish" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4">
            <div className="min-w-[180px] flex-1">
              <Label htmlFor="publish-class-select">{t("selectClass")}</Label>
              <select
                id="publish-class-select"
                value={selectedClassId}
                onChange={(e) => {
                  setSelectedClassId(e.target.value);
                  setPublishBlockers(null);
                }}
                className="mt-1 min-h-11 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] px-3 text-sm"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <Button
              type="button"
              className="min-h-11"
              disabled={!selectedExamId || !selectedClassId}
              onClick={async () => {
                setActionError(null);
                setPublishBlockers(null);
                try {
                  await assessmentControllerPublishClass(selectedExamId, selectedClassId);
                  setActionNotice("Class results published.");
                } catch (err) {
                  if (err instanceof ApiProblemError && err.status === 409) {
                    setPublishBlockers(err.problem.detail ?? err.message);
                  } else {
                    setActionError(mapAssessmentError(err, t));
                  }
                }
              }}
            >
              {t("publishResults")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={!selectedExamId || !selectedClassId}
              onClick={async () => {
                setActionError(null);
                try {
                  const job = (await assessmentControllerGenerateReportCards(
                    selectedExamId,
                    selectedClassId,
                  )) as unknown as ReportCardJobItem;
                  setReportCardJob(job);
                } catch (err) {
                  setActionError(mapAssessmentError(err, t));
                }
              }}
            >
              <FileText className="mr-2 size-4" />
              {t("generateReportCards")}
            </Button>
          </div>

          {publishBlockers ? (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm"
            >
              <div className="flex items-center gap-2 font-semibold text-destructive">
                <ShieldAlert className="size-4 shrink-0" />
                <span>{t("publishBlockedTitle")}</span>
              </div>
              <p className="mt-1 text-[var(--color-text-muted)]">{publishBlockers}</p>
            </div>
          ) : null}

          {reportCardJob ? (
            <section
              aria-label="Report card job progress"
              className="space-y-3 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-medium">
                  Report Card Job:{" "}
                  <span className="rounded bg-muted px-2 py-0.5 text-xs">
                    {reportCardJob.status === "queued"
                      ? t("jobStatusQueued")
                      : reportCardJob.status === "processing"
                        ? t("jobStatusProcessing")
                        : reportCardJob.status === "completed"
                          ? t("jobStatusCompleted")
                          : t("jobStatusFailed")}
                  </span>
                </div>
                <span className="text-xs text-[var(--color-text-muted)] tabular-nums">
                  {reportCardJob.generatedCount} / {reportCardJob.totalCount}
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={reportCardJob.generatedCount}
                aria-valuemin={0}
                aria-valuemax={Math.max(reportCardJob.totalCount, 1)}
                className="h-2 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full bg-primary transition-all"
                  style={{
                    width: `${reportCardJob.totalCount > 0 ? Math.round((reportCardJob.generatedCount / reportCardJob.totalCount) * 100) : 0}%`,
                  }}
                />
              </div>
              {reportCardJob.status === "failed" ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-destructive">
                  <span>{reportCardJob.errorMessage ?? t("errorGeneric")}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11"
                    onClick={async () => {
                      setActionError(null);
                      try {
                        const retried = (await assessmentControllerRetryReportCardJob(
                          reportCardJob.id,
                        )) as unknown as ReportCardJobItem;
                        setReportCardJob(retried);
                      } catch (err) {
                        setActionError(mapAssessmentError(err, t));
                      }
                    }}
                  >
                    <RefreshCw className="mr-2 size-4" />
                    {t("retryJob")}
                  </Button>
                </div>
              ) : null}
            </section>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4">
            <Input
              className="min-h-11 max-w-sm"
              placeholder={t("unpublishReason")}
              value={unpublishReason}
              onChange={(e) => setUnpublishReason(e.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={unpublishReason.trim().length < 3 || !selectedExamId || !selectedClassId}
              onClick={async () => {
                setActionError(null);
                try {
                  await assessmentControllerUnpublishClass(selectedExamId, selectedClassId, {
                    reason: unpublishReason.trim(),
                  });
                  setUnpublishReason("");
                  setActionNotice("Class results unpublished.");
                } catch (err) {
                  setActionError(mapAssessmentError(err, t));
                }
              }}
            >
              {t("unpublishResults")}
            </Button>
          </div>
        </div>
      ) : null}

      {/* TAB 4: RESULTS & DISPUTES */}
      {activeTab === "results" ? (
        <div className="space-y-4">
          {!isFamilyOnly ? (
            <div className="flex flex-wrap items-end gap-3 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-3">
              <div className="min-w-[180px] flex-1">
                <Label htmlFor="results-class-select">{t("selectClass")}</Label>
                <select
                  id="results-class-select"
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] px-3 text-sm"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => void loadResults()}
              >
                <RefreshCw className="mr-2 size-4" />
                Refresh
              </Button>
            </div>
          ) : null}

          {examResultsError ? (
            <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 text-sm">
              <div className="font-semibold">
                {examResultsError.code === "RESULTS_NOT_PUBLISHED"
                  ? t("notPublishedTitle")
                  : t("errorGeneric")}
              </div>
              <p className="mt-1 text-[var(--color-text-muted)]">{examResultsError.message}</p>
            </div>
          ) : examResultsData?.releaseStatus === "revision_required" ? (
            <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-4 text-sm">
              <div className="font-semibold">{t("revisionRequiredTitle")}</div>
              <p className="mt-1 text-[var(--color-text-muted)]">{t("revisionRequiredBody")}</p>
            </div>
          ) : examResultsData ? (
            <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)]">
              <div className="divide-y divide-[var(--color-border)] sm:hidden">
                {examResultsData.results
                  .filter(
                    (r) => !isFamilyOnly || !selectedChildId || r.studentId === selectedChildId,
                  )
                  .map((r) => {
                    const stu = students.find((s) => s.id === r.studentId);
                    return (
                      <div key={r.studentId} className="space-y-2 p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">
                            {stu ? `${stu.firstName} ${stu.lastName}` : r.studentId}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="min-h-11 shrink-0"
                            onClick={() => void handleDownloadReportCard(r.studentId)}
                          >
                            <Download className="mr-1.5 size-4" />
                            PDF
                          </Button>
                        </div>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-[var(--color-text-muted)] tabular-nums">
                          <span>
                            Total: {r.totalObtained} / {r.totalMax}
                          </span>
                          <span>%: {r.percentage !== null ? `${r.percentage}%` : "EXEMPT"}</span>
                          <span>Grade: {r.grade ?? "-"}</span>
                          <span>Rank: {r.classRank ?? "-"}</span>
                        </div>
                      </div>
                    );
                  })}
              </div>
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] text-left text-xs uppercase text-[var(--color-text-muted)]">
                      <th className="px-3 py-2">Student</th>
                      <th className="px-3 py-2 text-right">Total</th>
                      <th className="px-3 py-2 text-right">%</th>
                      <th className="px-3 py-2">Grade</th>
                      <th className="px-3 py-2 text-right">Rank</th>
                      <th className="px-3 py-2 text-right">PDF</th>
                    </tr>
                  </thead>
                  <tbody>
                    {examResultsData.results
                      .filter(
                        (r) => !isFamilyOnly || !selectedChildId || r.studentId === selectedChildId,
                      )
                      .map((r) => {
                        const stu = students.find((s) => s.id === r.studentId);
                        return (
                          <tr
                            key={r.studentId}
                            className="border-b border-[var(--color-border)] last:border-b-0"
                          >
                            <td className="px-3 py-2 font-medium">
                              {stu ? `${stu.firstName} ${stu.lastName}` : r.studentId}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {r.totalObtained} / {r.totalMax}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {r.percentage !== null ? `${r.percentage}%` : "EXEMPT"}
                            </td>
                            <td className="px-3 py-2">{r.grade ?? "-"}</td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {r.classRank ?? "-"}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="min-h-11"
                                onClick={() => void handleDownloadReportCard(r.studentId)}
                              >
                                <Download className="mr-1.5 size-4" />
                                PDF
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* Term Weighted Results */}
          {termResultsData ? (
            <section className="space-y-2 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 text-sm">
              <h2 className="font-semibold">Term Results</h2>
              {termResultsData.termStatus === "incomplete" ? (
                <div className="text-[var(--color-text-muted)]">
                  <div className="font-medium text-foreground">{t("termIncompleteTitle")}</div>
                  <p>
                    {t("termIncompleteBody")} ({termResultsData.publishedExamCount} /{" "}
                    {termResultsData.totalExamCount})
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  {termResultsData.results
                    .filter(
                      (r) => !isFamilyOnly || !selectedChildId || r.studentId === selectedChildId,
                    )
                    .map((r) => {
                      const stu = students.find((s) => s.id === r.studentId);
                      return (
                        <div
                          key={r.studentId}
                          className="flex justify-between gap-2 border-t py-1.5"
                        >
                          <span className="font-medium">
                            {stu ? `${stu.firstName} ${stu.lastName}` : r.studentId}
                          </span>
                          <span className="text-right tabular-nums">
                            {r.weightedPercentage ?? "-"}% ({r.grade ?? "-"}) · Rank #
                            {r.rank ?? "-"}
                          </span>
                        </div>
                      );
                    })}
                </div>
              )}
            </section>
          ) : null}

          {/* Family dispute submission */}
          {isFamilyOnly && examResultsData?.releaseStatus === "published" ? (
            <section className="space-y-2 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4">
              <h2 className="text-sm font-semibold">{t("raiseDispute")}</h2>
              <div className="flex flex-wrap gap-2">
                <Input
                  className="min-h-11 max-w-xs"
                  placeholder="Exam mark ID"
                  value={disputeMarkId}
                  onChange={(e) => setDisputeMarkId(e.target.value)}
                />
                <Input
                  className="min-h-11 max-w-sm"
                  placeholder={t("disputeReason")}
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                />
                <Button
                  type="button"
                  className="min-h-11"
                  disabled={!disputeMarkId.trim() || disputeReason.trim().length < 3}
                  onClick={async () => {
                    setActionError(null);
                    try {
                      await assessmentControllerRaiseDispute({
                        examMarkId: disputeMarkId.trim(),
                        reason: disputeReason.trim(),
                      });
                      setDisputeMarkId("");
                      setDisputeReason("");
                      await disputesQuery.refetch();
                      setActionNotice("Dispute submitted.");
                    } catch (err) {
                      setActionError(mapAssessmentError(err, t));
                    }
                  }}
                >
                  {t("raiseDispute")}
                </Button>
              </div>
            </section>
          ) : null}

          {Array.isArray(disputesQuery.data) && disputesQuery.data.length > 0 ? (
            <section className="space-y-2 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 text-sm">
              <h2 className="font-semibold">Disputes ({disputesQuery.data.length})</h2>
              {(
                disputesQuery.data as unknown as Array<{
                  id: string;
                  status: string;
                  reason: string;
                  resolutionNote?: string | null;
                }>
              ).map((d) => (
                <div
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border)] pt-2"
                >
                  <div className="space-y-0.5">
                    <div>
                      <strong className="uppercase">{d.status}</strong>: {d.reason}
                    </div>
                    {d.resolutionNote ? (
                      <div className="text-xs text-[var(--color-text-muted)]">
                        {t("disputeNoteLabel")}: {d.resolutionNote}
                      </div>
                    ) : null}
                  </div>
                  {!isFamilyOnly && d.status === "open" && canManageMarks ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => {
                        setDisputeTarget({ id: d.id, reason: d.reason });
                        setDisputeAction("propose_moderation");
                        setDisputeProposedStatus("present");
                        setDisputeProposedMarks("");
                        setDisputeResolutionNote("");
                      }}
                    >
                      {t("resolveDispute")}
                    </Button>
                  ) : null}
                </div>
              ))}
            </section>
          ) : null}
        </div>
      ) : null}

      {/* Create / Edit Grading Scheme Dialog */}
      <Dialog open={schemeDialogOpen} onOpenChange={setSchemeDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingSchemeId ? t("editScheme") : t("createScheme")}</DialogTitle>
            <DialogDescription>{t("schemesHeading")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="scheme-name-input">{t("schemeNameLabel")}</Label>
              <Input
                id="scheme-name-input"
                className="mt-1 min-h-11"
                value={schemeName}
                onChange={(e) => setSchemeName(e.target.value)}
                placeholder="Custom 5-Point"
              />
            </div>
            <div>
              <Label htmlFor="scheme-pass-input">{t("passPercentageLabel")}</Label>
              <Input
                id="scheme-pass-input"
                type="number"
                min={0}
                max={100}
                className="mt-1 min-h-11"
                value={schemePassPct}
                onChange={(e) => setSchemePassPct(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="scheme-bands-input">{t("bandsLabel")}</Label>
              <textarea
                id="scheme-bands-input"
                rows={4}
                className="mt-1 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] p-2 text-sm text-[var(--color-text)]"
                value={schemeBandsText}
                onChange={(e) => setSchemeBandsText(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setSchemeDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={!schemeName.trim()}
              onClick={async () => {
                setActionError(null);
                try {
                  const bands = parseBandsText(schemeBandsText);
                  if (editingSchemeId) {
                    await assessmentControllerUpdateScheme(editingSchemeId, {
                      name: schemeName.trim(),
                      passPercentage: Number(schemePassPct),
                      bands,
                    });
                    setActionNotice("Grading scheme updated.");
                  } else {
                    await assessmentControllerCreateScheme({
                      name: schemeName.trim(),
                      templateSource: "custom",
                      passPercentage: Number(schemePassPct),
                      bands,
                    });
                    setActionNotice("Grading scheme created.");
                  }
                  setSchemeDialogOpen(false);
                  await queryClient.invalidateQueries({
                    queryKey: getAssessmentControllerListSchemesQueryKey(),
                  });
                } catch (err) {
                  setActionError(mapAssessmentError(err, t));
                }
              }}
            >
              {t("saveScheme")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Exam Subject Confirm Dialog */}
      <Dialog
        open={Boolean(deleteSubjectTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteSubjectTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("deleteSubject")}</DialogTitle>
            <DialogDescription>
              {t("deleteSubjectConfirm")} {deleteSubjectTarget?.label}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setDeleteSubjectTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              onClick={async () => {
                if (!examDetail || !deleteSubjectTarget) return;
                setActionError(null);
                try {
                  await assessmentControllerDeleteExamSubject(
                    examDetail.id,
                    deleteSubjectTarget.id,
                  );
                  setDeleteSubjectTarget(null);
                  await refreshExamDetail();
                  setActionNotice("Exam subject removed.");
                } catch (err) {
                  setDeleteSubjectTarget(null);
                  setActionError(mapAssessmentError(err, t));
                }
              }}
            >
              {t("deleteSubject")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Request Moderation on Locked Mark Dialog */}
      <Dialog
        open={Boolean(moderationTargetRow)}
        onOpenChange={(open) => {
          if (!open) setModerationTargetRow(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("requestModeration")}</DialogTitle>
            <DialogDescription>{moderationTargetRow?.studentName}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="mod-status-select">{t("proposedStatusLabel")}</Label>
              <select
                id="mod-status-select"
                value={modProposedStatus}
                onChange={(e) => setModProposedStatus(e.target.value as AssessmentMarkStatus)}
                className="mt-1 min-h-11 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
              >
                <option value="present">{t("statusPresent")}</option>
                <option value="absent">{t("statusAbsent")}</option>
                <option value="exempt">{t("statusExempt")}</option>
              </select>
            </div>
            {modProposedStatus === "present" ? (
              <div>
                <Label htmlFor="mod-marks-input">{t("proposedMarksLabel")}</Label>
                <Input
                  id="mod-marks-input"
                  type="number"
                  min={0}
                  max={Number(activeExamSubject?.maxMarks ?? 100)}
                  className="mt-1 min-h-11"
                  value={modProposedMarks}
                  onChange={(e) => setModProposedMarks(e.target.value)}
                />
              </div>
            ) : null}
            <div>
              <Label htmlFor="mod-reason-input">{t("moderationReasonLabel")}</Label>
              <Input
                id="mod-reason-input"
                className="mt-1 min-h-11"
                value={modReason}
                onChange={(e) => setModReason(e.target.value)}
                placeholder="Recount verified on answer sheet"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setModerationTargetRow(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={modReason.trim().length < 3 || !moderationTargetRow?.markId}
              onClick={async () => {
                if (!moderationTargetRow?.markId) return;
                setActionError(null);
                try {
                  await assessmentControllerCreateModeration({
                    examMarkId: moderationTargetRow.markId,
                    proposedStatus: modProposedStatus,
                    proposedMarks:
                      modProposedStatus === "present" && modProposedMarks !== ""
                        ? Number(modProposedMarks)
                        : null,
                    reason: modReason.trim(),
                  });
                  setModerationTargetRow(null);
                  await moderationsQuery.refetch();
                  setActionNotice("Moderation request submitted.");
                } catch (err) {
                  setActionError(mapAssessmentError(err, t));
                }
              }}
            >
              {t("submitModeration")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Staff Resolve Dispute Dialog */}
      <Dialog
        open={Boolean(disputeTarget)}
        onOpenChange={(open) => {
          if (!open) setDisputeTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("resolveDispute")}</DialogTitle>
            <DialogDescription>{disputeTarget?.reason}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="dispute-action-select">{t("disputeActionLabel")}</Label>
              <select
                id="dispute-action-select"
                value={disputeAction}
                onChange={(e) =>
                  setDisputeAction(e.target.value as "propose_moderation" | "reject")
                }
                className="mt-1 min-h-11 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
              >
                <option value="propose_moderation">{t("disputeAcceptPropose")}</option>
                <option value="reject">{t("disputeReject")}</option>
              </select>
            </div>
            {disputeAction === "propose_moderation" ? (
              <>
                <div>
                  <Label htmlFor="dispute-status-select">{t("proposedStatusLabel")}</Label>
                  <select
                    id="dispute-status-select"
                    value={disputeProposedStatus}
                    onChange={(e) =>
                      setDisputeProposedStatus(e.target.value as AssessmentMarkStatus)
                    }
                    className="mt-1 min-h-11 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
                  >
                    <option value="present">{t("statusPresent")}</option>
                    <option value="absent">{t("statusAbsent")}</option>
                    <option value="exempt">{t("statusExempt")}</option>
                  </select>
                </div>
                {disputeProposedStatus === "present" ? (
                  <div>
                    <Label htmlFor="dispute-marks-input">{t("proposedMarksLabel")}</Label>
                    <Input
                      id="dispute-marks-input"
                      type="number"
                      min={0}
                      max={10000}
                      className="mt-1 min-h-11"
                      value={disputeProposedMarks}
                      onChange={(e) => setDisputeProposedMarks(e.target.value)}
                    />
                  </div>
                ) : null}
              </>
            ) : null}
            <div>
              <Label htmlFor="dispute-note-input">{t("disputeNoteLabel")}</Label>
              <Input
                id="dispute-note-input"
                className="mt-1 min-h-11"
                value={disputeResolutionNote}
                onChange={(e) => setDisputeResolutionNote(e.target.value)}
                placeholder="Enter resolution note (min 3 characters)"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setDisputeTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={disputeResolutionNote.trim().length < 3}
              onClick={async () => {
                if (!disputeTarget) return;
                setActionError(null);
                try {
                  await assessmentControllerResolveDispute(disputeTarget.id, {
                    action: disputeAction,
                    resolutionNote: disputeResolutionNote.trim(),
                    ...(disputeAction === "propose_moderation"
                      ? {
                          proposedStatus: disputeProposedStatus,
                          proposedMarks:
                            disputeProposedStatus === "present" && disputeProposedMarks !== ""
                              ? Number(disputeProposedMarks)
                              : null,
                        }
                      : {}),
                  });
                  setDisputeTarget(null);
                  await Promise.all([disputesQuery.refetch(), moderationsQuery.refetch()]);
                  setActionNotice("Dispute resolved.");
                } catch (err) {
                  setActionError(mapAssessmentError(err, t));
                }
              }}
            >
              {t("submitResolution")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Keep unused customFetchInstance import tree-shakeable if needed
void customFetchInstance;
