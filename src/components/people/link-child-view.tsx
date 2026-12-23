"use client";

import { CheckCircle2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { useAppWorkspace } from "@/components/app/app-session-gate";
import { mapPeopleError, PeopleErrorAlert } from "@/components/people/people-shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { peopleControllerSubmitParentConnectionRequest } from "@/lib/api/generated/endpoints/people-directory/people-directory";

export function LinkChildView() {
  const t = useTranslations("app.people");
  const tLink = useTranslations("app.people.linkChild");
  const { actorRoles } = useAppWorkspace();
  const isParent = actorRoles.includes("parent");

  const [admissionNumber, setAdmissionNumber] = React.useState("");
  const [dateOfBirth, setDateOfBirth] = React.useState("");
  const [relationship, setRelationship] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [submitted, setSubmitted] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  if (!isParent) {
    return (
      <div className="mx-auto max-w-lg rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 space-y-2">
        <h1 className="text-base font-semibold text-[var(--color-text)]">
          {tLink("parentOnlyTitle")}
        </h1>
        <p className="text-sm text-[var(--color-text-muted)]">{tLink("parentOnlyBody")}</p>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    setSubmitted(false);
    try {
      await peopleControllerSubmitParentConnectionRequest({
        admissionNumber: admissionNumber.trim(),
        dateOfBirth,
        relationship: relationship.trim(),
      });
      setSubmitted(true);
      setAdmissionNumber("");
      setDateOfBirth("");
      setRelationship("");
    } catch (err) {
      setErrorMessage(mapPeopleError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[var(--color-text)]">
          {tLink("title")}
        </h1>
        <p className="text-sm text-[var(--color-text-muted)]">{tLink("subtitle")}</p>
      </div>

      <PeopleErrorAlert message={errorMessage} />

      {submitted && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 text-sm text-[var(--color-text)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[var(--color-status-success)]" />
          <span>{tLink("submittedMessage")}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-5"
      >
        <div className="space-y-1.5">
          <Label htmlFor="link-admission">{tLink("admissionNumber")}</Label>
          <Input
            id="link-admission"
            required
            value={admissionNumber}
            onChange={(e) => setAdmissionNumber(e.target.value)}
            className="min-h-11"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="link-dob">{tLink("dateOfBirth")}</Label>
          <Input
            id="link-dob"
            type="date"
            required
            value={dateOfBirth}
            onChange={(e) => setDateOfBirth(e.target.value)}
            className="min-h-11"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="link-rel">{tLink("relationship")}</Label>
          <select
            id="link-rel"
            required
            value={relationship}
            onChange={(e) => setRelationship(e.target.value)}
            className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
          >
            <option value="">{tLink("selectRelationship")}</option>
            <option value="mother">{tLink("relationshipMother")}</option>
            <option value="father">{tLink("relationshipFather")}</option>
            <option value="guardian">{tLink("relationshipGuardian")}</option>
            <option value="other">{tLink("relationshipOther")}</option>
          </select>
        </div>
        <Button type="submit" className="min-h-11 w-full sm:w-auto" disabled={submitting}>
          {submitting ? tLink("submitting") : tLink("submit")}
        </Button>
      </form>
    </div>
  );
}
