import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { LoginForm } from "@/components/auth/login-form";
import { resolveTenantSlug, TENANT_SLUG_COOKIE, TENANT_SLUG_HEADER } from "@/lib/auth/tenant-slug";

export const metadata: Metadata = {
  title: "Sign In | ProgressEye",
  description: "Sign in to your ProgressEye school workspace.",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function LoginPage() {
  const hdrs = await headers();
  const cookieStore = await cookies();

  const initialSchoolSlug = resolveTenantSlug({
    host: hdrs.get("host"),
    cookieSlug: hdrs.get(TENANT_SLUG_HEADER) ?? cookieStore.get(TENANT_SLUG_COOKIE)?.value,
  });

  return <LoginForm initialSchoolSlug={initialSchoolSlug} />;
}
