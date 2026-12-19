"use client";

import { useSearchParams } from "next/navigation";
import * as React from "react";
import { PlatformFirstLoginForm } from "@/components/platform/platform-first-login-form";
import { PlatformLoginForm } from "@/components/platform/platform-login-form";
import { PlatformSchoolsWorkspace } from "@/components/platform/platform-schools-workspace";
import { PlatformShell } from "@/components/platform/platform-shell";
import { PlatformTwoFactorForm } from "@/components/platform/platform-two-factor-form";
import {
  type Platform2FaVerifyResponseDtoUser,
  type PlatformSchoolListResponseDtoItemsItem,
  PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey,
} from "@/lib/api/generated/model";

type PreviewState =
  | "login"
  | "login_expired"
  | "first_login"
  | "twofa_challenge"
  | "twofa_setup"
  | "recovery_codes"
  | "schools"
  | "provision"
  | "feature_confirm"
  | "invite_principal"
  | "invite_confirm"
  | "reseed_confirm"
  | "access_denied";

const PREVIEW_USER: Platform2FaVerifyResponseDtoUser = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "ops.admin@progresseye.internal",
  firstName: "Vikram",
  lastName: "Rao",
};

const PREVIEW_SCHOOLS: readonly PlatformSchoolListResponseDtoItemsItem[] = [
  {
    id: "11111111-1111-4111-8111-111111111001",
    name: "Heritage Public Academy",
    slug: "heritage-academy",
    plan: { slug: "growth", name: "Growth" },
    isActive: true,
    createdAt: "2026-11-12T08:30:00.000Z",
    features: [
      {
        featureKey:
          PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.biometric_attendance,
        isEnabled: true,
      },
      {
        featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.online_payments,
        isEnabled: true,
      },
      {
        featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.transport_gps,
        isEnabled: false,
      },
      {
        featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.hostel_management,
        isEnabled: false,
      },
      {
        featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.counseling_notes,
        isEnabled: true,
      },
    ],
  },
  {
    id: "11111111-1111-4111-8111-111111111002",
    name: "Oakridge International",
    slug: "oakridge-intl",
    plan: { slug: "starter", name: "Starter" },
    isActive: true,
    createdAt: "2026-12-03T11:15:00.000Z",
    features: [
      {
        featureKey:
          PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.biometric_attendance,
        isEnabled: false,
      },
      {
        featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.online_payments,
        isEnabled: false,
      },
      {
        featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.transport_gps,
        isEnabled: false,
      },
      {
        featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.hostel_management,
        isEnabled: false,
      },
      {
        featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.counseling_notes,
        isEnabled: false,
      },
    ],
  },
];

const PREVIEW_RECOVERY_CODES = [
  "PE9A-2F4C",
  "PE7B-8D1E",
  "PE3C-6A9F",
  "PE5D-1B7A",
  "PE8E-4C2D",
  "PE1F-9E3B",
];

function isPreviewState(raw: string | null): raw is PreviewState {
  return (
    raw === "login" ||
    raw === "login_expired" ||
    raw === "first_login" ||
    raw === "twofa_challenge" ||
    raw === "twofa_setup" ||
    raw === "recovery_codes" ||
    raw === "schools" ||
    raw === "provision" ||
    raw === "feature_confirm" ||
    raw === "invite_principal" ||
    raw === "invite_confirm" ||
    raw === "reseed_confirm" ||
    raw === "access_denied"
  );
}

export function PlatformPreview() {
  const searchParams = useSearchParams();
  const rawState = searchParams.get("state");
  const state: PreviewState = isPreviewState(rawState) ? rawState : "schools";
  const [search, setSearch] = React.useState("");

  if (state === "login" || state === "login_expired") {
    return (
      <PlatformShell>
        <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center py-6">
          <PlatformLoginForm
            disableNavigation
            previewNotice={
              state === "login_expired"
                ? "Your verification window or platform session expired. Sign in again to continue."
                : null
            }
          />
        </div>
      </PlatformShell>
    );
  }

  if (state === "first_login") {
    return (
      <PlatformShell>
        <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center py-6">
          <PlatformFirstLoginForm previewMode />
        </div>
      </PlatformShell>
    );
  }

  if (state === "twofa_challenge" || state === "twofa_setup" || state === "recovery_codes") {
    const mode =
      state === "twofa_challenge" ? "challenge" : state === "twofa_setup" ? "setup" : "recovery";
    return (
      <PlatformShell>
        <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center py-6">
          <PlatformTwoFactorForm
            previewMode={mode}
            previewSetupData={
              mode === "setup"
                ? {
                    secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
                    uri: "otpauth://totp/ProgressEye%20Platform:ops.admin@progresseye.internal?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=ProgressEye%20Platform",
                  }
                : undefined
            }
            previewRecoveryCodes={mode === "recovery" ? PREVIEW_RECOVERY_CODES : undefined}
            previewSecondsRemaining={275}
          />
        </div>
      </PlatformShell>
    );
  }

  const modal =
    state === "provision"
      ? "provision"
      : state === "feature_confirm"
        ? "feature_confirm"
        : state === "invite_principal"
          ? "invite"
          : state === "invite_confirm"
            ? "invite_confirm"
            : state === "reseed_confirm"
              ? "reseed_confirm"
              : null;

  return (
    <PlatformShell user={PREVIEW_USER} sessionSecondsRemaining={840} onSignOut={() => {}}>
      <PlatformSchoolsWorkspace
        schools={PREVIEW_SCHOOLS}
        total={PREVIEW_SCHOOLS.length}
        page={1}
        limit={20}
        search={search}
        accessDenied={state === "access_denied"}
        provisionDraft={
          state === "provision"
            ? { name: "Sunrise Valley School", slug: "sunrise-valley", planSlug: "starter" }
            : null
        }
        initialPreviewModal={modal}
        initialInviteConfirmation={
          state === "invite_confirm"
            ? {
                email: "hidden@example.com",
                message: "If eligible, an invitation has been dispatched.",
                expiresAt: "2026-12-26T12:00:00.000Z",
              }
            : null
        }
        onSearchChange={setSearch}
        onPageChange={() => {}}
        onProvisionSchool={async () => {}}
        onToggleFeature={async (_schoolId, featureKey, isEnabled) => ({
          id: "toggle-preview",
          schoolId: "11111111-1111-4111-8111-111111111001",
          featureKey,
          isEnabled,
          config: null,
          updatedAt: "2026-12-19T12:00:00.000Z",
        })}
        onInvitePrincipal={async () => ({
          email: "hidden@example.com",
          message: "If eligible, an invitation has been dispatched.",
          expiresAt: "2026-12-26T12:00:00.000Z",
        })}
        onReseedRoles={async (schoolId) => ({
          success: true,
          schoolId,
          reseededRoles: 12,
        })}
        onRefetchSchools={async () => {}}
      />
    </PlatformShell>
  );
}
