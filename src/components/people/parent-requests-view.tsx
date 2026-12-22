"use client";

import { useQueryClient } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { useAppWorkspace } from "@/components/app/app-session-gate";
import {
  formatDisplayDate,
  mapPeopleError,
  PeopleErrorAlert,
} from "@/components/people/people-shared";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getPeopleControllerListParentConnectionRequestsQueryKey,
  peopleControllerReviewParentConnectionRequest,
  usePeopleControllerListParentConnectionRequests,
} from "@/lib/api/generated/endpoints/people-directory/people-directory";

export function ParentRequestsReviewView() {
  const t = useTranslations("app.people");
  const tReq = useTranslations("app.people.parentRequests");
  const queryClient = useQueryClient();
  const { effectivePermissions } = useAppWorkspace();

  const canReview = effectivePermissions.includes("people.student.write");
  const requestsQuery = usePeopleControllerListParentConnectionRequests({
    query: { enabled: canReview, retry: false },
  });

  const [bannerError, setBannerError] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  if (!canReview) {
    return (
      <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 text-sm text-[var(--color-text-muted)]">
        {tReq("permissionMissing")}
      </div>
    );
  }

  const handleDecision = async (id: string, decision: "approve" | "reject") => {
    setBusyId(id);
    setBannerError(null);
    try {
      await peopleControllerReviewParentConnectionRequest(id, { decision });
      await queryClient.invalidateQueries({
        queryKey: getPeopleControllerListParentConnectionRequestsQueryKey(),
      });
      await requestsQuery.refetch();
    } catch (err) {
      setBannerError(mapPeopleError(err, t));
    } finally {
      setBusyId(null);
    }
  };

  const items = requestsQuery.data ?? [];

  const statusLabel = (s: string) => {
    if (s === "approved") return tReq("statusApproved");
    if (s === "rejected") return tReq("statusRejected");
    return tReq("statusPending");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[var(--color-text)]">
          {tReq("title")}
        </h1>
        <p className="text-sm text-[var(--color-text-muted)]">{tReq("subtitle")}</p>
      </div>

      <PeopleErrorAlert
        message={
          bannerError ?? (requestsQuery.isError ? mapPeopleError(requestsQuery.error, t) : null)
        }
        onRetry={requestsQuery.isError ? () => void requestsQuery.refetch() : undefined}
        retryLabel={t("retry")}
      />

      {requestsQuery.isLoading ? (
        <div className="space-y-3" role="status" aria-label={tReq("title")}>
          <Skeleton className="h-24 w-full rounded-[var(--radius-xl)]" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-8 text-center space-y-2">
          <UserPlus className="mx-auto h-8 w-8 text-[var(--color-text-muted)]" />
          <p className="text-sm font-semibold text-[var(--color-text)]">{tReq("emptyTitle")}</p>
          <p className="text-xs text-[var(--color-text-muted)]">{tReq("emptyBody")}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((req) => (
            <div
              key={req.id}
              className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--color-text)]">
                    {tReq("submittedAdmission")}: {req.submittedAdmissionNumber}
                  </span>
                  <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text)]">
                    {statusLabel(req.status)}
                  </span>
                  <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text-muted)]">
                    {req.matchedStudentId ? tReq("matched") : tReq("unmatched")}
                  </span>
                </div>
                <p className="text-xs text-[var(--color-text-muted)]">
                  {tReq("submittedDob")}: {formatDisplayDate(req.submittedDateOfBirth)} ·{" "}
                  {tReq("relationship")}: {req.relationship}
                </p>
              </div>
              {req.status === "pending" && (
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-11"
                    disabled={busyId === req.id || !req.matchedStudentId}
                    onClick={() => void handleDecision(req.id, "approve")}
                  >
                    {tReq("approve")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    disabled={busyId === req.id}
                    onClick={() => void handleDecision(req.id, "reject")}
                  >
                    {tReq("reject")}
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
