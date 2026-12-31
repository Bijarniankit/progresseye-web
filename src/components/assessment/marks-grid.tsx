"use client";

import { AlertCircle, Lock, Save } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { useUnsavedChanges } from "@/components/app/unsaved-changes-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type AssessmentMarkStatus = "present" | "absent" | "exempt";

export interface MarksGridRow {
  studentId: string;
  admissionNumber: string;
  studentName: string;
  status: AssessmentMarkStatus;
  marksObtained: number | null;
  version: number | null;
  isLocked: boolean;
}

export interface MarksDraftEntry {
  status: AssessmentMarkStatus;
  marksObtained: string;
}

export interface MarksConflictDiff {
  studentId: string;
  studentName: string;
  yoursStatus: AssessmentMarkStatus;
  yoursMarks: string;
  serverStatus: AssessmentMarkStatus;
  serverMarks: number | null;
  serverVersion: number;
}

export interface MarksGridProps {
  rows: MarksGridRow[];
  maxMarks: number;
  canEdit: boolean;
  onSave: (
    entries: Array<{
      studentId: string;
      status: AssessmentMarkStatus;
      marksObtained: number | null;
      expectedVersion: number | null;
    }>,
  ) => Promise<{ ok: true } | { ok: false; conflicts?: MarksConflictDiff[]; errorMessage: string }>;
}

function formatServerMark(status: AssessmentMarkStatus, marks: number | null): string {
  if (status === "absent") return "AB";
  if (status === "exempt") return "EXEMPT";
  return marks !== null ? String(marks) : "-";
}

export function MarksGrid({ rows, maxMarks, canEdit, onSave }: MarksGridProps) {
  const t = useTranslations("app.assessment");
  const { setUnsavedState } = useUnsavedChanges();

  const [drafts, setDrafts] = React.useState<Record<string, MarksDraftEntry>>({});
  const [serverVersions, setServerVersions] = React.useState<Record<string, number | null>>({});
  const [isSaving, setIsSaving] = React.useState(false);
  const savingRef = React.useRef(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [conflicts, setConflicts] = React.useState<MarksConflictDiff[]>([]);

  const inputRefs = React.useRef<Array<HTMLInputElement | null>>([]);

  // Sync baseline versions when rows load, without discarding dirty drafts
  React.useEffect(() => {
    setServerVersions((prev) => {
      const next = { ...prev };
      for (const r of rows) {
        if (!(r.studentId in next)) {
          next[r.studentId] = r.version;
        }
      }
      return next;
    });
  }, [rows]);

  const dirtyEntries = React.useMemo(() => {
    const dirty: Array<{
      studentId: string;
      status: AssessmentMarkStatus;
      marksObtained: number | null;
      expectedVersion: number | null;
    }> = [];
    for (const row of rows) {
      const draft = drafts[row.studentId];
      if (!draft || row.isLocked) continue;
      const parsedMark =
        draft.status === "present"
          ? draft.marksObtained.trim() === ""
            ? null
            : Number(draft.marksObtained)
          : null;
      const changed =
        draft.status !== row.status ||
        (draft.status === "present"
          ? parsedMark !== row.marksObtained
          : row.marksObtained !== null);
      if (changed) {
        dirty.push({
          studentId: row.studentId,
          status: draft.status,
          marksObtained: parsedMark,
          expectedVersion: serverVersions[row.studentId] ?? row.version,
        });
      }
    }
    return dirty;
  }, [drafts, rows, serverVersions]);

  const isDirty = dirtyEntries.length > 0;

  React.useEffect(() => {
    setUnsavedState(isDirty, () => {
      setDrafts({});
      setConflicts([]);
      setErrorMessage(null);
    });
    return () => setUnsavedState(false);
  }, [isDirty, setUnsavedState]);

  React.useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  const updateDraft = (row: MarksGridRow, patch: Partial<MarksDraftEntry>) => {
    setDrafts((prev) => {
      const current = prev[row.studentId] ?? {
        status: row.status,
        marksObtained: row.marksObtained !== null ? String(row.marksObtained) : "",
      };
      const next: MarksDraftEntry = { ...current, ...patch };
      if (next.status !== "present") {
        next.marksObtained = "";
      }
      return { ...prev, [row.studentId]: next };
    });
  };

  const handleSave = async () => {
    if (savingRef.current || !isDirty || !canEdit) return;
    // Validate present entries
    for (const entry of dirtyEntries) {
      if (
        entry.status === "present" &&
        (entry.marksObtained === null ||
          Number.isNaN(entry.marksObtained) ||
          entry.marksObtained < 0 ||
          entry.marksObtained > maxMarks)
      ) {
        setErrorMessage(`Marks must be between 0 and ${maxMarks}.`);
        return;
      }
    }

    savingRef.current = true;
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const res = await onSave(dirtyEntries);
      if (res.ok) {
        setDrafts({});
        setConflicts([]);
        setServerVersions({});
      } else {
        setErrorMessage(res.errorMessage);
        if (res.conflicts && res.conflicts.length > 0) {
          setConflicts(res.conflicts);
        }
      }
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      for (let next = index + 1; next < rows.length; next++) {
        const el = inputRefs.current[next];
        if (el && !el.disabled) {
          el.focus();
          el.select();
          break;
        }
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      for (let prev = index - 1; prev >= 0; prev--) {
        const el = inputRefs.current[prev];
        if (el && !el.disabled) {
          el.focus();
          el.select();
          break;
        }
      }
    }
  };

  const resolveConflict = (conflict: MarksConflictDiff, choice: "keep_mine" | "accept_server") => {
    setServerVersions((prev) => ({ ...prev, [conflict.studentId]: conflict.serverVersion }));
    if (choice === "accept_server") {
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[conflict.studentId];
        return copy;
      });
    }
    setConflicts((prev) => prev.filter((c) => c.studentId !== conflict.studentId));
  };

  return (
    <div className="space-y-4 pb-24">
      <p className="text-xs text-muted-foreground">{t("keyboardHint")}</p>

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {conflicts.length > 0 ? (
        <section
          aria-label={t("conflictTitle")}
          className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4"
        >
          <div>
            <h3 className="text-sm font-semibold text-foreground">{t("conflictTitle")}</h3>
            <p className="text-xs text-muted-foreground">{t("conflictBody")}</p>
          </div>
          <div className="space-y-2">
            {conflicts.map((c) => (
              <div
                key={c.studentId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-2.5 text-sm"
              >
                <div>
                  <div className="font-medium">{c.studentName}</div>
                  <div className="text-xs text-muted-foreground">
                    {t("conflictYours")}:{" "}
                    <strong>
                      {c.yoursStatus === "present" ? c.yoursMarks : c.yoursStatus.toUpperCase()}
                    </strong>{" "}
                    · {t("conflictServer")}:{" "}
                    <strong>{formatServerMark(c.serverStatus, c.serverMarks)}</strong>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11"
                    onClick={() => resolveConflict(c, "keep_mine")}
                  >
                    {t("keepMine")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="min-h-11"
                    onClick={() => resolveConflict(c, "accept_server")}
                  >
                    {t("acceptServer")}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
              <th className="px-3 py-2.5">#</th>
              <th className="px-3 py-2.5">Student</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5 text-right">Marks / {maxMarks}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => {
              const draft = drafts[row.studentId];
              const status = draft?.status ?? row.status;
              const markVal =
                draft?.marksObtained ??
                (row.marksObtained !== null ? String(row.marksObtained) : "");
              const rowDisabled = !canEdit || row.isLocked || isSaving;
              return (
                <tr key={row.studentId} className="border-b last:border-b-0">
                  <td className="px-3 py-2 text-xs text-muted-foreground">{idx + 1}</td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-foreground">{row.studentName}</div>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span>{row.admissionNumber}</span>
                      {row.isLocked ? (
                        <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[11px]">
                          <Lock className="size-3" />
                          {t("lockedBadge")}
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <select
                      aria-label={`Status for ${row.studentName}`}
                      value={status}
                      disabled={rowDisabled}
                      onChange={(e) =>
                        updateDraft(row, { status: e.target.value as AssessmentMarkStatus })
                      }
                      className="min-h-11 rounded-md border bg-background px-2 py-1 text-sm"
                    >
                      <option value="present">{t("statusPresent")}</option>
                      <option value="absent">{t("statusAbsent")}</option>
                      <option value="exempt">{t("statusExempt")}</option>
                    </select>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Input
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      type="number"
                      min={0}
                      max={maxMarks}
                      step="0.5"
                      aria-label={`Marks for ${row.studentName}`}
                      value={status === "present" ? markVal : ""}
                      disabled={rowDisabled || status !== "present"}
                      onChange={(e) => updateDraft(row, { marksObtained: e.target.value })}
                      onKeyDown={(e) => handleKeyDown(idx, e)}
                      className={cn(
                        "ml-auto min-h-11 w-24 text-right tabular-nums",
                        status !== "present" && "opacity-50",
                      )}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {canEdit ? (
        <section
          aria-label={t("saveMarks")}
          className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:left-64"
        >
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-muted-foreground">
              {isDirty ? (
                <span className="font-medium text-amber-600 dark:text-amber-400">
                  {t("unsavedNotice")} ({t("unsavedCount", { count: dirtyEntries.length })})
                </span>
              ) : (
                <span>All changes saved</span>
              )}
            </div>
            <Button
              type="button"
              className="min-h-11"
              disabled={!isDirty || isSaving}
              onClick={() => void handleSave()}
            >
              <Save className="mr-2 size-4" />
              {isSaving ? t("saving") : t("saveMarks")}
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
