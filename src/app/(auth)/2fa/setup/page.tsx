import type { Metadata } from "next";
import { TwoFactorSetupForm } from "@/components/auth/two-factor-setup-form";

export const metadata: Metadata = {
  title: "Set Up Two-Factor Authentication | ProgressEye",
  robots: { index: false, follow: false },
};

export default function TwoFactorSetupPage() {
  return <TwoFactorSetupForm />;
}
