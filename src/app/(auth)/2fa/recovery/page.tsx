import type { Metadata } from "next";
import { TwoFactorRecoveryForm } from "@/components/auth/two-factor-recovery-form";

export const metadata: Metadata = {
  title: "Recovery Code Verification | ProgressEye",
  robots: { index: false, follow: false },
};

export default function TwoFactorRecoveryPage() {
  return <TwoFactorRecoveryForm />;
}
