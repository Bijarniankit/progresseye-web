import type { Metadata } from "next";
import { JoinSchoolForm } from "@/components/auth/join-school-form";

export const metadata: Metadata = {
  title: "Accept School Invitation | ProgressEye",
  robots: { index: false, follow: false },
};

export default function JoinSchoolPage() {
  return <JoinSchoolForm />;
}
