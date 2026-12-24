"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Upload,
} from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { useAppWorkspace } from "@/components/app/app-session-gate";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useAcademicYear } from "@/lib/academic/academic-year-context";
import {
  importsControllerGetErrorReportUrl,
  importsControllerGetTemplate,
  useImportsControllerCommitJob,
  useImportsControllerCreateJob,
  useImportsControllerCreateUploadUrl,
  useImportsControllerGetJob,
  useImportsControllerListJobs,
} from "@/lib/api/generated/endpoints/bulk-import/bulk-import";
import type { ImportJobResponseDto } from "@/lib/api/generated/model";

export type ImportEntityChoice = "students" | "staff" | "subjects";
export type WizardStep = "upload" | "mapping" | "preview" | "progress" | "done";

const TEMPLATE_FIELDS: Record<ImportEntityChoice, string[]> = {
  students: [
    "admission_number",
    "first_name",
    "last_name",
    "date_of_birth",
    "gender",
    "class_name",
    "section_name",
    "roll_number",
    "status",
    "guardian_name",
    "guardian_phone",
    "guardian_relationship",
    "guardian_email",
    "guardian_address",
    "guardian2_name",
    "guardian2_phone",
    "guardian2_relationship",
    "guardian2_email",
  ],
  staff: [
    "first_name",
    "last_name",
    "designation",
    "department",
    "employee_code",
    "employment_type",
    "joining_date",
    "qualifications",
  ],
  subjects: ["code", "name", "is_elective"],
};

async function sha256Hex(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function parseCsvHeadersFromFirstLine(text: string): string[] {
  const clean = text.replace(/^\uFEFF/, "");
  const lines = clean.split(/\r?\n/).filter((l) => l.trim() !== "" && !l.trim().startsWith("#"));
  const first = lines[0];
  if (!first) return [];
  return first
    .split(",")
    .map((h) => h.trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function stepFromJobStatus(status: string): WizardStep {
  if (status === "dry_run_ready") return "preview";
  if (status === "pending_dry_run" || status === "validating" || status === "committing") {
    return "progress";
  }
  return "done";
}

export function ImportWizardView({
  initialStep,
  initialJob,
}: {
  initialStep?: WizardStep;
  initialJob?: ImportJobResponseDto;
} = {}) {
  const t = useTranslations("app.people.import");
  const { effectivePermissions: permissions } = useAppWorkspace();
  const { years, selectedYearId } = useAcademicYear();
  const queryClient = useQueryClient();

  const permittedEntities = React.useMemo<ImportEntityChoice[]>(() => {
    const out: ImportEntityChoice[] = [];
    if (permissions.includes("people.student.write")) out.push("students");
    if (permissions.includes("people.staff.write")) out.push("staff");
    if (permissions.includes("academic.class.write")) out.push("subjects");
    return out;
  }, [permissions]);

  const [step, setStep] = React.useState<WizardStep>(initialStep ?? "upload");
  const [entityType, setEntityType] = React.useState<ImportEntityChoice>(
    permittedEntities[0] ?? "students",
  );
  const [academicYearId, setAcademicYearId] = React.useState<string>(selectedYearId ?? "");
  const [dateFormat, setDateFormat] = React.useState<"DD/MM/YYYY" | "YYYY-MM-DD" | "AUTO">(
    "DD/MM/YYYY",
  );
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [detectedColumns, setDetectedColumns] = React.useState<string[]>([]);
  const [columnMapping, setColumnMapping] = React.useState<Record<string, string>>({});
  const [confirmWithErrors, setConfirmWithErrors] = React.useState(false);
  const [activeJobId, setActiveJobId] = React.useState<string | null>(initialJob?.id ?? null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isDownloadingReport, setIsDownloadingReport] = React.useState(false);

  React.useEffect(() => {
    if (!academicYearId && selectedYearId) {
      setAcademicYearId(selectedYearId);
    }
  }, [academicYearId, selectedYearId]);

  React.useEffect(() => {
    if (permittedEntities.length > 0 && !permittedEntities.includes(entityType)) {
      setEntityType(permittedEntities[0]!);
    }
  }, [entityType, permittedEntities]);

  const listJobsQuery = useImportsControllerListJobs({
    query: { enabled: permittedEntities.length > 0 },
  });

  const activeJobQuery = useImportsControllerGetJob(activeJobId ?? "", {
    query: {
      enabled: Boolean(activeJobId) && !initialJob,
      refetchInterval: (q) => {
        const st = q.state.data?.status;
        return st === "pending_dry_run" || st === "validating" || st === "committing"
          ? 1500
          : false;
      },
    },
  });

  const job =
    initialJob ??
    activeJobQuery.data ??
    listJobsQuery.data?.items.find((j) => j.id === activeJobId) ??
    null;

  React.useEffect(() => {
    if (!job || initialStep) return;
    if (job.status === "dry_run_ready") setStep("preview");
    else if (
      job.status === "pending_dry_run" ||
      job.status === "validating" ||
      job.status === "committing"
    ) {
      setStep("progress");
    } else if (
      job.status === "completed" ||
      job.status === "completed_with_errors" ||
      job.status === "failed" ||
      job.status === "dry_run_failed"
    ) {
      setStep("done");
    }
  }, [job, initialStep]);

  const createUploadUrl = useImportsControllerCreateUploadUrl();
  const createJob = useImportsControllerCreateJob();
  const commitJob = useImportsControllerCommitJob();

  const handleTemplateDownload = async (format: "csv" | "xlsx") => {
    setActionError(null);
    try {
      const data: unknown = await importsControllerGetTemplate(entityType, { format });
      const blob =
        data instanceof Blob
          ? data
          : new Blob([typeof data === "string" ? data : JSON.stringify(data)], {
              type:
                format === "csv"
                  ? "text/csv;charset=utf-8"
                  : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            });
      triggerBlobDownload(blob, `${entityType}-import-template.${format}`);
    } catch {
      setActionError(t("uploadError"));
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setActionError(null);
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    if (!file) {
      setDetectedColumns([]);
      setColumnMapping({});
      return;
    }
    if (file.name.toLowerCase().endsWith(".csv")) {
      const slice = await file.slice(0, 8192).text();
      const cols = parseCsvHeadersFromFirstLine(slice);
      setDetectedColumns(cols);
    } else {
      setDetectedColumns(TEMPLATE_FIELDS[entityType]);
    }
    setColumnMapping({});
  };

  const handleValidateUpload = async () => {
    if (!selectedFile) return;
    setActionError(null);
    setIsSubmitting(true);
    try {
      const isXlsx = selectedFile.name.toLowerCase().endsWith(".xlsx");
      const format = isXlsx ? "xlsx" : "csv";
      const contentType = isXlsx
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : "text/csv";
      const fileHash = await sha256Hex(selectedFile);

      const uploadMeta = await createUploadUrl.mutateAsync({
        data: {
          entityType,
          format,
          fileName: selectedFile.name,
          contentType,
          fileSizeBytes: selectedFile.size,
        },
      });

      const formData = new FormData();
      for (const [k, v] of Object.entries(uploadMeta.fields)) {
        formData.append(k, v);
      }
      formData.append("file", selectedFile);

      const uploadRes = await fetch(uploadMeta.url, {
        method: "POST",
        body: formData,
      });
      if (!uploadRes.ok) {
        throw new Error("Upload failed");
      }

      const cleanedMapping: Record<string, string> = {};
      for (const [src, target] of Object.entries(columnMapping)) {
        if (target && target !== src) cleanedMapping[src] = target;
      }

      const created = await createJob.mutateAsync({
        data: {
          entityType,
          format,
          dateFormat,
          academicYearId: entityType === "students" ? academicYearId || undefined : undefined,
          objectKey: uploadMeta.objectKey,
          fileHash,
          fileSizeBytes: selectedFile.size,
          columnMapping: Object.keys(cleanedMapping).length > 0 ? cleanedMapping : undefined,
        },
      });

      setActiveJobId(created.id);
      setConfirmWithErrors(false);
      setStep("progress");
      void queryClient.invalidateQueries({ queryKey: ["/api/v1/imports/jobs"] });
    } catch {
      setActionError(t("uploadError"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCommit = async () => {
    if (!job) return;
    setActionError(null);
    setIsSubmitting(true);
    try {
      await commitJob.mutateAsync({
        id: job.id,
        data: { confirmWithErrors },
      });
      setStep("progress");
      void activeJobQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ["/api/v1/imports/jobs"] });
    } catch {
      setActionError(t("uploadError"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDownloadErrorReport = async () => {
    if (!job) return;
    setActionError(null);
    setIsDownloadingReport(true);
    try {
      const res = await importsControllerGetErrorReportUrl(job.id);
      const a = document.createElement("a");
      a.href = res.signedUrl;
      a.rel = "noopener noreferrer";
      a.download = `import-errors-${job.entityType}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      setActionError(t("reportError"));
    } finally {
      setIsDownloadingReport(false);
    }
  };

  const handleReset = () => {
    setSelectedFile(null);
    setDetectedColumns([]);
    setColumnMapping({});
    setConfirmWithErrors(false);
    setActiveJobId(null);
    setActionError(null);
    setStep("upload");
  };

  if (permittedEntities.length === 0) {
    return (
      <div className="space-y-4">
        <section className="rounded-xl border border-border bg-card p-6 text-card-foreground">
          <h1 className="text-lg font-semibold">{t("noAccessTitle")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("noAccessBody")}</p>
        </section>
      </div>
    );
  }

  const stepLabels: Array<{ id: WizardStep; label: string }> = [
    { id: "upload", label: t("stepUpload") },
    { id: "mapping", label: t("stepMapping") },
    { id: "preview", label: t("stepPreview") },
    { id: "progress", label: t("stepProgress") },
    { id: "done", label: t("stepDone") },
  ];

  const isFailed = job?.status === "failed" || job?.status === "dry_run_failed";
  const progressPct =
    job && job.totalRows > 0
      ? Math.min(100, Math.round((job.processedRows / job.totalRows) * 100))
      : 0;

  const formatJobStatus = (status: string): string => {
    switch (status) {
      case "pending_dry_run":
        return t("statusPendingDryRun");
      case "validating":
        return t("statusValidating");
      case "dry_run_ready":
        return t("statusDryRunReady");
      case "dry_run_failed":
        return t("statusDryRunFailed");
      case "committing":
        return t("statusCommitting");
      case "completed":
        return t("statusCompleted");
      case "completed_with_errors":
        return t("statusCompletedWithErrors");
      case "failed":
        return t("statusFailed");
      default:
        return t("statusFailed");
    }
  };

  const formatRowStatus = (status: unknown): string => {
    if (status === "duplicate_skip") return t("rowStatusDuplicateSkip");
    return t("rowStatusReady");
  };

  const formatErrorMessage = (err: { code: string; message: string }): string => {
    if (err.code === "INVALID_DATE") {
      if (job?.dateFormat === "YYYY-MM-DD") return t("expectedDateHintYmd");
      if (job?.dateFormat === "AUTO") return t("expectedDateHintAuto");
      return t("expectedDateHintDmy");
    }
    return err.message;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      <nav aria-label="Import steps" className="flex flex-wrap gap-2">
        {stepLabels.map((s) => (
          <span
            key={s.id}
            className={`inline-flex min-h-8 items-center rounded-full px-3 text-xs font-medium ${
              step === s.id
                ? "bg-primary text-primary-foreground"
                : "bg-secondary text-secondary-foreground"
            }`}
          >
            {s.label}
          </span>
        ))}
      </nav>

      {actionError ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {step === "upload" ? (
        <section className="rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-6">
          <div className="mb-4">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <FileSpreadsheet className="h-5 w-5" />
              {t("stepUpload")}
            </h2>
          </div>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="import-entity">{t("entityLabel")}</Label>
                <select
                  id="import-entity"
                  value={entityType}
                  onChange={(e) => setEntityType(e.target.value as ImportEntityChoice)}
                  className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                >
                  {permittedEntities.includes("students") ? (
                    <option value="students">{t("entityStudents")}</option>
                  ) : null}
                  {permittedEntities.includes("staff") ? (
                    <option value="staff">{t("entityStaff")}</option>
                  ) : null}
                  {permittedEntities.includes("subjects") ? (
                    <option value="subjects">{t("entitySubjects")}</option>
                  ) : null}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="import-date-format">{t("dateFormatLabel")}</Label>
                <select
                  id="import-date-format"
                  value={dateFormat}
                  onChange={(e) =>
                    setDateFormat(e.target.value as "DD/MM/YYYY" | "YYYY-MM-DD" | "AUTO")
                  }
                  className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                >
                  <option value="DD/MM/YYYY">{t("dateFormatDmy")}</option>
                  <option value="YYYY-MM-DD">{t("dateFormatYmd")}</option>
                  <option value="AUTO">{t("dateFormatAuto")}</option>
                </select>
              </div>
            </div>

            {entityType === "students" ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="import-academic-year">{t("academicYearLabel")}</Label>
                <select
                  id="import-academic-year"
                  value={academicYearId}
                  onChange={(e) => setAcademicYearId(e.target.value)}
                  className="block h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground sm:max-w-xs"
                >
                  {years.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => void handleTemplateDownload("csv")}
              >
                <Download className="mr-2 h-4 w-4" />
                {t("downloadCsvTemplate")}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => void handleTemplateDownload("xlsx")}
              >
                <Download className="mr-2 h-4 w-4" />
                {t("downloadXlsxTemplate")}
              </Button>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="import-file-input">{t("selectFileLabel")}</Label>
              <input
                id="import-file-input"
                type="file"
                accept=".csv,.xlsx"
                onChange={(e) => void handleFileChange(e)}
                className="block w-full rounded-md border border-input bg-background p-2 text-sm text-foreground"
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="button"
                className="min-h-11"
                disabled={!selectedFile || (entityType === "students" && !academicYearId)}
                onClick={() => setStep("mapping")}
              >
                <Upload className="mr-2 h-4 w-4" />
                {t("continueToMapping")}
              </Button>
            </div>
          </div>
        </section>
      ) : null}

      {step === "mapping" ? (
        <section className="rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-6">
          <div className="mb-4">
            <h2 className="text-lg font-semibold">{t("mappingTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t("mappingHelp")}</p>
          </div>
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-2 pr-4 font-medium">{t("sourceColumn")}</th>
                    <th className="py-2 font-medium">{t("targetField")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(detectedColumns.length > 0 ? detectedColumns : TEMPLATE_FIELDS[entityType]).map(
                    (col) => (
                      <tr key={col} className="border-b border-border/60">
                        <td className="py-2 pr-4 font-mono text-xs">{col}</td>
                        <td className="py-2">
                          <select
                            aria-label={col}
                            value={columnMapping[col] ?? ""}
                            onChange={(e) =>
                              setColumnMapping((prev) => ({
                                ...prev,
                                [col]: e.target.value,
                              }))
                            }
                            className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground sm:max-w-xs"
                          >
                            <option value="">{t("keepDefault")}</option>
                            {TEMPLATE_FIELDS[entityType].map((field) => (
                              <option key={field} value={field}>
                                {field}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setStep("upload")}
              >
                {t("backToUpload")}
              </Button>
              <Button
                type="button"
                className="min-h-11"
                disabled={isSubmitting || !selectedFile}
                onClick={() => void handleValidateUpload()}
              >
                {isSubmitting ? t("uploading") : t("runDryRun")}
              </Button>
            </div>
          </div>
        </section>
      ) : null}

      {step === "preview" && job ? (
        <section className="rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-6">
          <div className="mb-4">
            <h2 className="text-lg font-semibold">{t("previewTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t("previewNote")}</p>
          </div>
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-md border border-border p-3">
                <div className="text-xs text-muted-foreground">{t("totalRows")}</div>
                <div className="text-xl font-semibold">{job.totalRows}</div>
              </div>
              <div className="rounded-md border border-border p-3">
                <div className="text-xs text-muted-foreground">{t("validRows")}</div>
                <div className="text-xl font-semibold">{job.validRows}</div>
              </div>
              <div className="rounded-md border border-border p-3">
                <div className="text-xs text-muted-foreground">{t("skippedRows")}</div>
                <div className="text-xl font-semibold">{job.skippedCount}</div>
              </div>
              <div className="rounded-md border border-border p-3">
                <div className="text-xs text-muted-foreground">{t("errorRows")}</div>
                <div className="text-xl font-semibold text-destructive">{job.errorCount}</div>
              </div>
            </div>

            {job.matchedGuardians.length > 0 ? (
              <div className="rounded-md border border-border bg-muted/40 p-3 space-y-2">
                <div className="text-sm font-medium">{t("matchedGuardiansTitle")}</div>
                <p className="text-xs text-muted-foreground">{t("matchedGuardiansHelp")}</p>
                <ul className="space-y-1 text-xs">
                  {job.matchedGuardians.map((g) => (
                    <li key={`${g.phoneLast4}-${g.rowNumbers.join("-")}`}>
                      {g.maskedName} (•••{g.phoneLast4}) — rows {g.rowNumbers.join(", ")}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {job.previewRows.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">{t("rowColumn")}</th>
                      <th className="py-2 pr-3 font-medium">{t("nameColumn")}</th>
                      <th className="py-2 pr-3 font-medium">{t("detailsColumn")}</th>
                      <th className="py-2 font-medium">{t("statusColumn")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {job.previewRows.slice(0, 20).map((row) => (
                      <tr
                        key={String(row.rowNumber ?? row.name ?? row.code ?? "row")}
                        className="border-b border-border/60"
                      >
                        <td className="py-2 pr-3">{String(row.rowNumber ?? "-")}</td>
                        <td className="py-2 pr-3">{String(row.name ?? row.code ?? "-")}</td>
                        <td className="py-2 pr-3">
                          {String(row.section ?? row.designation ?? "")}
                        </td>
                        <td className="py-2">
                          <span className="inline-flex items-center rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">
                            {formatRowStatus(row.status)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            {job.errorSummary.length > 0 ? (
              <div className="overflow-x-auto rounded-md border border-destructive/40 p-3">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">{t("rowColumn")}</th>
                      <th className="py-2 pr-3 font-medium">{t("fieldColumn")}</th>
                      <th className="py-2 font-medium">{t("messageColumn")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {job.errorSummary.map((err) => (
                      <tr
                        key={`${err.rowNumber}-${err.field}-${err.code}`}
                        className="border-b border-border/50"
                      >
                        <td className="py-2 pr-3">{err.rowNumber}</td>
                        <td className="py-2 pr-3 font-mono text-xs">{err.field}</td>
                        <td className="py-2 text-destructive">{formatErrorMessage(err)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            {job.errorCount > 0 ? (
              <div className="flex items-start gap-2.5">
                <Checkbox
                  id="confirm-with-errors"
                  checked={confirmWithErrors}
                  onCheckedChange={(v) => setConfirmWithErrors(Boolean(v))}
                />
                <Label htmlFor="confirm-with-errors" className="text-sm leading-snug">
                  {t("confirmWithErrorsLabel")}
                </Label>
              </div>
            ) : null}

            <div className="flex flex-wrap justify-between gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={handleReset}>
                {t("retryOrRestart")}
              </Button>
              <Button
                type="button"
                className="min-h-11"
                disabled={
                  isSubmitting || job.validRows === 0 || (job.errorCount > 0 && !confirmWithErrors)
                }
                onClick={() => void handleCommit()}
              >
                {isSubmitting ? t("committing") : t("confirmCommitButton")}
              </Button>
            </div>
          </div>
        </section>
      ) : null}

      {step === "progress" && job ? (
        <section className="rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-6">
          <div className="mb-4">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <RefreshCw className="h-5 w-5 animate-spin" />
              {t("progressTitle")}
            </h2>
            <p className="text-sm text-muted-foreground">{t("progressHelp")}</p>
          </div>
          <div className="space-y-3">
            <div
              role="progressbar"
              aria-label={t("progressTitle")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPct}
              className="h-3 w-full overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="text-sm text-muted-foreground">
              {t("processedOf", { processed: job.processedRows, total: job.totalRows })}
            </p>
          </div>
        </section>
      ) : null}

      {step === "done" && job ? (
        <section className="rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-6">
          <div className="mb-4">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              {isFailed ? (
                <AlertCircle className="h-5 w-5 text-destructive" />
              ) : (
                <CheckCircle2 className="h-5 w-5 text-primary" />
              )}
              {isFailed ? t("failedTitle") : t("doneTitle")}
            </h2>
            {isFailed && job.errorMessage ? (
              <p className="mt-1 text-sm text-destructive">{job.errorMessage}</p>
            ) : null}
          </div>
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-md border border-border p-3">
                <div className="text-xs text-muted-foreground">{t("createdCount")}</div>
                <div className="text-xl font-semibold">{job.createdCount}</div>
              </div>
              <div className="rounded-md border border-border p-3">
                <div className="text-xs text-muted-foreground">{t("skippedCount")}</div>
                <div className="text-xl font-semibold">{job.skippedCount}</div>
              </div>
              <div className="rounded-md border border-border p-3">
                <div className="text-xs text-muted-foreground">{t("failedCount")}</div>
                <div className="text-xl font-semibold text-destructive">{job.errorCount}</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {job.hasErrorReport ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={isDownloadingReport}
                  onClick={() => void handleDownloadErrorReport()}
                >
                  <Download className="mr-2 h-4 w-4" />
                  {isDownloadingReport ? t("downloadingReport") : t("downloadErrorReport")}
                </Button>
              ) : null}
              <Button type="button" className="min-h-11" onClick={handleReset}>
                {isFailed ? t("retryOrRestart") : t("startAnother")}
              </Button>
            </div>
          </div>
        </section>
      ) : null}

      <section className="rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-6">
        <div className="mb-3">
          <h2 className="text-base font-semibold">{t("recentJobsTitle")}</h2>
        </div>
        <div>
          {listJobsQuery.data && listJobsQuery.data.items.length > 0 ? (
            <ul className="divide-y divide-border">
              {listJobsQuery.data.items.slice(0, 5).map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <div className="space-y-0.5">
                    <div className="font-medium capitalize">{item.entityType}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatJobStatus(item.status)}
                      {item.status === "completed" || item.status === "completed_with_errors"
                        ? ` · ${t("recentCountsSummary", {
                            created: item.createdCount,
                            errors: item.errorCount,
                          })}`
                        : null}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-10"
                    onClick={() => {
                      setActiveJobId(item.id);
                      setStep(stepFromJobStatus(item.status));
                    }}
                  >
                    {t("resumeJob")}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t("noRecentJobs")}</p>
          )}
        </div>
      </section>
    </div>
  );
}
