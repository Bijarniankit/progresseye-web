"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Camera, Link2, Pencil, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { useAppWorkspace } from "@/components/app/app-session-gate";
import {
  formatDisplayDate,
  formatEnrollmentStatus,
  formatStudentGender,
  formatStudentStatus,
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
import { useAcademicYear } from "@/lib/academic/academic-year-context";
import { useAcademicControllerListSections } from "@/lib/api/generated/endpoints/academic-structure/academic-structure";
import { attendanceControllerSetStudentDeviceCard } from "@/lib/api/generated/endpoints/attendance/attendance";
import {
  getPeopleControllerGetStudentQueryKey,
  peopleControllerConfirmPhotoUpload,
  peopleControllerCreateEnrollment,
  peopleControllerCreateGuardian,
  peopleControllerCreatePhotoUploadUrl,
  peopleControllerGetPhotoReadUrl,
  peopleControllerLinkGuardian,
  peopleControllerTransferEnrollmentSection,
  peopleControllerTransitionStudentStatus,
  peopleControllerUnlinkGuardian,
  peopleControllerUpdateStudent,
  usePeopleControllerGetStudent,
  usePeopleControllerListGuardians,
} from "@/lib/api/generated/endpoints/people-directory/people-directory";
import type {
  CreatePhotoUploadUrlDtoContentType,
  StudentDetailResponseDtoGender,
  StudentStatusTransitionDtoStatus,
} from "@/lib/api/generated/model";
import { cn } from "@/lib/utils";

type ProfileTab = "overview" | "guardians" | "enrollments" | "photo";

const ALLOWED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export function StudentProfileView({ studentId }: { studentId: string }) {
  const t = useTranslations("app.people");
  const tStudents = useTranslations("app.people.students");
  const tProf = useTranslations("app.people.profile");
  const queryClient = useQueryClient();
  const { effectivePermissions } = useAppWorkspace();
  const { years, selectedYearId } = useAcademicYear();

  const canRead = effectivePermissions.includes("people.student.read");
  const canWrite = effectivePermissions.includes("people.student.write");
  const canReadSections =
    effectivePermissions.includes("academic.class.read") ||
    effectivePermissions.includes("academic.year.manage");

  const [activeTab, setActiveTab] = React.useState<ProfileTab>("overview");
  const [bannerError, setBannerError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  // Ephemeral in-memory signed URL only — never persisted or logged
  const [signedPhotoUrl, setSignedPhotoUrl] = React.useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = React.useState(false);
  const [uploadingPhoto, setUploadingPhoto] = React.useState(false);

  // Dialog states
  const [editOpen, setEditOpen] = React.useState(false);
  const [editFirstName, setEditFirstName] = React.useState("");
  const [editLastName, setEditLastName] = React.useState("");
  const [editDob, setEditDob] = React.useState("");
  const [editGender, setEditGender] = React.useState<StudentDetailResponseDtoGender>("female");

  const [statusOpen, setStatusOpen] = React.useState(false);
  const [nextStatus, setNextStatus] = React.useState<StudentStatusTransitionDtoStatus>("active");

  const [deviceCardOpen, setDeviceCardOpen] = React.useState(false);
  const [deviceCardInput, setDeviceCardInput] = React.useState("");
  const [savedDeviceCardId, setSavedDeviceCardId] = React.useState<string | null | undefined>(
    undefined,
  );

  const [linkOpen, setLinkOpen] = React.useState(false);
  const [linkMode, setLinkMode] = React.useState<"existing" | "new">("existing");
  const [selectedGuardianId, setSelectedGuardianId] = React.useState("");
  const [newGuardianFirst, setNewGuardianFirst] = React.useState("");
  const [newGuardianLast, setNewGuardianLast] = React.useState("");
  const [newGuardianPhone, setNewGuardianPhone] = React.useState("");
  const [newGuardianEmail, setNewGuardianEmail] = React.useState("");
  const [linkRelationship, setLinkRelationship] = React.useState("mother");
  const [linkIsPrimary, setLinkIsPrimary] = React.useState(false);
  const [linkPortalAccess, setLinkPortalAccess] = React.useState(true);
  const [unlinkingGuardianId, setUnlinkingGuardianId] = React.useState<string | null>(null);

  const [enrollMode, setEnrollMode] = React.useState<"enroll" | "transfer" | null>(null);
  const [enrollYearId, setEnrollYearId] = React.useState("");
  const [enrollSectionId, setEnrollSectionId] = React.useState("");
  const [enrollRoll, setEnrollRoll] = React.useState("");

  const studentQuery = usePeopleControllerGetStudent(studentId, {
    query: { enabled: canRead && Boolean(studentId), retry: false },
  });

  const guardiansDirectoryQuery = usePeopleControllerListGuardians(
    { page: 1, limit: 50 },
    { query: { enabled: canRead && canWrite && linkOpen, retry: false } },
  );

  const sectionsQuery = useAcademicControllerListSections(
    enrollYearId || selectedYearId
      ? { academicYearId: enrollYearId || selectedYearId || undefined }
      : undefined,
    { query: { enabled: canRead && canReadSections, retry: false } },
  );

  const student = studentQuery.data;

  // Poll while photo is pending processing in worker
  React.useEffect(() => {
    if (student?.photoStatus !== "pending") return;
    const timer = setInterval(() => {
      void studentQuery.refetch();
    }, 2000);
    return () => clearInterval(timer);
  }, [student?.photoStatus, studentQuery]);

  // Clear signed URL whenever leaving Photo tab or on unmount
  React.useEffect(() => {
    if (activeTab !== "photo") {
      setSignedPhotoUrl(null);
    }
  }, [activeTab]);

  React.useEffect(() => {
    return () => {
      setSignedPhotoUrl(null);
    };
  }, []);

  const loadSignedPhotoUrl = React.useCallback(async () => {
    setPhotoLoading(true);
    setBannerError(null);
    try {
      const res = await peopleControllerGetPhotoReadUrl(studentId, { variant: "profile" });
      setSignedPhotoUrl(res.signedUrl);
    } catch (err) {
      setBannerError(mapPeopleError(err, t));
    } finally {
      setPhotoLoading(false);
    }
  }, [studentId, t]);

  React.useEffect(() => {
    if (
      activeTab === "photo" &&
      student?.photoStatus === "ready" &&
      !signedPhotoUrl &&
      !photoLoading
    ) {
      void loadSignedPhotoUrl();
    }
  }, [activeTab, student?.photoStatus, signedPhotoUrl, photoLoading, loadSignedPhotoUrl]);

  if (!canRead) {
    return (
      <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 text-sm text-[var(--color-text-muted)]">
        {tStudents("permissionMissing")}
      </div>
    );
  }

  if (studentQuery.isLoading) {
    return (
      <div className="space-y-4" role="status" aria-label={tProf("tabOverview")}>
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-44 w-full rounded-[var(--radius-xl)]" />
      </div>
    );
  }

  if (studentQuery.isError || !student) {
    return (
      <div className="space-y-4">
        <Link
          href="/people/students"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
        >
          <ArrowLeft className="h-4 w-4" />
          {tProf("backToStudents")}
        </Link>
        <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 space-y-2">
          <p className="text-sm font-semibold text-[var(--color-text)]">{tProf("notFoundTitle")}</p>
          <p className="text-xs text-[var(--color-text-muted)]">{tProf("notFoundBody")}</p>
        </div>
      </div>
    );
  }

  const refreshStudent = async () => {
    await queryClient.invalidateQueries({
      queryKey: getPeopleControllerGetStudentQueryKey(studentId),
    });
    await studentQuery.refetch();
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setBannerError(null);
    try {
      await peopleControllerUpdateStudent(studentId, {
        firstName: editFirstName.trim(),
        lastName: editLastName.trim(),
        dateOfBirth: editDob,
        gender: editGender,
      });
      setEditOpen(false);
      await refreshStudent();
    } catch (err) {
      setBannerError(mapPeopleError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setBannerError(null);
    try {
      await peopleControllerTransitionStudentStatus(studentId, { status: nextStatus });
      setStatusOpen(false);
      await refreshStudent();
    } catch (err) {
      setBannerError(mapPeopleError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLinkGuardian = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setBannerError(null);
    try {
      let guardianId = selectedGuardianId;
      if (linkMode === "new") {
        const created = await peopleControllerCreateGuardian({
          firstName: newGuardianFirst.trim(),
          lastName: newGuardianLast.trim(),
          phone: newGuardianPhone.trim(),
          email: newGuardianEmail.trim() || undefined,
        });
        guardianId = created.id;
      }
      await peopleControllerLinkGuardian(studentId, {
        guardianId,
        relationship: linkRelationship.trim(),
        isPrimary: linkIsPrimary,
        hasPortalAccess: linkPortalAccess,
      });
      setLinkOpen(false);
      await refreshStudent();
    } catch (err) {
      setBannerError(mapPeopleError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnlinkGuardian = async () => {
    if (!unlinkingGuardianId) return;
    setSubmitting(true);
    setBannerError(null);
    try {
      await peopleControllerUnlinkGuardian(studentId, unlinkingGuardianId);
      setUnlinkingGuardianId(null);
      await refreshStudent();
    } catch (err) {
      setBannerError(mapPeopleError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnrollmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollMode) return;
    setSubmitting(true);
    setBannerError(null);
    try {
      if (enrollMode === "transfer") {
        await peopleControllerTransferEnrollmentSection(studentId, {
          academicYearId: enrollYearId,
          toSectionId: enrollSectionId,
          rollNumber: enrollRoll ? Number.parseInt(enrollRoll, 10) : undefined,
        });
      } else {
        await peopleControllerCreateEnrollment(studentId, {
          academicYearId: enrollYearId,
          sectionId: enrollSectionId,
          rollNumber: enrollRoll ? Number.parseInt(enrollRoll, 10) : undefined,
        });
      }
      setEnrollMode(null);
      await refreshStudent();
    } catch (err) {
      setBannerError(mapPeopleError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_PHOTO_TYPES.includes(file.type as CreatePhotoUploadUrlDtoContentType)) {
      setBannerError(tProf("photoInvalidType"));
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setBannerError(tProf("photoTooLarge"));
      return;
    }
    setUploadingPhoto(true);
    setBannerError(null);
    setSignedPhotoUrl(null);
    try {
      const presigned = await peopleControllerCreatePhotoUploadUrl(studentId, {
        contentType: file.type as CreatePhotoUploadUrlDtoContentType,
      });
      const formData = new FormData();
      for (const [k, v] of Object.entries(presigned.fields)) {
        formData.append(k, String(v));
      }
      formData.append("file", file);
      const uploadRes = await fetch(presigned.url, {
        method: "POST",
        body: formData,
      });
      if (!uploadRes.ok) {
        setBannerError(tProf("photoUploadFailed"));
        return;
      }
      await peopleControllerConfirmPhotoUpload(studentId, { intentId: presigned.intentId });
      await refreshStudent();
    } catch (err) {
      setBannerError(mapPeopleError(err, t));
    } finally {
      setUploadingPhoto(false);
      e.target.value = "";
    }
  };

  const tabs: Array<{ id: ProfileTab; label: string }> = [
    { id: "overview", label: tProf("tabOverview") },
    { id: "guardians", label: tProf("tabGuardians") },
    { id: "enrollments", label: tProf("tabEnrollments") },
    { id: "photo", label: tProf("tabPhoto") },
  ];

  const sections = sectionsQuery.data ?? [];
  const guardiansDirectory = guardiansDirectoryQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <Link
            href="/people/students"
            className="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {tProf("backToStudents")}
          </Link>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--color-text)]">
            {student.firstName} {student.lastName}
          </h1>
          <p className="text-xs text-[var(--color-text-muted)]">
            {tProf("admissionNumber")}: {student.admissionNumber}
          </p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-1.5"
              onClick={() => {
                setEditFirstName(student.firstName);
                setEditLastName(student.lastName);
                setEditDob(student.dateOfBirth.slice(0, 10));
                setEditGender(student.gender);
                setEditOpen(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
              {tProf("editProfile")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                setNextStatus(student.status);
                setStatusOpen(true);
              }}
            >
              {tProf("changeStatus")}
            </Button>
          </div>
        )}
      </div>

      <PeopleErrorAlert message={bannerError} />

      <div
        role="tablist"
        aria-label={tProf("tabOverview")}
        className="flex gap-1 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-1"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "min-h-11 flex-1 min-w-0 rounded-[var(--radius-md)] px-1.5 sm:px-4 text-xs sm:text-sm font-medium whitespace-nowrap transition-colors",
              activeTab === tab.id
                ? "bg-[var(--color-brand)] text-[var(--color-brand-foreground)]"
                : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "overview" && (
        <div
          role="tabpanel"
          className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-5 grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <div>
            <p className="text-xs text-[var(--color-text-muted)]">{tProf("admissionNumber")}</p>
            <p className="text-sm font-medium text-[var(--color-text)]">
              {student.admissionNumber}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--color-text-muted)]">{tProf("dateOfBirth")}</p>
            <p className="text-sm font-medium text-[var(--color-text)]">
              {formatDisplayDate(student.dateOfBirth)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--color-text-muted)]">{tProf("gender")}</p>
            <p className="text-sm font-medium text-[var(--color-text)]">
              {formatStudentGender(student.gender, tStudents)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--color-text-muted)]">{tProf("status")}</p>
            <p className="text-sm font-medium text-[var(--color-text)]">
              {formatStudentStatus(student.status, tStudents)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--color-text-muted)]">{tProf("currentSection")}</p>
            <p className="text-sm font-medium text-[var(--color-text)]">
              {student.currentEnrollment?.sectionDisplayName ?? "—"}
            </p>
          </div>
          {canWrite && (
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border)] pt-4">
              <div>
                <p className="text-xs text-[var(--color-text-muted)]">{tProf("deviceCardId")}</p>
                <p className="text-sm font-medium text-[var(--color-text)] font-mono">
                  {savedDeviceCardId === undefined
                    ? tProf("deviceCardUnassigned")
                    : savedDeviceCardId || tProf("deviceCardUnassigned")}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => {
                    setDeviceCardInput(savedDeviceCardId ?? "");
                    setDeviceCardOpen(true);
                  }}
                >
                  {tProf("setDeviceCard")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={submitting}
                  onClick={async () => {
                    setBannerError(null);
                    setSubmitting(true);
                    try {
                      const res = await attendanceControllerSetStudentDeviceCard(student.id, {
                        deviceCardId: null,
                      });
                      const nextCardId = Array.isArray(res.deviceCardId)
                        ? (res.deviceCardId[0] ?? null)
                        : (res.deviceCardId ?? null);
                      setSavedDeviceCardId(nextCardId);
                    } catch (err) {
                      setBannerError(mapPeopleError(err, t));
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                >
                  {tProf("clearDeviceCard")}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === "guardians" && (
        <div role="tabpanel" className="space-y-4">
          {canWrite && (
            <div className="flex justify-end">
              <Button
                type="button"
                className="min-h-11 gap-1.5"
                onClick={() => {
                  setLinkMode("existing");
                  setSelectedGuardianId("");
                  setNewGuardianFirst("");
                  setNewGuardianLast("");
                  setNewGuardianPhone("");
                  setNewGuardianEmail("");
                  setLinkRelationship("mother");
                  setLinkIsPrimary(false);
                  setLinkPortalAccess(true);
                  setLinkOpen(true);
                }}
              >
                <Link2 className="h-4 w-4" />
                {tProf("linkGuardian")}
              </Button>
            </div>
          )}

          {student.guardians.length === 0 ? (
            <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 text-sm text-[var(--color-text-muted)]">
              {tProf("guardiansEmpty")}
            </div>
          ) : (
            <div className="space-y-3">
              {student.guardians.map((g) => (
                <div
                  key={g.id}
                  className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--color-text)]">
                        {g.firstName} {g.lastName}
                      </span>
                      <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-0.5 text-xs text-[var(--color-text-muted)]">
                        {g.relationship}
                      </span>
                      {g.isPrimary && (
                        <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-0.5 text-xs font-medium text-[var(--color-text)]">
                          {tProf("primaryBadge")}
                        </span>
                      )}
                      {g.hasPortalAccess && (
                        <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-0.5 text-xs text-[var(--color-text-muted)]">
                          {tProf("portalBadge")}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      {g.phone || g.email
                        ? [g.phone, g.email].filter(Boolean).join(" · ")
                        : tProf("contactRestricted")}
                    </p>
                  </div>
                  {canWrite && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11 gap-1.5 shrink-0"
                      onClick={() => setUnlinkingGuardianId(g.guardianId)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {tProf("unlinkGuardian")}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "enrollments" && (
        <div role="tabpanel" className="space-y-4">
          {canWrite && (
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => {
                  setEnrollYearId(selectedYearId || years[0]?.id || "");
                  setEnrollSectionId(sections[0]?.id || "");
                  setEnrollRoll("");
                  setEnrollMode("enroll");
                }}
              >
                {tProf("enrollButton")}
              </Button>
              <Button
                type="button"
                className="min-h-11"
                onClick={() => {
                  setEnrollYearId(selectedYearId || years[0]?.id || "");
                  setEnrollSectionId(sections[0]?.id || "");
                  setEnrollRoll("");
                  setEnrollMode("transfer");
                }}
              >
                {tProf("transferButton")}
              </Button>
            </div>
          )}
          {student.enrollments.length === 0 ? (
            <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 text-sm text-[var(--color-text-muted)]">
              {tProf("enrollmentsEmpty")}
            </div>
          ) : (
            <div className="space-y-3">
              {student.enrollments.map((enr) => (
                <div
                  key={enr.id}
                  className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-sm font-semibold text-[var(--color-text)]">
                      {enr.academicYearName} · {enr.sectionDisplayName}
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      {tProf("enrolledAt")}: {formatDisplayDate(enr.enrolledAt)}
                      {enr.endedAt
                        ? ` · ${tProf("endedAt")}: ${formatDisplayDate(enr.endedAt)}`
                        : ""}
                      {enr.rollNumber != null
                        ? ` · ${tStudents("rollLabel", { roll: enr.rollNumber })}`
                        : ""}
                    </p>
                  </div>
                  <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text)]">
                    {formatEnrollmentStatus(enr.status, tProf)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "photo" && (
        <div
          role="tabpanel"
          className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-[var(--color-text)]">
              <Camera className="h-4 w-4 text-[var(--color-text-muted)]" />
              <span>
                {student.photoStatus === "pending"
                  ? tProf("photoStatusProcessing")
                  : student.photoStatus === "ready"
                    ? tProf("photoStatusReady")
                    : student.photoStatus === "failed"
                      ? tProf("photoStatusFailed")
                      : tProf("photoStatusNone")}
              </span>
            </div>
            {student.photoStatus === "ready" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 gap-1.5"
                disabled={photoLoading}
                onClick={() => void loadSignedPhotoUrl()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {tProf("photoRefreshUrl")}
              </Button>
            )}
          </div>

          {student.photoStatus === "pending" && (
            <div
              role="status"
              aria-label={tProf("photoStatusProcessing")}
              className="flex items-center gap-3"
            >
              <Skeleton className="h-32 w-32 rounded-[var(--radius-lg)]" />
            </div>
          )}

          {student.photoStatus === "ready" && signedPhotoUrl && (
            <div className="flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={signedPhotoUrl}
                alt={`${student.firstName} ${student.lastName}`}
                className="h-32 w-32 rounded-[var(--radius-lg)] object-cover border border-[var(--color-border)]"
                referrerPolicy="no-referrer"
              />
            </div>
          )}

          {canWrite && (
            <div className="space-y-2 border-t border-[var(--color-border)] pt-4">
              <Label htmlFor="student-photo-input">{tProf("photoSelectLabel")}</Label>
              <Input
                id="student-photo-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploadingPhoto}
                onChange={(e) => void handlePhotoSelect(e)}
                className="min-h-11"
              />
            </div>
          )}
        </div>
      )}

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tProf("editProfileTitle")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleEditSave} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-stu-first">{tStudents("firstName")}</Label>
                <Input
                  id="edit-stu-first"
                  required
                  value={editFirstName}
                  onChange={(e) => setEditFirstName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-stu-last">{tStudents("lastName")}</Label>
                <Input
                  id="edit-stu-last"
                  required
                  value={editLastName}
                  onChange={(e) => setEditLastName(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-stu-dob">{tStudents("dateOfBirth")}</Label>
                <Input
                  id="edit-stu-dob"
                  type="date"
                  required
                  value={editDob}
                  onChange={(e) => setEditDob(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-stu-gender">{tStudents("gender")}</Label>
                <select
                  id="edit-stu-gender"
                  value={editGender}
                  onChange={(e) => setEditGender(e.target.value as StudentDetailResponseDtoGender)}
                  className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
                >
                  <option value="female">{tStudents("genderFemale")}</option>
                  <option value="male">{tStudents("genderMale")}</option>
                  <option value="other">{tStudents("genderOther")}</option>
                </select>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setEditOpen(false)}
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

      <Dialog open={statusOpen} onOpenChange={setStatusOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tProf("changeStatusTitle")}</DialogTitle>
            <DialogDescription>{tProf("statusWarningWithdrawn")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleStatusSave} className="space-y-4">
            <select
              aria-label={tProf("status")}
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value as StudentStatusTransitionDtoStatus)}
              className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
            >
              <option value="applied">{tStudents("statusApplied")}</option>
              <option value="active">{tStudents("statusActive")}</option>
              <option value="transferred">{tStudents("statusTransferred")}</option>
              <option value="graduated">{tStudents("statusGraduated")}</option>
              <option value="withdrawn">{tStudents("statusWithdrawn")}</option>
            </select>
            {nextStatus === "withdrawn" && (
              <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-badge-warning-border)] bg-[var(--color-badge-warning-bg)] p-3 text-xs text-[var(--color-badge-warning-text)]">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{tProf("statusWarningWithdrawn")}</span>
              </div>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setStatusOpen(false)}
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

      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tProf("linkGuardianTitle")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleLinkGuardian} className="space-y-4">
            <div className="flex gap-2">
              <Button
                type="button"
                variant={linkMode === "existing" ? "default" : "outline"}
                className="min-h-11 flex-1"
                onClick={() => setLinkMode("existing")}
              >
                {tProf("linkModeExisting")}
              </Button>
              <Button
                type="button"
                variant={linkMode === "new" ? "default" : "outline"}
                className="min-h-11 flex-1"
                onClick={() => setLinkMode("new")}
              >
                {tProf("linkModeNew")}
              </Button>
            </div>

            {linkMode === "existing" ? (
              <div className="space-y-1.5">
                <Label htmlFor="existing-guardian-select">{tProf("selectGuardian")}</Label>
                <select
                  id="existing-guardian-select"
                  required
                  value={selectedGuardianId}
                  onChange={(e) => setSelectedGuardianId(e.target.value)}
                  className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
                >
                  <option value="">{tProf("selectGuardian")}</option>
                  {guardiansDirectory.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.firstName} {g.lastName}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="ng-first">{tStudents("guardianFirstName")}</Label>
                    <Input
                      id="ng-first"
                      required
                      value={newGuardianFirst}
                      onChange={(e) => setNewGuardianFirst(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ng-last">{tStudents("guardianLastName")}</Label>
                    <Input
                      id="ng-last"
                      required
                      value={newGuardianLast}
                      onChange={(e) => setNewGuardianLast(e.target.value)}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="ng-phone">{tStudents("guardianPhone")}</Label>
                    <Input
                      id="ng-phone"
                      required
                      value={newGuardianPhone}
                      onChange={(e) => setNewGuardianPhone(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ng-email">{tStudents("guardianEmail")}</Label>
                    <Input
                      id="ng-email"
                      type="email"
                      value={newGuardianEmail}
                      onChange={(e) => setNewGuardianEmail(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="link-rel">{tProf("relationship")}</Label>
              <Input
                id="link-rel"
                required
                value={linkRelationship}
                onChange={(e) => setLinkRelationship(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap gap-4 text-sm text-[var(--color-text)]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={linkIsPrimary}
                  onChange={(e) => setLinkIsPrimary(e.target.checked)}
                />
                {tProf("isPrimary")}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={linkPortalAccess}
                  onChange={(e) => setLinkPortalAccess(e.target.checked)}
                />
                {tProf("hasPortalAccess")}
              </label>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setLinkOpen(false)}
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

      <Dialog
        open={Boolean(unlinkingGuardianId)}
        onOpenChange={(open) => !open && setUnlinkingGuardianId(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tProf("unlinkTitle")}</DialogTitle>
            <DialogDescription>{tProf("unlinkBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setUnlinkingGuardianId(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={submitting}
              onClick={() => void handleUnlinkGuardian()}
            >
              {tProf("unlinkGuardian")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(enrollMode)} onOpenChange={(open) => !open && setEnrollMode(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {enrollMode === "transfer" ? tProf("transferTitle") : tProf("enrollTitle")}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleEnrollmentSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="enr-year">{tStudents("academicYear")}</Label>
              <select
                id="enr-year"
                required
                value={enrollYearId}
                onChange={(e) => setEnrollYearId(e.target.value)}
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
              <Label htmlFor="enr-section">{tStudents("section")}</Label>
              <select
                id="enr-section"
                required
                value={enrollSectionId}
                onChange={(e) => setEnrollSectionId(e.target.value)}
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
              <Label htmlFor="enr-roll">{tStudents("rollNumber")}</Label>
              <Input
                id="enr-roll"
                type="number"
                min={1}
                value={enrollRoll}
                onChange={(e) => setEnrollRoll(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setEnrollMode(null)}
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

      <Dialog open={deviceCardOpen} onOpenChange={setDeviceCardOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tProf("deviceCardDialogTitle")}</DialogTitle>
            <DialogDescription>{tProf("deviceCardDialogBody")}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBannerError(null);
              setSubmitting(true);
              try {
                const trimmed = deviceCardInput.trim();
                const res = await attendanceControllerSetStudentDeviceCard(student.id, {
                  deviceCardId: trimmed ? trimmed : null,
                });
                const nextCardId = Array.isArray(res.deviceCardId)
                  ? (res.deviceCardId[0] ?? null)
                  : (res.deviceCardId ?? null);
                setSavedDeviceCardId(nextCardId);
                setDeviceCardOpen(false);
              } catch (err) {
                setBannerError(mapPeopleError(err, t));
              } finally {
                setSubmitting(false);
              }
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="student-device-card-input">{tProf("deviceCardId")}</Label>
              <Input
                id="student-device-card-input"
                value={deviceCardInput}
                onChange={(e) => setDeviceCardInput(e.target.value)}
                placeholder="CARD-1001"
                maxLength={64}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setDeviceCardOpen(false)}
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
    </div>
  );
}
