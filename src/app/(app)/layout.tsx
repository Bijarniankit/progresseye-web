import type { Metadata } from "next";
import { AppSessionGate } from "@/components/app/app-session-gate";

export const metadata: Metadata = {
  title: "Workspace — ProgressEye",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppSessionGate>{children}</AppSessionGate>;
}
