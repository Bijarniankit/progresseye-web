"use client";

import { useQueryClient } from "@tanstack/react-query";
import { GraduationCap, Plus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { parseAsInteger, parseAsString, useQueryState } from "nuqs";
import * as React from "react";
import { useAppWorkspace } from "@/components/app/app-session-gate";
import {
  formatDisplayDate,
  mapPeopleError,
  PeopleErrorAlert,
} from "@/components/people/people-shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAcademicYear } from "@/lib/academic/academic-year-context";
import { useAcademicControllerListSections } from "@/lib/api/generated/endpoints/academic-structure/academic-structure";
import {
  getPeopleControllerListStudentsQueryKey,
  peopleControllerCreateStudent,
  usePeopleControllerListStudents,
} from "@/lib/api/generated/endpoints/people-directory/people-directory";
import type {
  CreateStudentDtoGender,
  CreateStudentDtoStatus,
  PeopleControllerListStudentsStatus,
} from "@/lib/api/generated/model";

const PAGE_LIMIT = 20;

const STUDENT_STATUS_KEYS = ["applied", "active", "transferred", "graduated", "withdrawn"] as const;

export function StudentsDirectoryView() {
  const t = useTranslations("app.people");
  const tStudents = useTranslations("app.people.students");
  const queryClient = useQueryClient();
  const { effectivePermissions } = useAppWorkspace();
  const { years, selectedYearId } = useAcademicYear();

  const canRead = effectivePermissions.includes("people.student.read");
  const canWrite = effectivePermissions.includes("people.student.write");
  const canReadSections =
    effectivePermissions.includes("academic.class.read") ||
    effectivePermissions.includes("academic.year.manage");

  const [q, setQ] = useQueryState("q", parseAsString.withDefault(""));
  const [statusFilter, setStatusFilter] = useQueryState("status", parseAsString.withDefault(""));
  const [sectionFilter, setSectionFilter] = useQueryState(
    "sectionId",
    parseAsString.withDefault(""),
  );
  const [page, setPage] = useQueryState("page", parseAsInteger.withDefault(1));

  const sectionsQuery = useAcademicControllerListSections(
    selectedYearId ? { academicYearId: selectedYearId } : undefined,
    { query: { enabled: canRead && canReadSections, retry: false } },
  );

  const listParams = {
    page,
    limit: PAGE_LIMIT,
    search: q.trim() || undefined,
    academicYearId: selectedYearId || undefined,
    sectionId: sectionFilter || undefined,
    status: (statusFilter || undefined) as PeopleControllerListStudentsStatus | undefined,
  };

  const studentsQuery = usePeopleControllerListStudents(listParams, {
    query: { enabled: canRead, retry: false },
  });

  const [bannerError, setBannerError] = React.useState<string | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [dateOfBirth, setDateOfBirth] = React.useState("");
  const [gender, setGender] = React.useState<CreateStudentDtoGender>("female");
  const [academicYearId, setAcademicYearId] = React.useState("");
  const [sectionId, setSectionId] = React.useState("");
  const [rollNumber, setRollNumber] = React.useState("");
  const [initialStatus, setInitialStatus] = React.useState<CreateStudentDtoStatus>("active");
  const [guardianFirstName, setGuardianFirstName] = React.useState("");
  const [guardianLastName, setGuardianLastName] = React.useState("");
  const [guardianPhone, setGuardianPhone] = React.useState("");
  const [guardianRelationship, setGuardianRelationship] = React.useState("mother");
  const [guardianEmail, setGuardianEmail] = React.useState("");

  React.useEffect(() => {
    if (selectedYearId && !academicYearId) {
      setAcademicYearId(selectedYearId);
    }
  }, [selectedYearId, academicYearId]);

  if (!canRead) {
    return (
      <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 text-sm text-[var(--color-text-muted)]">
        {tStudents("permissionMissing")}
      </div>
    );
  }

  const sections = sectionsQuery.data ?? [];

  const statusLabel = (s: string) => {
    switch (s) {
      case "applied":
        return tStudents("statusApplied");
      case "active":
        return tStudents("statusActive");
      case "transferred":
        return tStudents("statusTransferred");
      case "graduated":
        return tStudents("statusGraduated");
      case "withdrawn":
        return tStudents("statusWithdrawn");
      default:
        return s;
    }
  };

  const openCreate = () => {
    setFirstName("");
    setLastName("");
    setDateOfBirth("");
    setGender("female");
    setAcademicYearId(selectedYearId || years[0]?.id || "");
    setSectionId(sections[0]?.id || "");
    setRollNumber("");
    setInitialStatus("active");
    setGuardianFirstName("");
    setGuardianLastName("");
    setGuardianPhone("");
    setGuardianRelationship("mother");
    setGuardianEmail("");
    setBannerError(null);
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setBannerError(null);
    try {
      await peopleControllerCreateStudent({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        dateOfBirth,
        gender,
        status: initialStatus,
        academicYearId,
        sectionId,
        rollNumber: rollNumber ? Number.parseInt(rollNumber, 10) : undefined,
        guardian: {
          firstName: guardianFirstName.trim(),
          lastName: guardianLastName.trim(),
          phone: guardianPhone.trim(),
          relationship: guardianRelationship.trim(),
          email: guardianEmail.trim() || undefined,
        },
      });
      setCreateOpen(false);
      await queryClient.invalidateQueries({
        queryKey: getPeopleControllerListStudentsQueryKey(listParams),
      });
      await studentsQuery.refetch();
    } catch (err) {
      setBannerError(mapPeopleError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const items = studentsQuery.data?.items ?? [];
  const total = studentsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--color-text)]">
            {tStudents("title")}
          </h1>
          <p className="text-sm text-[var(--color-text-muted)]">
            {tStudents("subtitle")} · {tStudents("totalLabel", { count: total })}
          </p>
        </div>
        {canWrite && (
          <Button type="button" className="min-h-11 gap-2" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            {tStudents("addButton")}
          </Button>
        )}
      </div>

      <PeopleErrorAlert
        message={
          bannerError ?? (studentsQuery.isError ? mapPeopleError(studentsQuery.error, t) : null)
        }
        onRetry={studentsQuery.isError ? () => void studentsQuery.refetch() : undefined}
        retryLabel={t("retry")}
      />

      <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4">
        <Input
          aria-label={tStudents("searchPlaceholder")}
          placeholder={tStudents("searchPlaceholder")}
          value={q}
          onChange={(e) => {
            void setQ(e.target.value || null);
            void setPage(1);
          }}
          className="min-h-11 w-full sm:w-64"
        />
        <select
          aria-label={tStudents("allStatuses")}
          value={statusFilter}
          onChange={(e) => {
            void setStatusFilter(e.target.value || null);
            void setPage(1);
          }}
          className="min-h-11 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
        >
          <option value="">{tStudents("allStatuses")}</option>
          {STUDENT_STATUS_KEYS.map((s) => (
            <option key={s} value={s}>
              {statusLabel(s)}
            </option>
          ))}
        </select>
        {sections.length > 0 && (
          <select
            aria-label={tStudents("allSections")}
            value={sectionFilter}
            onChange={(e) => {
              void setSectionFilter(e.target.value || null);
              void setPage(1);
            }}
            className="min-h-11 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
          >
            <option value="">{tStudents("allSections")}</option>
            {sections.map((sec) => (
              <option key={sec.id} value={sec.id}>
                {sec.displayName}
              </option>
            ))}
          </select>
        )}
        {(q || statusFilter || sectionFilter) && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              void setQ(null);
              void setStatusFilter(null);
              void setSectionFilter(null);
              void setPage(1);
            }}
          >
            {tStudents("clearFilters")}
          </Button>
        )}
      </div>

      {studentsQuery.isLoading ? (
        <div className="space-y-3" role="status" aria-label={tStudents("title")}>
          <Skeleton className="h-24 w-full rounded-[var(--radius-xl)]" />
          <Skeleton className="h-24 w-full rounded-[var(--radius-xl)]" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-8 text-center space-y-2">
          <GraduationCap className="mx-auto h-8 w-8 text-[var(--color-text-muted)]" />
          <p className="text-sm font-semibold text-[var(--color-text)]">
            {tStudents("emptyTitle")}
          </p>
          <p className="text-xs text-[var(--color-text-muted)]">{tStudents("emptyBody")}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((student) => (
            <div
              key={student.id}
              className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--color-text)]">
                    {student.firstName} {student.lastName}
                  </span>
                  <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text)]">
                    {statusLabel(student.status)}
                  </span>
                </div>
                <p className="text-xs text-[var(--color-text-muted)]">
                  {tStudents("admissionNumberLabel")}: {student.admissionNumber} ·{" "}
                  {formatDisplayDate(student.dateOfBirth)}
                  {student.currentEnrollment
                    ? ` · ${tStudents("sectionLabel")}: ${student.currentEnrollment.sectionDisplayName}`
                    : ""}
                  {student.currentEnrollment?.rollNumber != null
                    ? ` · ${tStudents("rollLabel", { roll: student.currentEnrollment.rollNumber })}`
                    : ""}
                </p>
              </div>
              <Link
                href={`/people/students/${student.id}`}
                className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm font-medium text-[var(--color-text)] hover:bg-[var(--color-surface-muted)] shrink-0"
              >
                {tStudents("viewProfile")}
              </Link>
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

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{tStudents("createTitle")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="stu-first-name">{tStudents("firstName")}</Label>
                <Input
                  id="stu-first-name"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stu-last-name">{tStudents("lastName")}</Label>
                <Input
                  id="stu-last-name"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="stu-dob">{tStudents("dateOfBirth")}</Label>
                <Input
                  id="stu-dob"
                  type="date"
                  required
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stu-gender">{tStudents("gender")}</Label>
                <select
                  id="stu-gender"
                  value={gender}
                  onChange={(e) => setGender(e.target.value as CreateStudentDtoGender)}
                  className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
                >
                  <option value="female">{tStudents("genderFemale")}</option>
                  <option value="male">{tStudents("genderMale")}</option>
                  <option value="other">{tStudents("genderOther")}</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stu-status">{tStudents("initialStatus")}</Label>
                <select
                  id="stu-status"
                  value={initialStatus}
                  onChange={(e) => setInitialStatus(e.target.value as CreateStudentDtoStatus)}
                  className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
                >
                  <option value="active">{tStudents("statusActive")}</option>
                  <option value="applied">{tStudents("statusApplied")}</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="stu-year">{tStudents("academicYear")}</Label>
                <select
                  id="stu-year"
                  required
                  value={academicYearId}
                  onChange={(e) => setAcademicYearId(e.target.value)}
                  className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
                >
                  {years.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stu-section">{tStudents("section")}</Label>
                <select
                  id="stu-section"
                  required
                  value={sectionId}
                  onChange={(e) => setSectionId(e.target.value)}
                  className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
                >
                  {sections.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stu-roll">{tStudents("rollNumber")}</Label>
                <Input
                  id="stu-roll"
                  type="number"
                  min={1}
                  value={rollNumber}
                  onChange={(e) => setRollNumber(e.target.value)}
                />
              </div>
            </div>

            <div className="border-t border-[var(--color-border)] pt-3 space-y-3">
              <p className="text-sm font-semibold text-[var(--color-text)]">
                {tStudents("guardianSectionTitle")}
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="g-first-name">{tStudents("guardianFirstName")}</Label>
                  <Input
                    id="g-first-name"
                    required
                    value={guardianFirstName}
                    onChange={(e) => setGuardianFirstName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="g-last-name">{tStudents("guardianLastName")}</Label>
                  <Input
                    id="g-last-name"
                    required
                    value={guardianLastName}
                    onChange={(e) => setGuardianLastName(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="g-phone">{tStudents("guardianPhone")}</Label>
                  <Input
                    id="g-phone"
                    required
                    value={guardianPhone}
                    onChange={(e) => setGuardianPhone(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="g-relationship">{tStudents("guardianRelationship")}</Label>
                  <Input
                    id="g-relationship"
                    required
                    value={guardianRelationship}
                    onChange={(e) => setGuardianRelationship(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="g-email">{tStudents("guardianEmail")}</Label>
                  <Input
                    id="g-email"
                    type="email"
                    value={guardianEmail}
                    onChange={(e) => setGuardianEmail(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setCreateOpen(false)}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" className="min-h-11" disabled={submitting}>
                {submitting ? t("saving") : t("create")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
