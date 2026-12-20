"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { getInMemoryPlatformToken } from "@/lib/api/client";
import { usePlatformAuth } from "@/lib/platform/platform-auth-context";

export default function PlatformIndexPage() {
  const router = useRouter();
  const { status } = usePlatformAuth();

  React.useEffect(() => {
    if (status === "authenticated" && getInMemoryPlatformToken()) {
      router.replace("/platform/schools");
    } else {
      router.replace("/platform/login");
    }
  }, [status, router]);

  return null;
}
