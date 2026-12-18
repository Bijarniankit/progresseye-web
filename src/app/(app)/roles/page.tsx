import type { Metadata } from "next";
import * as React from "react";
import { RolesPageView } from "@/components/roles/roles-page-view";

export const metadata: Metadata = {
  title: "Roles & Access — ProgressEye",
  description: "Manage school roles, permissions, staff assignments, and invitations.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function RolesPage() {
  return (
    <React.Suspense fallback={null}>
      <RolesPageView />
    </React.Suspense>
  );
}
