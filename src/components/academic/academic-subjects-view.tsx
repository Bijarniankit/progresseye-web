"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import {
  AcademicErrorAlert,
  mapAcademicError,
  TeacherAssignmentCell,
} from "@/components/academic/academic-shared";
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
import { useAcademicYear } from "@/lib/academic/academic-year-context";
import {
  academicControllerAssignSectionSubjectTeacher,
  academicControllerCreateSectionSubject,
  academicControllerCreateSubject,
  academicControllerDeleteSectionSubject,
  academicControllerDeleteSubject,
  academicControllerUpdateSubject,
  getAcademicControllerListSectionSubjectsQueryKey,
  getAcademicControllerListSubjectsQueryKey,
  useAcademicControllerListSectionSubjects,
  useAcademicControllerListSections,
  useAcademicControllerListSubjects,
  useAcademicControllerListTeachers,
} from "@/lib/api/generated/endpoints/academic-structure/academic-structure";
import type { SectionSubjectResponseDto, SubjectResponseDto } from "@/lib/api/generated/model";

export function AcademicSubjectsView() {
  const t = useTranslations("app.academic");
  const tSubj = useTranslations("app.academic.subjects");
  const queryClient = useQueryClient();
  const { effectivePermissions } = useAppWorkspace();
  const { selectedYear, selectedYearId } = useAcademicYear();

  const canRead = effectivePermissions.includes("academic.class.read");
  const canWrite = effectivePermissions.includes("academic.class.write");

  const subjectsQuery = useAcademicControllerListSubjects(
    { page: 1, limit: 100 },
    { query: { enabled: canRead, retry: false } },
  );
  const sectionsQuery = useAcademicControllerListSections(
    { academicYearId: selectedYearId ?? undefined, page: 1, limit: 100 },
    { query: { enabled: canRead && Boolean(selectedYearId), retry: false } },
  );
  const teachersQuery = useAcademicControllerListTeachers({
    query: { enabled: canWrite, retry: false },
  });

  const sections = sectionsQuery.data ?? [];
  const [selectedSectionId, setSelectedSectionId] = React.useState<string>("");

  React.useEffect(() => {
    if (sections.length === 0) {
      setSelectedSectionId("");
      return;
    }
    if (!sections.some((s) => s.id === selectedSectionId)) {
      setSelectedSectionId(sections[0]?.id ?? "");
    }
  }, [sections, selectedSectionId]);

  const linksQuery = useAcademicControllerListSectionSubjects(selectedSectionId, {
    query: { enabled: canRead && Boolean(selectedSectionId), retry: false },
  });

  const [bannerError, setBannerError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  // Subject dialog
  const [subjectDialogOpen, setSubjectDialogOpen] = React.useState(false);
  const [editingSubject, setEditingSubject] = React.useState<SubjectResponseDto | null>(null);
  const [subjectName, setSubjectName] = React.useState("");
  const [subjectCode, setSubjectCode] = React.useState("");
  const [subjectElective, setSubjectElective] = React.useState(false);
  const [deletingSubject, setDeletingSubject] = React.useState<SubjectResponseDto | null>(null);

  // Link dialog
  const [linkDialogOpen, setLinkDialogOpen] = React.useState(false);
  const [linkSubjectId, setLinkSubjectId] = React.useState("");
  const [linkTeacherId, setLinkTeacherId] = React.useState("");
  const [unlinking, setUnlinking] = React.useState<SectionSubjectResponseDto | null>(null);

  // Reassign subject teacher dialog
  const [assignLink, setAssignLink] = React.useState<SectionSubjectResponseDto | null>(null);
  const [reassignTeacherId, setReassignTeacherId] = React.useState("");

  if (!canRead) {
    return (
      <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6">
        <p className="text-sm text-[var(--color-text-muted)]">{t("permissionDenied")}</p>
      </div>
    );
  }

  const subjects = subjectsQuery.data ?? [];
  const links = linksQuery.data ?? [];
  const teachers = teachersQuery.data ?? [];

  const refetchAll = async () => {
    await queryClient.invalidateQueries({
      queryKey: getAcademicControllerListSubjectsQueryKey(),
    });
    if (selectedSectionId) {
      await queryClient.invalidateQueries({
        queryKey: getAcademicControllerListSectionSubjectsQueryKey(selectedSectionId),
      });
    }
    await Promise.all([
      subjectsQuery.refetch(),
      selectedSectionId ? linksQuery.refetch() : Promise.resolve(),
    ]);
  };

  const openCreateSubject = () => {
    setEditingSubject(null);
    setSubjectName("");
    setSubjectCode("");
    setSubjectElective(false);
    setBannerError(null);
    setSubjectDialogOpen(true);
  };

  const openEditSubject = (subj: SubjectResponseDto) => {
    setEditingSubject(subj);
    setSubjectName(subj.name);
    setSubjectCode(subj.code);
    setSubjectElective(subj.isElective);
    setBannerError(null);
    setSubjectDialogOpen(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setBannerError(null);
    try {
      if (editingSubject) {
        await academicControllerUpdateSubject(editingSubject.id, {
          name: subjectName.trim(),
          code: subjectCode.trim(),
          isElective: subjectElective,
        });
      } else {
        await academicControllerCreateSubject({
          name: subjectName.trim(),
          code: subjectCode.trim(),
          isElective: subjectElective,
        });
      }
      setSubjectDialogOpen(false);
      await refetchAll();
    } catch (err) {
      setBannerError(mapAcademicError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSubject = async () => {
    if (!deletingSubject) return;
    setSubmitting(true);
    setBannerError(null);
    try {
      await academicControllerDeleteSubject(deletingSubject.id);
      setDeletingSubject(null);
      await refetchAll();
    } catch (err) {
      setDeletingSubject(null);
      setBannerError(mapAcademicError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const openLinkSubject = () => {
    setLinkSubjectId(subjects[0]?.id ?? "");
    setLinkTeacherId("");
    setBannerError(null);
    setLinkDialogOpen(true);
  };

  const handleSaveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSectionId || !linkSubjectId) return;
    setSubmitting(true);
    setBannerError(null);
    try {
      await academicControllerCreateSectionSubject(selectedSectionId, {
        subjectId: linkSubjectId,
        teacherUserId: linkTeacherId || null,
      });
      setLinkDialogOpen(false);
      await refetchAll();
    } catch (err) {
      setBannerError(mapAcademicError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignLink) return;
    setSubmitting(true);
    setBannerError(null);
    try {
      await academicControllerAssignSectionSubjectTeacher(assignLink.id, {
        teacherUserId: reassignTeacherId || null,
      });
      setAssignLink(null);
      await refetchAll();
    } catch (err) {
      setAssignLink(null);
      setBannerError(mapAcademicError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnlink = async () => {
    if (!unlinking) return;
    setSubmitting(true);
    setBannerError(null);
    try {
      await academicControllerDeleteSectionSubject(unlinking.id);
      setUnlinking(null);
      await refetchAll();
    } catch (err) {
      setUnlinking(null);
      setBannerError(mapAcademicError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight text-[var(--color-text)]">
            {tSubj("title")}
          </h2>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">{tSubj("subtitle")}</p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-2"
              onClick={openCreateSubject}
            >
              <Plus className="h-4 w-4" />
              {tSubj("addSubject")}
            </Button>
            {selectedSectionId && subjects.length > 0 && (
              <Button type="button" className="min-h-11 gap-2" onClick={openLinkSubject}>
                <Plus className="h-4 w-4" />
                {tSubj("linkSubject")}
              </Button>
            )}
          </div>
        )}
      </div>

      {bannerError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-status-danger-border)] bg-[var(--color-status-danger-bg)] p-3.5 text-sm text-[var(--color-status-danger-text)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{bannerError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Subject catalog */}
        <section className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 sm:p-5 space-y-3">
          <h3 className="font-display text-base font-semibold text-[var(--color-text)]">
            {tSubj("subjectsHeading")}
          </h3>
          {subjects.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">{tSubj("emptySubjects")}</p>
          ) : (
            <div className="divide-y divide-[var(--color-border)]">
              {subjects.map((subj) => (
                <div
                  key={subj.id}
                  className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--color-text)] truncate">
                      {subj.name}
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      {subj.code} · {subj.isElective ? t("electiveBadge") : t("coreBadge")}
                    </p>
                  </div>
                  {canWrite && (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${t("edit")} ${subj.name}`}
                        className="min-h-11 min-w-11"
                        onClick={() => openEditSubject(subj)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${t("delete")} ${subj.name}`}
                        className="min-h-11 min-w-11 text-[var(--color-status-danger-text)]"
                        onClick={() => setDeletingSubject(subj)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Section-subject assignments */}
        <section className="lg:col-span-2 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-base font-semibold text-[var(--color-text)]">
              {selectedYear
                ? tSubj("sectionLinksTitle", { year: selectedYear.name })
                : tSubj("selectYearFirst")}
            </h3>
            {sections.length > 0 && (
              <div className="flex items-center gap-2">
                <Label htmlFor="academic-subject-section-select" className="text-xs">
                  {tSubj("selectSectionLabel")}
                </Label>
                <select
                  id="academic-subject-section-select"
                  value={selectedSectionId}
                  onChange={(e) => setSelectedSectionId(e.target.value)}
                  className="h-11 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
                >
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.displayName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {!selectedSectionId ? (
            <p className="text-sm text-[var(--color-text-muted)]">{tSubj("selectYearFirst")}</p>
          ) : links.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">{tSubj("emptyLinks")}</p>
          ) : (
            <div className="divide-y divide-[var(--color-border)]">
              {links.map((link) => (
                <div
                  key={link.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[var(--color-text)]">
                      {link.subjectName}{" "}
                      <span className="font-normal text-xs text-[var(--color-text-muted)]">
                        ({link.subjectCode})
                      </span>
                    </p>
                    <TeacherAssignmentCell
                      teacher={link.teacher}
                      canWrite={canWrite}
                      onAssignClick={() => {
                        setAssignLink(link);
                        setReassignTeacherId(link.teacher?.isAvailable ? link.teacher.id : "");
                      }}
                    />
                  </div>
                  {canWrite && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-11 text-[var(--color-status-danger-text)]"
                      onClick={() => setUnlinking(link)}
                    >
                      {t("delete")}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Subject Create/Edit Dialog */}
      <Dialog open={subjectDialogOpen} onOpenChange={setSubjectDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingSubject ? tSubj("editSubject") : tSubj("addSubject")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveSubject} className="space-y-4">
            <AcademicErrorAlert message={bannerError} />
            <div className="space-y-1.5">
              <Label htmlFor="academic-subject-name">{tSubj("subjectNameLabel")}</Label>
              <Input
                id="academic-subject-name"
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder={tSubj("subjectNamePlaceholder")}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="academic-subject-code">{tSubj("subjectCodeLabel")}</Label>
              <Input
                id="academic-subject-code"
                value={subjectCode}
                onChange={(e) => setSubjectCode(e.target.value)}
                placeholder={tSubj("subjectCodePlaceholder")}
                required
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-[var(--color-text)] min-h-11">
              <input
                type="checkbox"
                checked={subjectElective}
                onChange={(e) => setSubjectElective(e.target.checked)}
              />
              {tSubj("isElectiveLabel")}
            </label>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setSubjectDialogOpen(false)}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" className="min-h-11" disabled={submitting}>
                {submitting ? t("saving") : t("save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Link Subject Dialog */}
      <Dialog open={linkDialogOpen} onOpenChange={setLinkDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tSubj("linkSubject")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveLink} className="space-y-4">
            <AcademicErrorAlert message={bannerError} />
            <div className="space-y-1.5">
              <Label htmlFor="academic-link-subject">{tSubj("subjectLabel")}</Label>
              <select
                id="academic-link-subject"
                value={linkSubjectId}
                onChange={(e) => setLinkSubjectId(e.target.value)}
                className="flex h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="academic-link-teacher">{tSubj("teacherLabel")}</Label>
              <select
                id="academic-link-teacher"
                value={linkTeacherId}
                onChange={(e) => setLinkTeacherId(e.target.value)}
                className="flex h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
              >
                <option value="">{tSubj("noTeacherOption")}</option>
                {teachers.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {tr.firstName} {tr.lastName}
                  </option>
                ))}
              </select>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setLinkDialogOpen(false)}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" className="min-h-11" disabled={submitting}>
                {submitting ? t("saving") : t("save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reassign Subject Teacher Dialog */}
      <Dialog open={Boolean(assignLink)} onOpenChange={(o) => !o && setAssignLink(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {assignLink ? tSubj("teacherDialogTitle", { subject: assignLink.subjectName }) : ""}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAssignTeacher} className="space-y-4">
            <AcademicErrorAlert message={bannerError} />
            <div className="space-y-1.5">
              <Label htmlFor="academic-subject-reassign-teacher">{tSubj("teacherLabel")}</Label>
              <select
                id="academic-subject-reassign-teacher"
                value={reassignTeacherId}
                onChange={(e) => setReassignTeacherId(e.target.value)}
                className="flex h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
              >
                <option value="">{tSubj("noTeacherOption")}</option>
                {teachers.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {tr.firstName} {tr.lastName}
                  </option>
                ))}
              </select>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setAssignLink(null)}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" className="min-h-11" disabled={submitting}>
                {submitting ? t("saving") : t("save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Subject Confirm */}
      <Dialog open={Boolean(deletingSubject)} onOpenChange={(o) => !o && setDeletingSubject(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tSubj("deleteSubjectTitle")}</DialogTitle>
            <DialogDescription>{tSubj("deleteSubjectBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setDeletingSubject(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={submitting}
              onClick={() => void handleDeleteSubject()}
            >
              {t("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Unlink Confirm */}
      <Dialog open={Boolean(unlinking)} onOpenChange={(o) => !o && setUnlinking(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tSubj("unlinkTitle")}</DialogTitle>
            <DialogDescription>
              {unlinking ? tSubj("unlinkBody", { subject: unlinking.subjectName }) : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setUnlinking(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={submitting}
              onClick={() => void handleUnlink()}
            >
              {t("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
