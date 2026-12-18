import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  usePathname: () => "/dev/roles",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

describe("/dev/roles production guard", () => {
  it("invokes notFound() (404) when NODE_ENV is production", async () => {
    const prevEnv = process.env.NODE_ENV;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    try {
      const mod = await import("@/app/dev/roles/page");
      expect(() => mod.default()).toThrow("NEXT_NOT_FOUND");
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
    }
  });
});
