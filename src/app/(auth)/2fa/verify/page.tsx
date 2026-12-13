import type { Metadata } from "next";
import { TwoFactorVerifyForm } from "@/components/auth/two-factor-verify-form";

export const metadata: Metadata = {
  title: "Two-Factor Verification | ProgressEye",
  robots: { index: false, follow: false },
};

export default function TwoFactorVerifyPage() {
  return <TwoFactorVerifyForm />;
}
