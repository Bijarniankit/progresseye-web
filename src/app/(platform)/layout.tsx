import type { Metadata } from "next";
import { PlatformConsoleLayout } from "@/components/platform/platform-console-layout";

export const metadata: Metadata = {
  title: "ProgressEye Platform Console",
  description: "Platform administration console for ProgressEye operators.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function PlatformLayout({ children }: { children: React.ReactNode }) {
  return <PlatformConsoleLayout>{children}</PlatformConsoleLayout>;
}
