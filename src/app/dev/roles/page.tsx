import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RolesPreview } from "./roles-preview";

export const metadata: Metadata = {
  title: "Roles Designer Preview — ProgressEye",
  description: "Internal design preview for the ProgressEye Role Designer and Directory UI.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DevRolesPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return <RolesPreview />;
}
