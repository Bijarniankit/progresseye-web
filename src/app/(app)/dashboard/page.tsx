import type { Metadata } from "next";
import { DashboardOverview } from "@/components/app/dashboard-overview";

export const metadata: Metadata = {
  title: "Dashboard — ProgressEye",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DashboardPage() {
  return <DashboardOverview />;
}
