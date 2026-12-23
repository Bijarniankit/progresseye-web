"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { parseAsInteger, parseAsString, useQueryState } from "nuqs";
import * as React from "react";
import { useAppWorkspace } from "@/components/app/app-session-gate";
import {
  formatDisplayDate,
  formatEmploymentType,
  mapPeopleError,
  PeopleErrorAlert,
} from "@/components/people/people-shared";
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
import {
  getPeopleControllerListStaffQueryKey,
  peopleControllerCreateStaff,
  peopleControllerDeleteStaff,
  peopleControllerUpdateStaff,
  usePeopleControllerListStaff,
} from "@/lib/api/generated/endpoints/people-directory/people-directory";
import type { CreateStaffDtoEmploymentType, StaffResponseDto } from "@/lib/api/generated/model";

const PAGE_LIMIT = 20;

export function StaffDirectoryView() {
  const t = useTranslations("app.people");
  const tStaff = useTranslations("app.people.staff");
  const queryClient = useQueryClient();
  const { effectivePermissions } = useAppWorkspace();

  const canRead = effectivePermissions.includes("people.staff.read");
  const canWrite = effectivePermissions.includes("people.staff.write");

  const [q, setQ] = useQueryState("q", parseAsString.withDefault(""));
  const [department, setDepartment] = useQueryState("department", parseAsString.withDefault(""));
  const [page, setPage] = useQueryState("page", parseAsInteger.withDefault(1));

  const listParams = {
    page,
    limit: PAGE_LIMIT,
    search: q.trim() || undefined,
    department: department.trim() || undefined,
  };

  const staffQuery = usePeopleControllerListStaff(listParams, {
    query: { enabled: canRead, retry: false },
  });

  const [bannerError, setBannerError] = React.useState<string | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<StaffResponseDto | null>(null);
  const [deleting, setDeleting] = React.useState<StaffResponseDto | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [designation, setDesignation] = React.useState("");
  const [formDepartment, setFormDepartment] = React.useState("");
  const [employeeCode, setEmployeeCode] = React.useState("");
  const [employmentType, setEmploymentType] = React.useState("");
  const [joiningDate, setJoiningDate] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [isActive, setIsActive] = React.useState(true);

  if (!canRead) {
    return (
      <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 text-sm text-[var(--color-text-muted)]">
        {tStaff("permissionMissing")}
      </div>
    );
  }

  const openCreate = () => {
    setEditing(null);
    setFirstName("");
    setLastName("");
    setDesignation("");
    setFormDepartment("");
    setEmployeeCode("");
    setEmploymentType("");
    setJoiningDate("");
    setNotes("");
    setIsActive(true);
    setBannerError(null);
    setFormOpen(true);
  };

  const openEdit = (item: StaffResponseDto) => {
    setEditing(item);
    setFirstName(item.firstName);
    setLastName(item.lastName);
    setDesignation(item.designation);
    setFormDepartment(item.department ?? "");
    setEmployeeCode(item.employeeCode ?? "");
    setEmploymentType(item.employmentType ?? "");
    setJoiningDate(item.joiningDate ? item.joiningDate.slice(0, 10) : "");
    setNotes(item.notes ?? "");
    setIsActive(item.isActive);
    setBannerError(null);
    setFormOpen(true);
  };

  const invalidateStaff = async () => {
    await queryClient.invalidateQueries({
      queryKey: getPeopleControllerListStaffQueryKey(listParams),
    });
    await staffQuery.refetch();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setBannerError(null);
    try {
      const payload = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        designation: designation.trim(),
        department: formDepartment.trim() || null,
        employeeCode: employeeCode.trim() || null,
        employmentType: (employmentType.trim() || null) as CreateStaffDtoEmploymentType,
        joiningDate: (joiningDate
          ? new Date(`${joiningDate}T00:00:00.000Z`).toISOString()
          : undefined) as unknown as string[] | undefined,
        notes: notes.trim() || null,
        isActive,
      };
      if (editing) {
        await peopleControllerUpdateStaff(editing.id, payload);
      } else {
        await peopleControllerCreateStaff(payload);
      }
      setFormOpen(false);
      await invalidateStaff();
    } catch (err) {
      setBannerError(mapPeopleError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setSubmitting(true);
    setBannerError(null);
    try {
      await peopleControllerDeleteStaff(deleting.id);
      setDeleting(null);
      await invalidateStaff();
    } catch (err) {
      setBannerError(mapPeopleError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const items = staffQuery.data?.items ?? [];
  const total = staffQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--color-text)]">
            {tStaff("title")}
          </h1>
          <p className="text-sm text-[var(--color-text-muted)]">{tStaff("subtitle")}</p>
        </div>
        {canWrite && (
          <Button type="button" className="min-h-11 gap-2" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            {tStaff("addButton")}
          </Button>
        )}
      </div>

      <PeopleErrorAlert
        message={bannerError ?? (staffQuery.isError ? mapPeopleError(staffQuery.error, t) : null)}
        onRetry={staffQuery.isError ? () => void staffQuery.refetch() : undefined}
        retryLabel={t("retry")}
      />

      <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4">
        <Input
          aria-label={tStaff("searchPlaceholder")}
          placeholder={tStaff("searchPlaceholder")}
          value={q}
          onChange={(e) => {
            void setQ(e.target.value || null);
            void setPage(1);
          }}
          className="min-h-11 w-full sm:w-64"
        />
        <Input
          aria-label={tStaff("departmentPlaceholder")}
          placeholder={tStaff("departmentPlaceholder")}
          value={department}
          onChange={(e) => {
            void setDepartment(e.target.value || null);
            void setPage(1);
          }}
          className="min-h-11 w-full sm:w-48"
        />
        {(q || department) && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              void setQ(null);
              void setDepartment(null);
              void setPage(1);
            }}
          >
            {tStaff("clearFilters")}
          </Button>
        )}
      </div>

      {staffQuery.isLoading ? (
        <div className="space-y-3" role="status" aria-label={tStaff("title")}>
          <Skeleton className="h-24 w-full rounded-[var(--radius-xl)]" />
          <Skeleton className="h-24 w-full rounded-[var(--radius-xl)]" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-8 text-center space-y-2">
          <Users className="mx-auto h-8 w-8 text-[var(--color-text-muted)]" />
          <p className="text-sm font-semibold text-[var(--color-text)]">{tStaff("emptyTitle")}</p>
          <p className="text-xs text-[var(--color-text-muted)]">{tStaff("emptyBody")}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((member) => (
            <div
              key={member.id}
              className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--color-text)]">
                    {member.firstName} {member.lastName}
                  </span>
                  <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text)]">
                    {member.isActive ? tStaff("statusActive") : tStaff("statusInactive")}
                  </span>
                </div>
                <p className="text-sm text-[var(--color-text-muted)]">
                  {member.designation}
                  {member.department ? ` · ${tStaff("departmentLabel")}: ${member.department}` : ""}
                  {member.employeeCode
                    ? ` · ${tStaff("employeeCodeLabel")}: ${member.employeeCode}`
                    : ""}
                </p>
                {(member.employmentType || member.joiningDate || member.notes) && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--color-text-muted)] pt-1">
                    {member.employmentType && (
                      <span>
                        {tStaff("employmentTypeLabel")}:{" "}
                        {formatEmploymentType(member.employmentType, tStaff)}
                      </span>
                    )}
                    {member.joiningDate && (
                      <span>
                        {tStaff("joiningDateLabel")}: {formatDisplayDate(member.joiningDate)}
                      </span>
                    )}
                    {member.notes && (
                      <span>
                        {tStaff("notesLabel")}: {member.notes}
                      </span>
                    )}
                  </div>
                )}
              </div>
              {canWrite && (
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11 gap-1.5"
                    onClick={() => openEdit(member)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {t("edit")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11 gap-1.5"
                    onClick={() => setDeleting(member)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t("delete")}
                  </Button>
                </div>
              )}
            </div>
          ))}

          {totalPages > 1 && (
            <div className="flex items-center justify-between gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={page <= 1}
                onClick={() => void setPage(Math.max(1, page - 1))}
              >
                {t("previousPage")}
              </Button>
              <span className="text-xs text-[var(--color-text-muted)]">
                {t("pageOf", { page, totalPages })}
              </span>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={page >= totalPages}
                onClick={() => void setPage(Math.min(totalPages, page + 1))}
              >
                {t("nextPage")}
              </Button>
            </div>
          )}
        </div>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? tStaff("editTitle") : tStaff("createTitle")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="staff-first-name">{tStaff("firstName")}</Label>
                <Input
                  id="staff-first-name"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="staff-last-name">{tStaff("lastName")}</Label>
                <Input
                  id="staff-last-name"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="staff-designation">{tStaff("designation")}</Label>
                <Input
                  id="staff-designation"
                  required
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="staff-department">{tStaff("department")}</Label>
                <Input
                  id="staff-department"
                  value={formDepartment}
                  onChange={(e) => setFormDepartment(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="staff-code">{tStaff("employeeCode")}</Label>
                <Input
                  id="staff-code"
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="staff-employment-type">{tStaff("employmentType")}</Label>
                <select
                  id="staff-employment-type"
                  value={employmentType}
                  onChange={(e) => setEmploymentType(e.target.value)}
                  className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
                >
                  <option value="">{tStaff("selectEmploymentType")}</option>
                  <option value="full_time">{tStaff("employmentTypeFullTime")}</option>
                  <option value="part_time">{tStaff("employmentTypePartTime")}</option>
                  <option value="contract">{tStaff("employmentTypeContract")}</option>
                  <option value="visiting">{tStaff("employmentTypeVisiting")}</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="staff-joining-date">{tStaff("joiningDate")}</Label>
                <Input
                  id="staff-joining-date"
                  type="date"
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-notes">{tStaff("notes")}</Label>
              <Input id="staff-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-sm text-[var(--color-text)]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
              />
              {tStaff("isActive")}
            </label>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setFormOpen(false)}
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

      <Dialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tStaff("deleteTitle")}</DialogTitle>
            <DialogDescription>
              {deleting
                ? tStaff("deleteBody", { name: `${deleting.firstName} ${deleting.lastName}` })
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setDeleting(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={submitting}
              onClick={() => void handleDelete()}
            >
              {t("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
