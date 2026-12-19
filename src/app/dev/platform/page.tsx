import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PlatformPreview } from "./platform-preview";

export const metadata: Metadata = {
  title: "Platform Console Preview — ProgressEye",
  description: "Internal design preview for the ProgressEye Platform Administrator Console.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DevPlatformPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return (
    <Suspense fallback={null}>
      <PlatformPreview />
    </Suspense>
  );
}
