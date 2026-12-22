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
  academicControllerAssignSectionTeacher,
  academicControllerCreateClass,
  academicControllerCreateSection,
  academicControllerDeleteClass,
  academicControllerDeleteSection,
  academicControllerUpdateClass,
  academicControllerUpdateSection,
  getAcademicControllerListClassesQueryKey,
  getAcademicControllerListSectionsQueryKey,
  useAcademicControllerListClasses,
  useAcademicControllerListSections,
  useAcademicControllerListTeachers,
} from "@/lib/api/generated/endpoints/academic-structure/academic-structure";
import type { SchoolClassResponseDto, SectionResponseDto } from "@/lib/api/generated/model";

export function AcademicClassesView() {
  const t = useTranslations("app.academic");
  const tCls = useTranslations("app.academic.classes");
  const queryClient = useQueryClient();
  const { effectivePermissions } = useAppWorkspace();
  const { selectedYear, selectedYearId } = useAcademicYear();

  const canRead = effectivePermissions.includes("academic.class.read");
  const canWrite = effectivePermissions.includes("academic.class.write");

  const classesQuery = useAcademicControllerListClasses(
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

  const [bannerError, setBannerError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  // Class dialog
  const [classDialogOpen, setClassDialogOpen] = React.useState(false);
  const [editingClass, setEditingClass] = React.useState<SchoolClassResponseDto | null>(null);
  const [className, setClassName] = React.useState("");
  const [classCode, setClassCode] = React.useState("");
  const [classSort, setClassSort] = React.useState("1");
  const [deletingClass, setDeletingClass] = React.useState<SchoolClassResponseDto | null>(null);

  // Section dialog
  const [sectionDialogOpen, setSectionDialogOpen] = React.useState(false);
  const [editingSection, setEditingSection] = React.useState<SectionResponseDto | null>(null);
  const [sectionClassId, setSectionClassId] = React.useState("");
  const [sectionName, setSectionName] = React.useState("");
  const [sectionCapacity, setSectionCapacity] = React.useState("");
  const [sectionTeacherId, setSectionTeacherId] = React.useState("");
  const [deletingSection, setDeletingSection] = React.useState<SectionResponseDto | null>(null);

  // Assign teacher dialog
  const [assignSection, setAssignSection] = React.useState<SectionResponseDto | null>(null);
  const [reassignTeacherId, setReassignTeacherId] = React.useState("");

  if (!canRead) {
    return (
      <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6">
        <p className="text-sm text-[var(--color-text-muted)]">{t("permissionDenied")}</p>
      </div>
    );
  }

  const classes = classesQuery.data ?? [];
  const sections = sectionsQuery.data ?? [];
  const teachers = teachersQuery.data ?? [];

  const refetchAll = async () => {
    await queryClient.invalidateQueries({
      queryKey: getAcademicControllerListClassesQueryKey(),
    });
    await queryClient.invalidateQueries({
      queryKey: getAcademicControllerListSectionsQueryKey(),
    });
    await Promise.all([classesQuery.refetch(), sectionsQuery.refetch()]);
  };

  const openCreateClass = () => {
    setEditingClass(null);
    setClassName("");
    setClassCode("");
    setClassSort(String(classes.length + 1));
    setBannerError(null);
    setClassDialogOpen(true);
  };

  const formatClassCode = (code: string | string[] | null | undefined): string => {
    if (typeof code === "string") return code;
    if (Array.isArray(code)) return code.filter(Boolean).join(", ");
    return "";
  };

  const openEditClass = (cls: SchoolClassResponseDto) => {
    setEditingClass(cls);
    setClassName(cls.name);
    setClassCode(formatClassCode(cls.code));
    setClassSort(String(cls.sortOrder));
    setBannerError(null);
    setClassDialogOpen(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setBannerError(null);
    try {
      const sortOrder = Number.parseInt(classSort, 10) || 0;
      const code = classCode.trim() || null;
      if (editingClass) {
        await academicControllerUpdateClass(editingClass.id, {
          name: className.trim(),
          code,
          sortOrder,
        });
      } else {
        await academicControllerCreateClass({
          name: className.trim(),
          code,
          sortOrder,
        });
      }
      setClassDialogOpen(false);
      await refetchAll();
    } catch (err) {
      setBannerError(mapAcademicError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteClass = async () => {
    if (!deletingClass) return;
    setSubmitting(true);
    setBannerError(null);
    try {
      await academicControllerDeleteClass(deletingClass.id);
      setDeletingClass(null);
      await refetchAll();
    } catch (err) {
      setDeletingClass(null);
      setBannerError(mapAcademicError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const openCreateSection = () => {
    setEditingSection(null);
    setSectionClassId(classes[0]?.id ?? "");
    setSectionName("A");
    setSectionCapacity("40");
    setSectionTeacherId("");
    setBannerError(null);
    setSectionDialogOpen(true);
  };

  const openEditSection = (sec: SectionResponseDto) => {
    setEditingSection(sec);
    setSectionClassId(sec.classId);
    setSectionName(sec.name);
    setSectionCapacity(sec.capacity ? String(sec.capacity) : "");
    setSectionTeacherId(sec.classTeacher?.id ?? "");
    setBannerError(null);
    setSectionDialogOpen(true);
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedYearId) return;
    setSubmitting(true);
    setBannerError(null);
    try {
      const capacity = sectionCapacity.trim() ? Number.parseInt(sectionCapacity, 10) : null;
      if (editingSection) {
        await academicControllerUpdateSection(editingSection.id, {
          name: sectionName.trim(),
          capacity,
        });
      } else {
        await academicControllerCreateSection({
          academicYearId: selectedYearId,
          classId: sectionClassId,
          name: sectionName.trim(),
          capacity,
          classTeacherUserId: sectionTeacherId || null,
        });
      }
      setSectionDialogOpen(false);
      await refetchAll();
    } catch (err) {
      setBannerError(mapAcademicError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignSection) return;
    setSubmitting(true);
    setBannerError(null);
    try {
      await academicControllerAssignSectionTeacher(assignSection.id, {
        teacherUserId: reassignTeacherId || null,
      });
      setAssignSection(null);
      await refetchAll();
    } catch (err) {
      setAssignSection(null);
      setBannerError(mapAcademicError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSection = async () => {
    if (!deletingSection) return;
    setSubmitting(true);
    setBannerError(null);
    try {
      await academicControllerDeleteSection(deletingSection.id);
      setDeletingSection(null);
      await refetchAll();
    } catch (err) {
      setDeletingSection(null);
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
            {tCls("title")}
          </h2>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">{tCls("subtitle")}</p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-2"
              onClick={openCreateClass}
            >
              <Plus className="h-4 w-4" />
              {tCls("addClass")}
            </Button>
            {selectedYearId && classes.length > 0 && (
              <Button type="button" className="min-h-11 gap-2" onClick={openCreateSection}>
                <Plus className="h-4 w-4" />
                {tCls("addSection")}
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
        {/* Classes panel */}
        <section className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 sm:p-5 space-y-3">
          <h3 className="font-display text-base font-semibold text-[var(--color-text)]">
            {tCls("classesHeading")}
          </h3>
          {classes.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">{tCls("emptyClasses")}</p>
          ) : (
            <div className="divide-y divide-[var(--color-border)]">
              {classes.map((cls) => (
                <div
                  key={cls.id}
                  className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--color-text)] truncate">
                      {cls.name}
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      {formatClassCode(cls.code)
                        ? `${tCls("codeValue", { code: formatClassCode(cls.code) })} · ${tCls("orderValue", { order: cls.sortOrder })}`
                        : tCls("orderValue", { order: cls.sortOrder })}
                    </p>
                  </div>
                  {canWrite && (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${t("edit")} ${cls.name}`}
                        className="min-h-11 min-w-11"
                        onClick={() => openEditClass(cls)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${t("delete")} ${cls.name}`}
                        className="min-h-11 min-w-11 text-[var(--color-status-danger-text)]"
                        onClick={() => setDeletingClass(cls)}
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

        {/* Sections panel */}
        <section className="lg:col-span-2 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 sm:p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-[var(--color-text)]">
            {selectedYear
              ? tCls("sectionsTitle", { year: selectedYear.name })
              : tCls("selectYearFirst")}
          </h3>
          {!selectedYearId ? (
            <p className="text-sm text-[var(--color-text-muted)]">{tCls("selectYearFirst")}</p>
          ) : sections.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">{tCls("emptySections")}</p>
          ) : (
            <div className="divide-y divide-[var(--color-border)]">
              {sections.map((sec) => (
                <div
                  key={sec.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--color-text)]">
                        {sec.displayName}
                      </span>
                      {sec.capacity && (
                        <span className="text-xs text-[var(--color-text-muted)]">
                          · {tCls("capacityValue", { capacity: sec.capacity })}
                        </span>
                      )}
                    </div>
                    <TeacherAssignmentCell
                      teacher={sec.classTeacher}
                      canWrite={canWrite}
                      onAssignClick={() => {
                        setAssignSection(sec);
                        setReassignTeacherId(
                          sec.classTeacher?.isAvailable ? sec.classTeacher.id : "",
                        );
                      }}
                    />
                  </div>
                  {canWrite && (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-11"
                        onClick={() => openEditSection(sec)}
                      >
                        {t("edit")}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-11 text-[var(--color-status-danger-text)]"
                        onClick={() => setDeletingSection(sec)}
                      >
                        {t("delete")}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Class Dialog */}
      <Dialog open={classDialogOpen} onOpenChange={setClassDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingClass ? tCls("editClass") : tCls("addClass")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveClass} className="space-y-4">
            <AcademicErrorAlert message={bannerError} />
            <div className="space-y-1.5">
              <Label htmlFor="academic-class-name">{tCls("classNameLabel")}</Label>
              <Input
                id="academic-class-name"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder={tCls("classNamePlaceholder")}
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="academic-class-code">{tCls("classCodeLabel")}</Label>
                <Input
                  id="academic-class-code"
                  value={classCode}
                  onChange={(e) => setClassCode(e.target.value)}
                  placeholder={tCls("classCodePlaceholder")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="academic-class-sort">{tCls("sortOrderLabel")}</Label>
                <Input
                  id="academic-class-sort"
                  type="number"
                  min={0}
                  value={classSort}
                  onChange={(e) => setClassSort(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setClassDialogOpen(false)}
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

      {/* Section Dialog */}
      <Dialog open={sectionDialogOpen} onOpenChange={setSectionDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingSection ? tCls("editSection") : tCls("addSection")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveSection} className="space-y-4">
            <AcademicErrorAlert message={bannerError} />
            {!editingSection && (
              <div className="space-y-1.5">
                <Label htmlFor="academic-section-class">{tCls("classLabel")}</Label>
                <select
                  id="academic-section-class"
                  value={sectionClassId}
                  onChange={(e) => setSectionClassId(e.target.value)}
                  className="flex h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="academic-section-name">{tCls("sectionNameLabel")}</Label>
                <Input
                  id="academic-section-name"
                  value={sectionName}
                  onChange={(e) => setSectionName(e.target.value)}
                  placeholder={tCls("sectionNamePlaceholder")}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="academic-section-capacity">{tCls("capacityLabel")}</Label>
                <Input
                  id="academic-section-capacity"
                  type="number"
                  min={1}
                  value={sectionCapacity}
                  onChange={(e) => setSectionCapacity(e.target.value)}
                />
              </div>
            </div>
            {!editingSection && (
              <div className="space-y-1.5">
                <Label htmlFor="academic-section-teacher">{tCls("classTeacherLabel")}</Label>
                <select
                  id="academic-section-teacher"
                  value={sectionTeacherId}
                  onChange={(e) => setSectionTeacherId(e.target.value)}
                  className="flex h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
                >
                  <option value="">{tCls("noTeacherOption")}</option>
                  {teachers.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {tr.firstName} {tr.lastName}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setSectionDialogOpen(false)}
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

      {/* Reassign Class Teacher Dialog */}
      <Dialog open={Boolean(assignSection)} onOpenChange={(o) => !o && setAssignSection(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {assignSection
                ? tCls("teacherDialogTitle", { section: assignSection.displayName })
                : ""}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAssignTeacher} className="space-y-4">
            <AcademicErrorAlert message={bannerError} />
            <div className="space-y-1.5">
              <Label htmlFor="academic-reassign-teacher">{tCls("classTeacherLabel")}</Label>
              <select
                id="academic-reassign-teacher"
                value={reassignTeacherId}
                onChange={(e) => setReassignTeacherId(e.target.value)}
                className="flex h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
              >
                <option value="">{tCls("noTeacherOption")}</option>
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
                onClick={() => setAssignSection(null)}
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

      {/* Delete Class Confirm */}
      <Dialog open={Boolean(deletingClass)} onOpenChange={(o) => !o && setDeletingClass(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tCls("deleteClassTitle")}</DialogTitle>
            <DialogDescription>{tCls("deleteClassBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setDeletingClass(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={submitting}
              onClick={() => void handleDeleteClass()}
            >
              {t("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Section Confirm */}
      <Dialog open={Boolean(deletingSection)} onOpenChange={(o) => !o && setDeletingSection(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tCls("deleteSectionTitle")}</DialogTitle>
            <DialogDescription>{tCls("deleteSectionBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setDeletingSection(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={submitting}
              onClick={() => void handleDeleteSection()}
            >
              {t("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
