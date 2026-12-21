"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CalendarCheck2, Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { AcademicErrorAlert, mapAcademicError } from "@/components/academic/academic-shared";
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
  academicControllerActivateYear,
  academicControllerCreateTerm,
  academicControllerCreateYear,
  academicControllerDeleteTerm,
  academicControllerDeleteYear,
  academicControllerUpdateTerm,
  academicControllerUpdateYear,
  getAcademicControllerListTermsQueryKey,
  useAcademicControllerListTerms,
} from "@/lib/api/generated/endpoints/academic-structure/academic-structure";
import type { AcademicYearResponseDto, TermResponseDto } from "@/lib/api/generated/model";

function getDefaultAprilToMarchDates() {
  const year = new Date().getUTCFullYear();
  const nextShort = String((year + 1) % 100).padStart(2, "0");
  return {
    name: `AY ${year}-${nextShort}`,
    startDate: `${year}-04-01`,
    endDate: `${year + 1}-03-31`,
  };
}

export function AcademicYearsView() {
  const t = useTranslations("app.academic");
  const tYears = useTranslations("app.academic.years");
  const queryClient = useQueryClient();
  const { effectivePermissions } = useAppWorkspace();
  const { years, selectedYear, selectedYearId, setSelectedYearId, isLoading, refetchYears } =
    useAcademicYear();

  const canRead =
    effectivePermissions.includes("academic.class.read") ||
    effectivePermissions.includes("academic.year.manage");
  const canManage = effectivePermissions.includes("academic.year.manage");

  const termsQuery = useAcademicControllerListTerms(selectedYearId ?? "", {
    query: { enabled: canRead && Boolean(selectedYearId), retry: false },
  });

  const [bannerError, setBannerError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  // Year create/edit dialog
  const [yearDialogOpen, setYearDialogOpen] = React.useState(false);
  const [editingYear, setEditingYear] = React.useState<AcademicYearResponseDto | null>(null);
  const [yearName, setYearName] = React.useState("");
  const [yearStart, setYearStart] = React.useState("");
  const [yearEnd, setYearEnd] = React.useState("");
  const [yearCurrent, setYearCurrent] = React.useState(false);

  // Confirm dialogs
  const [activatingYear, setActivatingYear] = React.useState<AcademicYearResponseDto | null>(null);
  const [deletingYear, setDeletingYear] = React.useState<AcademicYearResponseDto | null>(null);
  const [deletingTerm, setDeletingTerm] = React.useState<TermResponseDto | null>(null);

  // Term create/edit dialog
  const [termDialogOpen, setTermDialogOpen] = React.useState(false);
  const [editingTerm, setEditingTerm] = React.useState<TermResponseDto | null>(null);
  const [termName, setTermName] = React.useState("");
  const [termStart, setTermStart] = React.useState("");
  const [termEnd, setTermEnd] = React.useState("");
  const [termSort, setTermSort] = React.useState("1");

  if (!canRead) {
    return (
      <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6">
        <p className="text-sm text-[var(--color-text-muted)]">{t("permissionDenied")}</p>
      </div>
    );
  }

  const openCreateYear = () => {
    const defaults = getDefaultAprilToMarchDates();
    setEditingYear(null);
    setYearName(defaults.name);
    setYearStart(defaults.startDate);
    setYearEnd(defaults.endDate);
    setYearCurrent(years.length === 0);
    setBannerError(null);
    setYearDialogOpen(true);
  };

  const openEditYear = (year: AcademicYearResponseDto) => {
    setEditingYear(year);
    setYearName(year.name);
    setYearStart(year.startDate);
    setYearEnd(year.endDate);
    setYearCurrent(year.isCurrent);
    setBannerError(null);
    setYearDialogOpen(true);
  };

  const handleSaveYear = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setBannerError(null);
    try {
      if (editingYear) {
        await academicControllerUpdateYear(editingYear.id, {
          name: yearName.trim(),
          startDate: yearStart,
          endDate: yearEnd,
        });
      } else {
        const created = await academicControllerCreateYear({
          name: yearName.trim(),
          startDate: yearStart,
          endDate: yearEnd,
          isCurrent: yearCurrent,
        });
        setSelectedYearId(created.id);
      }
      setYearDialogOpen(false);
      await refetchYears();
    } catch (err) {
      setBannerError(mapAcademicError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleActivateYear = async () => {
    if (!activatingYear) return;
    setSubmitting(true);
    setBannerError(null);
    try {
      await academicControllerActivateYear(activatingYear.id);
      setSelectedYearId(activatingYear.id);
      setActivatingYear(null);
      await refetchYears();
    } catch (err) {
      setActivatingYear(null);
      setBannerError(mapAcademicError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteYear = async () => {
    if (!deletingYear) return;
    setSubmitting(true);
    setBannerError(null);
    try {
      await academicControllerDeleteYear(deletingYear.id);
      setDeletingYear(null);
      await refetchYears();
    } catch (err) {
      setDeletingYear(null);
      setBannerError(mapAcademicError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const openCreateTerm = () => {
    if (!selectedYear) return;
    setEditingTerm(null);
    setTermName("");
    setTermStart(selectedYear.startDate);
    setTermEnd(selectedYear.endDate);
    setTermSort(String((termsQuery.data?.length ?? 0) + 1));
    setBannerError(null);
    setTermDialogOpen(true);
  };

  const openEditTerm = (term: TermResponseDto) => {
    setEditingTerm(term);
    setTermName(term.name);
    setTermStart(term.startDate);
    setTermEnd(term.endDate);
    setTermSort(String(term.sortOrder));
    setBannerError(null);
    setTermDialogOpen(true);
  };

  const refetchTerms = async () => {
    if (!selectedYearId) return;
    await queryClient.invalidateQueries({
      queryKey: getAcademicControllerListTermsQueryKey(selectedYearId),
    });
    await termsQuery.refetch();
  };

  const handleSaveTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedYearId) return;
    setSubmitting(true);
    setBannerError(null);
    try {
      const sortOrder = Number.parseInt(termSort, 10) || 0;
      if (editingTerm) {
        await academicControllerUpdateTerm(editingTerm.id, {
          name: termName.trim(),
          startDate: termStart,
          endDate: termEnd,
          sortOrder,
        });
      } else {
        await academicControllerCreateTerm(selectedYearId, {
          name: termName.trim(),
          startDate: termStart,
          endDate: termEnd,
          sortOrder,
        });
      }
      setTermDialogOpen(false);
      await refetchTerms();
    } catch (err) {
      setBannerError(mapAcademicError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTerm = async () => {
    if (!deletingTerm) return;
    setSubmitting(true);
    setBannerError(null);
    try {
      await academicControllerDeleteTerm(deletingTerm.id);
      setDeletingTerm(null);
      await refetchTerms();
    } catch (err) {
      setDeletingTerm(null);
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
            {tYears("title")}
          </h2>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">{tYears("subtitle")}</p>
        </div>
        {canManage && (
          <Button type="button" className="min-h-11 gap-2" onClick={openCreateYear}>
            <Plus className="h-4 w-4" />
            {tYears("addYear")}
          </Button>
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

      <section className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 sm:p-6">
        {isLoading ? (
          <p className="text-sm text-[var(--color-text-muted)]">{t("saving")}</p>
        ) : years.length === 0 ? (
          <div className="py-6 text-center space-y-2">
            <p className="text-sm font-semibold text-[var(--color-text)]">{tYears("emptyTitle")}</p>
            <p className="text-sm text-[var(--color-text-muted)]">{tYears("emptyBody")}</p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--color-border)]">
            {years.map((year) => {
              const isSelected = year.id === selectedYearId;
              return (
                <div
                  key={year.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedYearId(year.id)}
                    className="flex flex-col items-start text-left min-h-11 justify-center rounded-[var(--radius-md)] px-2 py-1 hover:bg-[var(--color-surface-raised)]"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={
                          isSelected
                            ? "font-semibold text-[var(--color-brand)]"
                            : "font-semibold text-[var(--color-text)]"
                        }
                      >
                        {year.name}
                      </span>
                      {year.isCurrent && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-badge-success-border)] bg-[var(--color-badge-success-bg)] px-2 py-0.5 text-xs font-medium text-[var(--color-badge-success-text)]">
                          <CalendarCheck2 className="h-3 w-3" />
                          {t("activeBadge")}
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-[var(--color-text-muted)]">
                      {year.startDate} — {year.endDate}
                    </span>
                  </button>

                  {canManage && (
                    <div className="flex flex-wrap items-center gap-2">
                      {!year.isCurrent && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11"
                          onClick={() => setActivatingYear(year)}
                        >
                          {tYears("activateAction")}
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-11 gap-1.5"
                        onClick={() => openEditYear(year)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        {t("edit")}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-11 gap-1.5 text-[var(--color-status-danger-text)]"
                        onClick={() => setDeletingYear(year)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t("delete")}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {selectedYear && (
        <section className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-lg font-semibold text-[var(--color-text)]">
              {tYears("termsTitle", { year: selectedYear.name })}
            </h3>
            {canManage && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 gap-1.5"
                onClick={openCreateTerm}
              >
                <Plus className="h-4 w-4" />
                {tYears("addTerm")}
              </Button>
            )}
          </div>

          {(termsQuery.data?.length ?? 0) === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">{tYears("emptyTerms")}</p>
          ) : (
            <div className="divide-y divide-[var(--color-border)]">
              {termsQuery.data?.map((term) => (
                <div
                  key={term.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div>
                    <p className="text-sm font-medium text-[var(--color-text)]">{term.name}</p>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      {term.startDate} — {term.endDate}
                    </p>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-11"
                        onClick={() => openEditTerm(term)}
                      >
                        {t("edit")}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-11 text-[var(--color-status-danger-text)]"
                        onClick={() => setDeletingTerm(term)}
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
      )}

      {/* Year Create/Edit Dialog */}
      <Dialog open={yearDialogOpen} onOpenChange={setYearDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingYear ? tYears("editYear") : tYears("addYear")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveYear} className="space-y-4">
            <AcademicErrorAlert message={bannerError} />
            <div className="space-y-1.5">
              <Label htmlFor="academic-year-name">{tYears("nameLabel")}</Label>
              <Input
                id="academic-year-name"
                value={yearName}
                onChange={(e) => setYearName(e.target.value)}
                placeholder={tYears("namePlaceholder")}
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="academic-year-start">{tYears("startDateLabel")}</Label>
                <Input
                  id="academic-year-start"
                  type="date"
                  value={yearStart}
                  onChange={(e) => setYearStart(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="academic-year-end">{tYears("endDateLabel")}</Label>
                <Input
                  id="academic-year-end"
                  type="date"
                  value={yearEnd}
                  onChange={(e) => setYearEnd(e.target.value)}
                  required
                />
              </div>
            </div>
            {!editingYear && (
              <label className="flex items-center gap-2 text-sm text-[var(--color-text)] min-h-11">
                <input
                  type="checkbox"
                  checked={yearCurrent}
                  onChange={(e) => setYearCurrent(e.target.checked)}
                />
                {tYears("setCurrentLabel")}
              </label>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setYearDialogOpen(false)}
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

      {/* Term Create/Edit Dialog */}
      <Dialog open={termDialogOpen} onOpenChange={setTermDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingTerm ? tYears("editTerm") : tYears("addTerm")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveTerm} className="space-y-4">
            <AcademicErrorAlert message={bannerError} />
            <div className="space-y-1.5">
              <Label htmlFor="academic-term-name">{tYears("termNameLabel")}</Label>
              <Input
                id="academic-term-name"
                value={termName}
                onChange={(e) => setTermName(e.target.value)}
                placeholder={tYears("termNamePlaceholder")}
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="academic-term-start">{tYears("startDateLabel")}</Label>
                <Input
                  id="academic-term-start"
                  type="date"
                  value={termStart}
                  onChange={(e) => setTermStart(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="academic-term-end">{tYears("endDateLabel")}</Label>
                <Input
                  id="academic-term-end"
                  type="date"
                  value={termEnd}
                  onChange={(e) => setTermEnd(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="academic-term-sort">{tYears("sortOrderLabel")}</Label>
              <Input
                id="academic-term-sort"
                type="number"
                min={0}
                value={termSort}
                onChange={(e) => setTermSort(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setTermDialogOpen(false)}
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

      {/* Activate Year Confirm */}
      <Dialog open={Boolean(activatingYear)} onOpenChange={(o) => !o && setActivatingYear(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tYears("activateTitle")}</DialogTitle>
            <DialogDescription>
              {activatingYear ? tYears("activateBody", { name: activatingYear.name }) : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setActivatingYear(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={submitting}
              onClick={() => void handleActivateYear()}
            >
              {tYears("activateConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Year Confirm */}
      <Dialog open={Boolean(deletingYear)} onOpenChange={(o) => !o && setDeletingYear(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tYears("deleteYearTitle")}</DialogTitle>
            <DialogDescription>{tYears("deleteYearBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setDeletingYear(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={submitting}
              onClick={() => void handleDeleteYear()}
            >
              {t("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Term Confirm */}
      <Dialog open={Boolean(deletingTerm)} onOpenChange={(o) => !o && setDeletingTerm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tYears("deleteTermTitle")}</DialogTitle>
            <DialogDescription>
              {deletingTerm ? tYears("deleteTermBody", { name: deletingTerm.name }) : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setDeletingTerm(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={submitting}
              onClick={() => void handleDeleteTerm()}
            >
              {t("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
