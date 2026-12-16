import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShellPreview } from "./shell-preview";

export const metadata: Metadata = {
  title: "App Shell Preview — ProgressEye",
  description: "Internal design preview for the ProgressEye authenticated workspace shell.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DevShellPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return <ShellPreview />;
}
