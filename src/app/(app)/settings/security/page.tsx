import type { Metadata } from "next";
import { SecuritySettingsView } from "@/components/app/security-settings-view";

export const metadata: Metadata = {
  title: "Security Settings — ProgressEye",
  robots: {
    index: false,
    follow: false,
  },
};

export default function SecuritySettingsPage() {
  return <SecuritySettingsView />;
}
