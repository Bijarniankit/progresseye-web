import type { Metadata } from "next";
import { FirstLoginForm } from "@/components/auth/first-login-form";

export const metadata: Metadata = {
  title: "Set Permanent Password | ProgressEye",
  robots: { index: false, follow: false },
};

export default function FirstLoginPage() {
  return <FirstLoginForm />;
}
