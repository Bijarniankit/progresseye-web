"use client";

import { useSearchParams } from "next/navigation";
import * as React from "react";
import { PlatformFirstLoginForm } from "@/components/platform/platform-first-login-form";
import { PlatformLoginForm } from "@/components/platform/platform-login-form";
import { PlatformSchoolsWorkspace } from "@/components/platform/platform-schools-workspace";
import { PlatformShell } from "@/components/platform/platform-shell";
import { PlatformTwoFactorForm } from "@/components/platform/platform-two-factor-form";
import { ApiProblemError } from "@/lib/api/client";
import {
  ErrorCode,
  type Platform2FaVerifyResponseDtoUser,
  type PlatformSchoolListResponseDtoItemsItem,
  PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey,
} from "@/lib/api/generated/model";
import {
  computeEffectiveExpiryMs,
  DEFAULT_PLATFORM_EXPIRED_NOTICE,
  PlatformAuthProvider,
} from "@/lib/platform/platform-auth-context";
import { mapPlatformApiError } from "@/lib/platform/platform-error-helpers";

export type PlatformPreviewState =
  | "login"
  | "login_expired"
  | "login_429"
  | "first_login"
  | "twofa_challenge"
  | "twofa_near_expiry"
  | "twofa_expired"
  | "twofa_setup"
  | "recovery_codes"
  | "schools"
  | "provision"
  | "feature_confirm"
  | "toggle_saving"
  | "toggle_failed"
  | "toggle_failed_500"
  | "school_not_found"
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
        isEnabled: false,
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

function isPreviewState(raw: string | null): raw is PlatformPreviewState {
  return (
    raw === "login" ||
    raw === "login_expired" ||
    raw === "login_429" ||
    raw === "first_login" ||
    raw === "twofa_challenge" ||
    raw === "twofa_near_expiry" ||
    raw === "twofa_expired" ||
    raw === "twofa_setup" ||
    raw === "recovery_codes" ||
    raw === "schools" ||
    raw === "provision" ||
    raw === "feature_confirm" ||
    raw === "toggle_saving" ||
    raw === "toggle_failed" ||
    raw === "toggle_failed_500" ||
    raw === "school_not_found" ||
    raw === "invite_principal" ||
    raw === "invite_confirm" ||
    raw === "reseed_confirm" ||
    raw === "access_denied"
  );
}

export function PlatformPreview() {
  const searchParams = useSearchParams();
  const rawState = searchParams.get("state");
  const state: PlatformPreviewState = isPreviewState(rawState) ? rawState : "schools";
  const [search, setSearch] = React.useState("");

  if (state === "login" || state === "login_expired" || state === "login_429") {
    return (
      <PlatformAuthProvider
        key={state}
        initialState={{
          authNotice: state === "login_expired" ? DEFAULT_PLATFORM_EXPIRED_NOTICE : null,
        }}
      >
        <PlatformShell>
          <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center py-6">
            <PlatformLoginForm initialRateLimitSeconds={state === "login_429" ? 45 : undefined} />
          </div>
        </PlatformShell>
      </PlatformAuthProvider>
    );
  }

  if (state === "first_login") {
    return (
      <PlatformAuthProvider
        key={state}
        initialState={{
          status: "pwd_change_pending",
          pendingState: {
            kind: "platform_pwd_change_pending",
            temporaryToken: "preview-pending-pwd-token",
            expiresIn: 900,
            expiresAtMs: computeEffectiveExpiryMs(900),
          },
        }}
      >
        <PlatformShell>
          <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center py-6">
            <PlatformFirstLoginForm disableAutoRedirect />
          </div>
        </PlatformShell>
      </PlatformAuthProvider>
    );
  }

  if (
    state === "twofa_challenge" ||
    state === "twofa_near_expiry" ||
    state === "twofa_expired" ||
    state === "twofa_setup" ||
    state === "recovery_codes"
  ) {
    const isSetup = state === "twofa_setup" || state === "recovery_codes";
    const expiresInSeconds =
      state === "twofa_near_expiry" ? 35 : state === "twofa_expired" ? 10 : 300;
    return (
      <PlatformAuthProvider
        key={state}
        initialState={{
          status: isSetup ? "2fa_setup_pending" : "2fa_pending",
          pendingState: {
            kind: isSetup ? "platform_2fa_setup_pending" : "platform_2fa_pending",
            temporaryToken: "preview-pending-2fa-token",
            expiresIn: expiresInSeconds,
            expiresAtMs: computeEffectiveExpiryMs(expiresInSeconds),
          },
        }}
      >
        <PlatformShell>
          <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center py-6">
            <PlatformTwoFactorForm
              disableAutoRedirect
              initialExpired={state === "twofa_expired"}
              initialSetupData={
                state === "twofa_setup"
                  ? {
                      secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
                      uri: "otpauth://totp/ProgressEye%20Platform:ops.admin@progresseye.internal?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=ProgressEye%20Platform",
                    }
                  : null
              }
              initialRecoveryCodes={state === "recovery_codes" ? PREVIEW_RECOVERY_CODES : null}
            />
          </div>
        </PlatformShell>
      </PlatformAuthProvider>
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

  const previewActionError =
    state === "toggle_failed"
      ? mapPlatformApiError(
          new ApiProblemError(400, {
            code: ErrorCode.VALIDATION_ERROR,
            invalidParams: [
              { name: "featureKey", reason: "Feature toggle payload failed validation." },
            ],
          }),
        )
      : state === "toggle_failed_500"
        ? mapPlatformApiError(new ApiProblemError(500, { code: ErrorCode.INTERNAL_SERVER_ERROR }))
        : state === "school_not_found"
          ? mapPlatformApiError(new ApiProblemError(404, { code: ErrorCode.NOT_FOUND }))
          : null;

  return (
    <PlatformAuthProvider
      key={state}
      initialState={{
        status: "authenticated",
        user: PREVIEW_USER,
        accessExpiresAtMs: computeEffectiveExpiryMs(900),
      }}
    >
      <PlatformShell user={PREVIEW_USER} sessionSecondsRemaining={840} onSignOut={() => {}}>
        <PlatformSchoolsWorkspace
          key={state}
          schools={PREVIEW_SCHOOLS}
          total={PREVIEW_SCHOOLS.length}
          page={1}
          limit={20}
          search={search}
          accessDenied={state === "access_denied"}
          actionError={previewActionError}
          initialTogglingKey={
            state === "toggle_saving"
              ? `${PREVIEW_SCHOOLS[0].id}:${PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.biometric_attendance}`
              : null
          }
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
            schoolId: PREVIEW_SCHOOLS[0].id,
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
    </PlatformAuthProvider>
  );
}
